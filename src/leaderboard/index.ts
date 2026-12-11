/**
 * LEADERBOARD AREA: name + vehicle build + distance + track seed, the
 * leaderboard screen with vehicle pictures, the save-your-score dialog after
 * a run, and test drives of listed vehicles.
 *
 * Other areas need only two things:
 *   - `ctx.bus.emit('leaderboard:open', {})` shows the leaderboard screen.
 *   - `ctx.game.leaderboard` (LeaderboardService) for the raw data.
 *
 * Scores go to the hosted board on Supabase (supabase.ts, table in
 * supabase/scores.sql), with this browser's board (local.ts) behind it for
 * when the network or Supabase is out of reach. See docs/LEADERBOARD.md.
 */
import type { GameContext, LeaderboardService } from '../core/contracts';
import type { LeaderboardBackend } from './backend';
import { createLocalBackend } from './local';
import { createOnlineBackend, createSupabaseBackend } from './supabase';
import type { KeyValueStore } from './local';
import { mountLeaderboardUi } from './screen';
import { createLeaderboardService } from './service';
import { parseShareQuery } from './share';

/**
 * The hosted board. Both values are public by design: the publishable key
 * only allows what the table's rules allow (read scores, add a score). The
 * service_role / secret key must never appear here or anywhere in the repo.
 * VITE_SUPABASE_URL / VITE_SUPABASE_KEY at build time point at another project;
 * an empty VITE_SUPABASE_URL keeps every score on the device.
 */
const SUPABASE = {
  url: import.meta.env.VITE_SUPABASE_URL ?? 'https://guekrobnfufyhusnbgph.supabase.co',
  key: import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_Gdg6nadUTr5c3h7WjyeiRw_fdm8D1lC',
};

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
  const store = browserStore();
  const local = createLocalBackend(store);
  const online = SUPABASE.url && SUPABASE.key ? createOnlineBackend(createSupabaseBackend(SUPABASE), local, store) : null;
  const backend: LeaderboardBackend = online ?? local;

  const service = createLeaderboardService(backend, (entry, rank) =>
    ctx.bus.emit('leaderboard:submit', { entryId: entry.id, distance: entry.distance, rank }),
  );
  mountLeaderboardUi(ctx, service, parseShareQuery(window.location.search), () => online?.source ?? 'device');
  return service;
}
