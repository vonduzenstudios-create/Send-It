/**
 * The hosted leaderboard: the `scores` table on Supabase (supabase/scores.sql),
 * reached through its REST API with plain fetch, no client library.
 *
 * `createOnlineBackend` puts it in front of the local board: when the network,
 * Supabase or the table is not there, reads come from this browser and new
 * scores are kept here and sent later, so the game never waits on the board.
 */
import type { LeaderboardBackend, NewScoreRow, ScoreRow } from './backend';
import { GAME_VERSION, isScoreRow } from './backend';
import type { KeyValueStore } from './local';

export interface SupabaseConfig {
  /** Project URL, e.g. https://abcd.supabase.co */
  url: string;
  /** The publishable (anon) key. Never the service_role / secret key. */
  key: string;
}

/** A request the hosted board answered with an error, or could not answer (status 0). */
export class RemoteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'RemoteError';
  }
  /** The board looked at the score and refused it (a broken rule). Sending it again will not help. */
  get rejected(): boolean {
    return this.status === 400 || this.status === 403 || this.status === 422;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PostgREST sends numeric and bigint as JSON numbers, but be lenient about strings. */
function normalise(value: unknown): ScoreRow | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = { ...(value as Record<string, unknown>) };
  for (const key of ['distance', 'track_seed', 'game_version', 'duration'] as const) {
    if (typeof r[key] === 'string') r[key] = Number(r[key]);
  }
  return isScoreRow(r) ? r : null;
}

export function createSupabaseBackend(
  config: SupabaseConfig,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  timeoutMs = 8000,
): LeaderboardBackend {
  const base = `${config.url.replace(/\/+$/, '')}/rest/v1/scores`;

  async function request(method: string, query: Record<string, string>, init: { body?: unknown; prefer?: string } = {}): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = { apikey: config.key, Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.prefer) headers.Prefer = init.prefer;
    let response: Response;
    try {
      response = await fetchImpl(`${base}?${new URLSearchParams(query)}`, {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      });
    } catch (error) {
      throw new RemoteError(0, `Leaderboard: could not reach the hosted board (${(error as Error)?.message ?? error})`);
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new RemoteError(response.status, `Leaderboard: hosted board answered ${response.status} ${detail.slice(0, 200)}`);
    }
    return response;
  }

  const rows = async (response: Response): Promise<ScoreRow[]> => {
    const data: unknown = await response.json();
    return Array.isArray(data) ? data.flatMap((value) => normalise(value) ?? []) : [];
  };

  return {
    async insert(row: NewScoreRow) {
      try {
        const [stored] = await rows(await request('POST', { select: '*' }, { body: row, prefer: 'return=representation' }));
        if (!stored) throw new RemoteError(500, 'Leaderboard: the hosted board stored the score but did not return it');
        return stored;
      } catch (error) {
        // 409: this exact run is already on the board (a retry, a double tap). Hand back that score.
        if (!(error instanceof RemoteError) || error.status !== 409) throw error;
        const [existing] = await rows(
          await request('GET', {
            select: '*',
            name: `eq.${row.name}`,
            build_code: `eq.${row.build_code}`,
            track_seed: `eq.${row.track_seed}`,
            distance: `eq.${row.distance}`,
            limit: '1',
          }),
        );
        if (!existing) throw error;
        return existing;
      }
    },
    async top(limit, offset) {
      if (limit <= 0) return [];
      return rows(
        await request('GET', {
          select: '*',
          game_version: `eq.${GAME_VERSION}`,
          order: 'distance.desc,created_at.asc',
          limit: String(limit),
          offset: String(offset),
        }),
      );
    },
    async get(id) {
      if (!UUID.test(id)) return null;
      const [row] = await rows(await request('GET', { select: '*', id: `eq.${id}`, limit: '1' }));
      return row ?? null;
    },
    async countBetter(distance) {
      const response = await request(
        'HEAD',
        { select: 'id', game_version: `eq.${GAME_VERSION}`, distance: `gt.${distance}` },
        { prefer: 'count=exact' },
      );
      // Content-Range: "0-24/3573" or "*/0".
      const total = Number(response.headers.get('content-range')?.split('/')[1]);
      if (!Number.isInteger(total) || total < 0) throw new RemoteError(500, 'Leaderboard: the hosted board did not say how many scores beat this one');
      return total;
    },
  };
}

