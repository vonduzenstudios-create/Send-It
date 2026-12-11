import { encodeBuild, isVehicleBuild } from '../core/build';
import type { LeaderboardEntry, LeaderboardService } from '../core/contracts';
import type { LeaderboardBackend, ScoreRow } from './backend';
import { byRank, cleanName, GAME_VERSION, isScoreRow, roundDistance } from './backend';
import { createLeaderboardService } from './service';

/** The slice of the Storage API we need, so tests can pass a plain object. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'send-it:leaderboard:v2';
/** The foundation's first format: whole entries with the build as JSON. Read once, then left alone. */
const OLD_KEY = 'send-it:leaderboard:v1';
const MAX_ROWS = 100;

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Old browsers on plain http: good enough for a board that never leaves this device.
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

function fromOldFormat(value: unknown): ScoreRow | null {
  if (typeof value !== 'object' || value === null) return null;
  const e = value as Record<string, unknown>;
  if (typeof e.id !== 'string' || typeof e.name !== 'string' || typeof e.distance !== 'number') return null;
  if (typeof e.trackSeed !== 'number' || typeof e.createdAt !== 'number' || !isVehicleBuild(e.build)) return null;
  const row = {
    id: e.id,
    name: cleanName(e.name),
    build_code: encodeBuild(e.build),
    distance: roundDistance(e.distance),
    track_seed: e.trackSeed >>> 0,
    game_version: GAME_VERSION,
    created_at: new Date(e.createdAt).toISOString(),
  };
  return isScoreRow(row) ? row : null;
}

/** Scores kept in this browser only, shaped exactly like the hosted table. */
export function createLocalBackend(store: KeyValueStore, now: () => number = Date.now): LeaderboardBackend {
  const parse = (key: string): unknown[] => {
    try {
      const raw: unknown = JSON.parse(store.getItem(key) ?? '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  };
  const read = (): ScoreRow[] => {
    if (store.getItem(KEY) !== null) return parse(KEY).filter(isScoreRow).sort(byRank);
    return parse(OLD_KEY).flatMap((value) => fromOldFormat(value) ?? []).sort(byRank);
  };

  return {
    async insert(input) {
      const rows = read();
      // The same run saved twice (a double tap, two save buttons) is one score.
      const same = rows.find(
        (r) => r.name === input.name && r.build_code === input.build_code && r.track_seed === input.track_seed && r.distance === input.distance,
      );
      if (same) return same;
      const row: ScoreRow = { ...input, id: newId(), created_at: new Date(now()).toISOString() };
      rows.push(row);
      rows.sort(byRank);
      try {
        store.setItem(KEY, JSON.stringify(rows.slice(0, MAX_ROWS)));
      } catch {
        // Storage full or blocked: the score just is not kept.
      }
      return row;
    },
    async top(limit, offset) {
      return read().slice(offset, offset + limit);
    },
    async get(id) {
      return read().find((row) => row.id === id) ?? null;
    },
    async countBetter(distance) {
      return read().filter((row) => row.distance > distance).length;
    },
  };
}

/** Leaderboard kept in this browser only. Stands in for the hosted one. */
export function createLocalLeaderboard(store: KeyValueStore, onSubmit?: (entry: LeaderboardEntry, rank: number) => void): LeaderboardService {
  return createLeaderboardService(createLocalBackend(store), onSubmit);
}
