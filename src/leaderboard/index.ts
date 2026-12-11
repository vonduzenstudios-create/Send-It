/**
 * LEADERBOARD AREA: name + vehicle build + distance + track seed, the
 * leaderboard screen with vehicle pictures, the save-your-score dialog after
 * a run, and test drives of listed vehicles.
 *
 * Other areas need only two things:
 *   - `ctx.bus.emit('leaderboard:open', {})` shows the leaderboard screen.
 *   - `ctx.game.leaderboard` (LeaderboardService) for the raw data.
 *
 * Scores are kept in this browser for now (local.ts). To go online, add a
 * hosted `LeaderboardBackend` next to it and pick it below; see
 * docs/LEADERBOARD.md. Nothing outside this folder changes.
 */
import type { GameContext, LeaderboardService } from '../core/contracts';
import type { LeaderboardBackend } from './backend';
import { createLocalBackend } from './local';
import type { KeyValueStore } from './local';
import { mountLeaderboardUi } from './screen';
import { createLeaderboardService } from './service';
import { parseShareQuery } from './share';

function browserStore(): KeyValueStore {
  try {
    const store = window.localStorage;
    store.getItem('send-it:probe');
    return store;
  } catch {
    // Storage blocked (some private modes): keep scores for this visit only.
    const memory = new Map<string, string>();
    return { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => void memory.set(key, value) };
  }
}

export function createLeaderboard(ctx: GameContext): LeaderboardService {
  // The one line that changes when the hosted board arrives.
  const backend: LeaderboardBackend = createLocalBackend(browserStore());

  const service = createLeaderboardService(backend, (entry, rank) =>
    ctx.bus.emit('leaderboard:submit', { entryId: entry.id, distance: entry.distance, rank }),
  );
  mountLeaderboardUi(ctx, service, parseShareQuery(window.location.search));
  return service;
}
