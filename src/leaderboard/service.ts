import { isVehicleBuild } from '../core/build';
import type { LeaderboardEntry, LeaderboardService } from '../core/contracts';
import type { LeaderboardBackend } from './backend';
import { isScoreRow, toEntry, toRow } from './backend';
import { isCleanName } from './names';

/**
 * The game-facing leaderboard on top of any backend. Cleans what goes in,
 * checks what comes out, and reports stored scores through `onSubmit`.
 */
export function createLeaderboardService(
  backend: LeaderboardBackend,
  onSubmit?: (entry: LeaderboardEntry, rank: number) => void,
): LeaderboardService {
  return {
    async submit(input) {
      if (!isVehicleBuild(input.build)) throw new Error('Leaderboard: not a valid vehicle build');
      if (!isCleanName(input.name)) throw new Error('Leaderboard: that name is not allowed');
      const row = await backend.insert(toRow(input));
      const entry = isScoreRow(row) ? toEntry(row) : null;
      if (!entry) throw new Error('Leaderboard: the backend returned a score that could not be read');
      const rank = (await backend.countBetter(entry.distance)) + 1;
      onSubmit?.(entry, rank);
      return { entry, rank };
    },
    async top(limit = 20) {
      const rows = await backend.top(Math.max(0, Math.floor(limit)), 0);
      return rows.filter(isScoreRow).flatMap((row) => toEntry(row) ?? []);
    },
    async get(id) {
      const row = await backend.get(id);
      return isScoreRow(row) ? toEntry(row) : null;
    },
  };
}
