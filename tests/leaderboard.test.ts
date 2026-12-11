import { describe, expect, it } from 'vitest';
import { makeAttachment, makeBuild } from '../src/core/build';
import type { LeaderboardBackend, ScoreRow } from '../src/leaderboard/backend';
import { cleanName, GAME_VERSION, isScoreRow, toEntry, toRow } from '../src/leaderboard/backend';
import { createLocalBackend, createLocalLeaderboard } from '../src/leaderboard/local';
import { createLeaderboardService } from '../src/leaderboard/service';
import { parseShareQuery, shareQuery } from '../src/leaderboard/share';

const memoryStore = () => {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

const build = makeBuild('fridge', 'pool-noodle', 'bike-tire', 'bucket', 0xdeadbeef, [
  makeAttachment('anvil', { x: 0.1234, y: 0.5, z: -0.25 }, { x: 0, y: 0.7071, z: 0, w: 0.7071 }),
]);

describe('leaderboard rows', () => {
  it('cleans names', () => {
    expect(cleanName('  Ann \n  the\tGreat ')).toBe('Ann the Great');
    expect(cleanName('')).toBe('Player');
    expect(cleanName(String.fromCharCode(0x202e, 0))).toBe('Player');
    expect([...cleanName('x'.repeat(40))]).toHaveLength(16);
    expect(cleanName('🚀'.repeat(20))).toBe('🚀'.repeat(16));
  });

  it('turns a score into a table row and back without loss', () => {
    const row = toRow({ name: ' Ann ', build, distance: 123.456789, trackSeed: 0xfedcba98 });
    expect(row).toMatchObject({ name: 'Ann', distance: 123.46, track_seed: 0xfedcba98, game_version: GAME_VERSION });
    expect(typeof row.build_code).toBe('string');
    const stored: ScoreRow = { ...row, id: 'a', created_at: '2026-12-11T00:00:00.000Z' };
    expect(isScoreRow(stored)).toBe(true);
    expect(toEntry(stored)).toEqual({ id: 'a', name: 'Ann', build, distance: 123.46, trackSeed: 0xfedcba98, createdAt: Date.parse(stored.created_at) });
  });

  it('rejects rows it cannot trust', () => {
    const good: ScoreRow = { ...toRow({ name: 'Ann', build, distance: 5, trackSeed: 1 }), id: 'a', created_at: '2026-12-11T00:00:00Z' };
    expect(isScoreRow({ ...good, distance: -1 })).toBe(false);
    expect(isScoreRow({ ...good, distance: Infinity })).toBe(false);
    expect(isScoreRow({ ...good, track_seed: -1 })).toBe(false);
    expect(isScoreRow({ ...good, created_at: 'yesterday-ish' })).toBe(false);
    expect(isScoreRow(null)).toBe(false);
    expect(toEntry({ ...good, build_code: 'not a build' })).toBeNull();
  });
});

describe('local leaderboard', () => {
  it('stores, ranks and returns entries', async () => {
    const store = memoryStore();
    const submitted: number[] = [];
    const board = createLocalLeaderboard(store, (_entry, rank) => submitted.push(rank));
    await board.submit({ name: 'Ann', build, distance: 100, trackSeed: 9 });
    const { entry, rank } = await board.submit({ name: 'Bob', build, distance: 250, trackSeed: 9 });
    const third = await board.submit({ name: 'Cy', build, distance: 180, trackSeed: 4 });
    expect(rank).toBe(1);
    expect(third.rank).toBe(2);
    expect(submitted).toEqual([1, 1, 2]);
    expect((await board.top()).map((e) => e.name)).toEqual(['Bob', 'Cy', 'Ann']);
    expect((await board.top(1)).map((e) => e.name)).toEqual(['Bob']);
    expect(await board.get(entry.id)).toEqual(entry);
    expect(entry.build).toEqual(build);
    expect(await board.get('nope')).toBeNull();
  });

  it('treats the same run saved twice as one score', async () => {
    const board = createLocalLeaderboard(memoryStore());
    const run = { name: 'Ann', build, distance: 100, trackSeed: 9 };
    const first = await board.submit(run);
    const second = await board.submit(run);
    expect(second.entry.id).toBe(first.entry.id);
    expect(await board.top()).toHaveLength(1);
  });

  it('puts the earlier of two equal distances first', async () => {
    let clock = 1000;
    const board = createLeaderboardService(createLocalBackend(memoryStore(), () => (clock += 1000)));
    await board.submit({ name: 'First', build, distance: 50, trackSeed: 1 });
    await board.submit({ name: 'Second', build, distance: 50, trackSeed: 2 });
    expect((await board.top()).map((e) => e.name)).toEqual(['First', 'Second']);
  });

  it('keeps only the best 100', async () => {
    const board = createLocalLeaderboard(memoryStore());
    for (let i = 0; i < 105; i++) await board.submit({ name: `P${i}`, build, distance: i + 1, trackSeed: i });
    const top = await board.top(500);
    expect(top).toHaveLength(100);
    expect(top[0]!.distance).toBe(105);
    expect(top[99]!.distance).toBe(6);
  });

  it('survives broken storage and skips broken rows', async () => {
    const store = memoryStore();
    const board = createLocalLeaderboard(store);
    await board.submit({ name: 'Ann', build, distance: 100, trackSeed: 9 });
    const rows = JSON.parse(store.data.get('send-it:leaderboard:v2')!) as unknown[];
    store.data.set('send-it:leaderboard:v2', JSON.stringify([...rows, { id: 'x' }, { ...(rows[0] as object), id: 'bad', build_code: '???' }]));
    expect((await board.top()).map((e) => e.name)).toEqual(['Ann']);
    store.data.set('send-it:leaderboard:v2', 'not json');
    expect(await board.top()).toEqual([]);
    const blocked = createLocalLeaderboard({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    });
    await expect(blocked.submit({ name: 'Ann', build, distance: 1, trackSeed: 1 })).resolves.toMatchObject({ rank: 1 });
  });

  it('reads scores saved in the first storage format', async () => {
    const store = memoryStore();
    store.data.set('send-it:leaderboard:v1', JSON.stringify([{ id: 'old', name: 'Old Timer', build, distance: 77.7, trackSeed: 3, createdAt: 1_700_000_000_000 }]));
    const board = createLocalLeaderboard(store);
    expect(await board.top()).toEqual([{ id: 'old', name: 'Old Timer', build, distance: 77.7, trackSeed: 3, createdAt: 1_700_000_000_000 }]);
    await board.submit({ name: 'New', build, distance: 80, trackSeed: 4 });
    expect((await board.top()).map((e) => e.name)).toEqual(['New', 'Old Timer']);
  });

  it('refuses a build that is not a build', async () => {
    const board = createLocalLeaderboard(memoryStore());
    await expect(board.submit({ name: 'Ann', build: { v: 2 } as never, distance: 1, trackSeed: 1 })).rejects.toThrow();
  });
});

describe('any backend', () => {
  it('needs only four calls, so a hosted one drops in', async () => {
    // A stand-in for the hosted table: rows in an array, ids and times assigned "server side".
    const table: ScoreRow[] = [];
    const hosted: LeaderboardBackend = {
      async insert(row) {
        const stored = { ...row, id: `id-${table.length}`, created_at: new Date(1_800_000_000_000 + table.length).toISOString() };
        table.push(stored);
        return stored;
      },
      top: async (limit, offset) => [...table].sort((a, b) => b.distance - a.distance).slice(offset, offset + limit),
      get: async (id) => table.find((row) => row.id === id) ?? null,
      countBetter: async (distance) => table.filter((row) => row.distance > distance).length,
    };
    const board = createLeaderboardService(hosted);
    await board.submit({ name: 'Ann', build, distance: 10, trackSeed: 1 });
    const { entry, rank } = await board.submit({ name: 'Bob', build, distance: 5, trackSeed: 2 });
    expect(rank).toBe(2);
    expect(await board.get(entry.id)).toEqual(entry);
    expect((await board.top(10)).map((e) => e.name)).toEqual(['Ann', 'Bob']);
  });
});

describe('share links', () => {
  it('carry a vehicle exactly', () => {
    const vehicle = { name: 'Ann & Bob', build, distance: 142.35, trackSeed: 0xfedcba98 };
    expect(parseShareQuery(shareQuery(vehicle))).toEqual(vehicle);
  });
  it('ignore anything malformed', () => {
    expect(parseShareQuery('')).toBeNull();
    expect(parseShareQuery('?drive=nonsense&seed=1')).toBeNull();
    expect(parseShareQuery(shareQuery({ name: 'A', build, distance: 1, trackSeed: 1 }).replace(/seed=[^&]+/, 'seed=zz'))).toBeNull();
    expect(parseShareQuery(`?drive=${'a'.repeat(5000)}&seed=1`)).toBeNull();
  });
});
