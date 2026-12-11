import { describe, expect, it } from 'vitest';
import scoresSql from '../supabase/scores.sql?raw';
import { cleanNameSql, isCleanName } from '../src/leaderboard/names';
import { makeAttachment, makeBuild } from '../src/core/build';
import type { ScoreRow } from '../src/leaderboard/backend';
import { GAME_VERSION, toEntry, toRow } from '../src/leaderboard/backend';
import { createLocalBackend } from '../src/leaderboard/local';
import { createLeaderboardService } from '../src/leaderboard/service';
import { createOnlineBackend, createSupabaseBackend, RemoteError } from '../src/leaderboard/supabase';

const memoryStore = () => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

const build = makeBuild('fridge', 'bike-tire', 0xdeadbeef, [
  makeAttachment('anvil', { x: 0.1, y: 0.5, z: -0.25 }, { x: 0, y: 0.7071, z: 0, w: 0.7071 }),
]);

/** Just enough of PostgREST over one `scores` table to check the requests the backend makes. */
function fakeSupabase() {
  const table: ScoreRow[] = [];
  const calls: { method: string; url: URL; headers: Record<string, string> }[] = [];
  let n = 0;
  const state = { down: false, missing: false };
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const method = init?.method ?? 'GET';
    calls.push({ method, url, headers });
    if (state.down) throw new TypeError('Failed to fetch');
    if (state.missing) return json({ code: 'PGRST205', message: 'Could not find the table' }, 404);
    if (url.pathname !== '/rest/v1/scores' || headers.apikey !== 'pk') return json({}, 401);

    let rows = [...table];
    const limit = Number(url.searchParams.get('limit') ?? Infinity);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset'].includes(key)) continue;
      const [op, ...rest] = value.split('.');
      const target = rest.join('.');
      rows = rows.filter((row) => {
        const cell = row[key as keyof ScoreRow];
        return op === 'eq' ? String(cell) === target : op === 'gt' ? Number(cell) > Number(target) : false;
      });
    }
    if (method === 'POST') {
      const body = JSON.parse(String(init?.body)) as Omit<ScoreRow, 'id' | 'created_at'>;
      if (body.distance > 100000) return json({ code: '23514', message: 'check violation' }, 400);
      if (table.some((r) => r.name === body.name && r.build_code === body.build_code && r.track_seed === body.track_seed && r.distance === body.distance)) {
        return json({ code: '23505' }, 409);
      }
      n++;
      const row = { ...body, id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, created_at: new Date(Date.UTC(2026, 11, 11, 0, 0, n)).toISOString() };
      table.push(row);
      return json([row], 201);
    }
    rows.sort((a, b) => b.distance - a.distance || a.created_at.localeCompare(b.created_at));
    if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `*/${rows.length}` } });
    return json(rows.slice(offset, offset + limit));
  }) as typeof fetch;

  return { table, calls, state, fetchImpl };
}

describe('supabase backend', () => {
  it('stores, ranks and reads scores through the REST API', async () => {
    const api = fakeSupabase();
    const board = createLeaderboardService(createSupabaseBackend({ url: 'https://x.supabase.co/', key: 'pk' }, api.fetchImpl));
    await board.submit({ name: 'Ann', build, distance: 100, trackSeed: 9 });
    const bob = await board.submit({ name: 'Bob', build, distance: 250, trackSeed: 9 });
    const cy = await board.submit({ name: 'Cy', build, distance: 180, trackSeed: 4 });
    expect(bob.rank).toBe(1);
    expect(cy.rank).toBe(2);
    expect((await board.top(10)).map((e) => e.name)).toEqual(['Bob', 'Cy', 'Ann']);
    expect(await board.get(bob.entry.id)).toEqual(bob.entry);
    expect(await board.get('not-a-uuid')).toBeNull();

    const post = api.calls.find((c) => c.method === 'POST')!;
    expect(post.headers.Prefer).toBe('return=representation');
    expect(post.headers.Authorization).toBeUndefined();
    const read = api.calls.find((c) => c.method === 'GET' && c.url.searchParams.has('order'))!;
    expect(read.url.searchParams.get('game_version')).toBe(`eq.${GAME_VERSION}`);
    expect(read.url.searchParams.get('order')).toBe('distance.desc,created_at.asc');
  });

  it('hands back the stored score when the same run is sent twice', async () => {
    const api = fakeSupabase();
    const remote = createSupabaseBackend({ url: 'https://x.supabase.co', key: 'pk' }, api.fetchImpl);
    const row = toRow({ name: 'Ann', build, distance: 42.5, trackSeed: 3 });
    const first = await remote.insert(row);
    expect(await remote.insert(row)).toEqual(first);
    expect(api.table).toHaveLength(1);
  });

  it('says why a request failed', async () => {
    const api = fakeSupabase();
    const remote = createSupabaseBackend({ url: 'https://x.supabase.co', key: 'pk' }, api.fetchImpl);
    const tooFar = { ...toRow({ name: 'Ann', build, distance: 5, trackSeed: 1 }), distance: 2e5 };
    await expect(remote.insert(tooFar)).rejects.toMatchObject({ status: 400, rejected: true });
    api.state.down = true;
    await expect(remote.top(5, 0)).rejects.toMatchObject({ status: 0, rejected: false });
    expect(new RemoteError(404, '').rejected).toBe(false);
  });
});

