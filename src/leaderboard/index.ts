/**
 * LEADERBOARD AREA: name + vehicle build + distance, and fetching an entry
 * so its vehicle can be taken for a test run (`ctx.game.startRun(entry.build,
 * { trackSeed: entry.trackSeed, testRun: true })`).
 *
 * Currently local storage only. The hosted backend is not chosen yet; when
 * it is, add an implementation of `LeaderboardService` next to local.ts and
 * return it here. Nothing outside this folder needs to change.
 */
import type { GameContext, LeaderboardService } from '../core/contracts';
import { createLocalLeaderboard } from './local';
import type { KeyValueStore } from './local';

export function createLeaderboard(ctx: GameContext): LeaderboardService {
  let store: KeyValueStore;
  try {
    store = window.localStorage;
  } catch {
    // Storage blocked (some private modes): keep scores for this visit only.
    const memory = new Map<string, string>();
    store = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) };
  }
  return createLocalLeaderboard(store, (entry, rank) =>
    ctx.bus.emit('leaderboard:submit', { entryId: entry.id, distance: entry.distance, rank }),
  );
}