const PENDING_KEY = 'send-it:leaderboard:pending';
/** Scores waiting for the hosted board. Old ones go first if a phone stays offline for weeks. */
const MAX_PENDING = 50;
/** How long to stay on this device's board after the hosted one failed to answer. */
const RETRY_AFTER_MS = 30_000;

export type BoardSource = 'online' | 'device';

export interface OnlineBackend extends LeaderboardBackend {
  /** Where the last read came from: everyone's board, or this device while the hosted one is out of reach. */
  readonly source: BoardSource;
}

/**
 * The hosted board, with the local one behind it. Every score is also kept on
 * this device. While the hosted board cannot be reached, scores wait in a
 * small queue and go up the next time it answers.
 */
export function createOnlineBackend(
  remote: LeaderboardBackend,
  local: LeaderboardBackend,
  store: KeyValueStore,
  now: () => number = Date.now,
): OnlineBackend {
  let source: BoardSource = 'online';
  let flushing: Promise<void> | null = null;
  /** After the hosted board fails to answer, use this device for a while instead of waiting on it again. */
  let downUntil = 0;
  const up = (): boolean => now() >= downUntil;
  const wentDown = (): void => {
    source = 'device';
    downUntil = now() + RETRY_AFTER_MS;
  };

  const readPending = (): NewScoreRow[] => {
    try {
      const raw: unknown = JSON.parse(store.getItem(PENDING_KEY) ?? '[]');
      return Array.isArray(raw)
        ? raw.filter((r): r is NewScoreRow => isScoreRow({ ...(r as object), id: 'pending', created_at: new Date(0).toISOString() }))
        : [];
    } catch {
      return [];
    }
  };
  const writePending = (rows: NewScoreRow[]): void => {
    try {
      store.setItem(PENDING_KEY, JSON.stringify(rows.slice(-MAX_PENDING)));
    } catch {
      // Storage full or blocked: these scores stay on this device only.
    }
  };

  const flush = (): Promise<void> =>
    (flushing ??= (async () => {
      try {
        let queue = readPending();
        while (queue.length) {
          const next = queue[0]!;
          try {
            await remote.insert(next);
          } catch (error) {
            if (!(error instanceof RemoteError && error.rejected)) return; // still out of reach: try again later
          }
          // Sent, or refused for good: either way it leaves the queue.
          queue = readPending().filter((r) => JSON.stringify(r) !== JSON.stringify(next));
          writePending(queue);
        }
      } finally {
        flushing = null;
      }
    })());

  /** Ask the hosted board; if it cannot answer, ask this device. */
  async function either<T>(online: () => Promise<T>, offline: () => Promise<T>): Promise<T> {
    if (!up()) return offline();
    try {
      const value = await online();
      source = 'online';
      void flush();
      return value;
    } catch {
      wentDown();
      return offline();
    }
  }

  return {
    get source() {
      return source;
    },
    async insert(row) {
      const mine = await local.insert(row);
      if (!up()) {
        writePending([...readPending(), row]);
        return mine;
      }
      try {
        const stored = await remote.insert(row);
        source = 'online';
        void flush();
        return stored;
      } catch (error) {
        // Refused for good (a broken rule): keep it on this device only. Otherwise send it later.
        if (error instanceof RemoteError && error.rejected) {
          source = 'device';
        } else {
          writePending([...readPending(), row]);
          wentDown();
        }
        return mine;
      }
    },
    top: (limit, offset) =>
      either(
        () => remote.top(limit, offset),
        () => local.top(limit, offset),
      ),
    get: (id) =>
      either(
        async () => (await remote.get(id)) ?? (await local.get(id)),
        () => local.get(id),
      ),
    countBetter: (distance) =>
      either(
        () => remote.countBetter(distance),
        () => local.countBetter(distance),
      ),
  };
}