describe('online board with the device behind it', () => {
  const setup = () => {
    const api = fakeSupabase();
    const store = memoryStore();
    let clock = 0;
    const online = createOnlineBackend(
      createSupabaseBackend({ url: 'https://x.supabase.co', key: 'pk' }, api.fetchImpl),
      createLocalBackend(store),
      store,
      () => clock,
    );
    return { api, store, online, board: createLeaderboardService(online), tick: (ms: number) => (clock += ms) };
  };

  it('uses the hosted board when it answers', async () => {
    const { api, online, board } = setup();
    await board.submit({ name: 'Ann', build, distance: 100, trackSeed: 9 });
    expect(api.table).toHaveLength(1);
    expect(online.source).toBe('online');
    expect((await board.top(5)).map((e) => e.name)).toEqual(['Ann']);
  });

  it('keeps scores on the device while offline and sends them when it is back', async () => {
    const { api, online, board, tick } = setup();
    api.state.down = true;
    const saved = await board.submit({ name: 'Ann', build, distance: 100, trackSeed: 9 });
    expect(saved.rank).toBe(1);
    expect(online.source).toBe('device');
    expect((await board.top(5)).map((e) => e.name)).toEqual(['Ann']);

    // While it is down the board does not keep waiting on the network.
    const before = api.calls.length;
    await board.top(5);
    expect(api.calls.length).toBe(before);

    api.state.down = false;
    tick(31_000);
    await board.top(5);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(online.source).toBe('online');
    expect(api.table.map((r) => r.name)).toEqual(['Ann']);
    expect((await board.top(5)).map((e) => e.name)).toEqual(['Ann']);
  });

  it('falls back to the device board until the table exists', async () => {
    const { api, online, board, tick } = setup();
    api.state.missing = true;
    await board.submit({ name: 'Ann', build, distance: 100, trackSeed: 9 });
    expect((await board.top(5)).map((e) => e.name)).toEqual(['Ann']);
    expect(online.source).toBe('device');
    api.state.missing = false;
    tick(31_000);
    await board.top(5);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.table).toHaveLength(1);
  });

  it('keeps a refused score on the device without queueing it', async () => {
    const { api, store, online } = setup();
    const stored = await online.insert({ ...toRow({ name: 'Cheat', build, distance: 5, trackSeed: 1 }), distance: 200_000 });
    expect(stored.name).toBe('Cheat');
    expect(api.table).toHaveLength(0);
    expect(store.data.get('send-it:leaderboard:pending') ?? '[]').toBe('[]');
  });
});

describe('name filter', () => {
  it('blocks obvious bad words however they are typed', () => {
    for (const name of ['fuck', 'FUUUCK you', 'f.u.c.k', 'sh1t', 'a s s', 'Big Ass', 'B1TCH', 'fück', 'motherfucker', '@ss', 'boooobs']) {
      expect(isCleanName(name), name).toBe(false);
    }
  });

  it('leaves innocent names alone', () => {
    for (const name of ['Ann', 'Bob', 'Bass Boat', 'Class Act', 'Peacock', 'Dickens', 'Grape Ape', 'Therapist', 'Torpedo', 'Nigeria', 'As fast as', 'Player 1', 'Cocktail', 'Assassin', 'Sussex', '🚀🚀']) {
      expect(isCleanName(name), name).toBe(true);
    }
  });

  it('runs the same rules in the database', () => {
    expect(scoresSql).toContain(cleanNameSql());
  });

  it('refuses to save a bad name and hides one already stored', async () => {
    const board = createLeaderboardService(createLocalBackend(memoryStore()));
    await expect(board.submit({ name: 'shit', build, distance: 10, trackSeed: 1 })).rejects.toThrow();
    const row: ScoreRow = { ...toRow({ name: 'x', build, distance: 5, trackSeed: 1 }), name: 'fuck', id: 'a', created_at: '2026-12-11T00:00:00Z' };
    expect(toEntry(row)?.name).toBe('Player');
  });
});

describe('run time', () => {
  it('goes with every score so the board can check the speed', () => {
    expect(toRow({ name: 'Ann', build, distance: 500, trackSeed: 1, duration: 61.234 }).duration).toBe(61.2);
    expect(toRow({ name: 'Ann', build, distance: 500, trackSeed: 1 }).duration).toBe(0);
    expect(toRow({ name: 'Ann', build, distance: 500, trackSeed: 1, duration: Infinity }).duration).toBe(0);
  });
});
