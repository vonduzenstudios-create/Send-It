import { isVehicleBuild } from '../core/build';
import type { LeaderboardEntry, LeaderboardService } from '../core/contracts';

/** The slice of the Storage API we need, so tests can pass a plain object. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'send-it:leaderboard:v1';
const MAX_ENTRIES = 100;

function isEntry(value: unknown): value is LeaderboardEntry {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.name === 'string' &&
    typeof e.distance === 'number' &&
    typeof e.trackSeed === 'number' &&
    typeof e.createdAt === 'number' &&
    isVehicleBuild(e.build)
  );
}

/** Leaderboard kept in this browser only. Stands in for the hosted one. */
export function createLocalLeaderboard(store: KeyValueStore, onSubmit?: (entry: LeaderboardEntry, rank: number) => void): LeaderboardService {
  const read = (): LeaderboardEntry[] => {
    try {
      const raw: unknown = JSON.parse(store.getItem(KEY) ?? '[]');
      return Array.isArray(raw) ? raw.filter(isEntry) : [];
    } catch {
      return [];
    }
  };

  return {
    async submit(input) {
      const entry: LeaderboardEntry = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name: input.name.trim().slice(0, 16) || 'Player',
        build: input.build,
        distance: Math.max(0, input.distance),
        trackSeed: input.trackSeed >>> 0,
        createdAt: Date.now(),
      };
      const entries = [...read(), entry].sort((a, b) => b.distance - a.distance || a.createdAt - b.createdAt);
      const rank = entries.indexOf(entry) + 1;
      try {
        store.setItem(KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
      } catch {
        // Storage unavailable: the score just is not kept.
      }
      onSubmit?.(entry, rank);
      return { entry, rank };
    },
    async top(limit = 20) {
      return read().slice(0, limit);
    },
    async get(id) {
      return read().find((entry) => entry.id === id) ?? null;
    },
  };
}
