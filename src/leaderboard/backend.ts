/**
 * The storage seam of the leaderboard.
 *
 * Everything the game sees goes through `LeaderboardService` (core
 * contracts). Behind it, `service.ts` talks to a `LeaderboardBackend`, which
 * only moves `ScoreRow`s around. A row is exactly one row of the future
 * hosted `scores` table (see docs/LEADERBOARD.md), so the hosted backend is a
 * thin wrapper over four queries and nothing else changes.
 */
import { decodeBuild, encodeBuild } from '../core/build';
import type { LeaderboardEntry, NewLeaderboardEntry } from '../core/contracts';
import { isCleanName } from './names';

/**
 * Bump when a change to physics, parts or track generation means old runs no
 * longer replay to the same distance. Stored with every score so a hosted
 * board can keep seasons apart.
 */
export const GAME_VERSION = 1;

export const MAX_NAME_LENGTH = 16;
/** Longest build code we accept: 64 attachments fit in well under this. */
export const MAX_BUILD_CODE_LENGTH = 4096;
/** Anything further than this is a bug or a cheat, not a run. */
export const MAX_DISTANCE = 100_000;
/** Longest run the board accepts, in seconds. */
export const MAX_DURATION = 3600;
/**
 * Fastest average speed the board accepts, m/s. Real runs top out around
 * 30 m/s and average far less; supabase/scores.sql checks the same number.
 */
export const MAX_AVERAGE_SPEED = 60;

/** One stored score. Field names are the hosted table's column names. */
export interface ScoreRow {
  /** UUID, assigned by the backend. */
  id: string;
  name: string;
  /** `encodeBuild(build)`: the short, exact text form of the vehicle. */
  build_code: string;
  /** Metres, to the centimetre. */
  distance: number;
  /** Unsigned 32-bit track seed. */
  track_seed: number;
  game_version: number;
  /** Seconds the run took, to a tenth. Missing on scores saved before it was recorded. */
  duration?: number | null;
  /** ISO 8601 timestamp, assigned by the backend. */
  created_at: string;
}

export type NewScoreRow = Omit<ScoreRow, 'id' | 'created_at'>;

export interface LeaderboardBackend {
  /** Store a score. The backend assigns `id` and `created_at`. */
  insert(row: NewScoreRow): Promise<ScoreRow>;
  /** Longest distance first; ties go to the earlier score. */
  top(limit: number, offset: number): Promise<ScoreRow[]>;
  get(id: string): Promise<ScoreRow | null>;
  /** How many stored scores went strictly further than `distance`. Rank is this plus one. */
  countBetter(distance: number): Promise<number>;
}

/** Trims, removes control characters and squeezes spaces. Empty names become "Player". */
export function cleanName(raw: string): string {
  const name = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Slice by code point so an emoji is never cut in half.
  return [...name].slice(0, MAX_NAME_LENGTH).join('').trim() || 'Player';
}

export const roundDistance = (metres: number): number =>
  Math.round(Math.min(MAX_DISTANCE, Math.max(0, Number.isFinite(metres) ? metres : 0)) * 100) / 100;

export function toRow(input: NewLeaderboardEntry): NewScoreRow {
  return {
    name: cleanName(input.name),
    build_code: encodeBuild(input.build),
    distance: roundDistance(input.distance),
    track_seed: input.trackSeed >>> 0,
    game_version: GAME_VERSION,
    duration: Math.round(Math.min(MAX_DURATION, Math.max(0, Number.isFinite(input.duration) ? input.duration! : 0)) * 10) / 10,
  };
}

/** Checks a row from storage or the network. Never trust either. */
export function isScoreRow(value: unknown): value is ScoreRow {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    typeof r.name === 'string' &&
    typeof r.build_code === 'string' &&
    r.build_code.length <= MAX_BUILD_CODE_LENGTH &&
    typeof r.distance === 'number' &&
    Number.isFinite(r.distance) &&
    r.distance >= 0 &&
    typeof r.track_seed === 'number' &&
    Number.isInteger(r.track_seed) &&
    r.track_seed >= 0 &&
    r.track_seed <= 0xffffffff &&
    typeof r.game_version === 'number' &&
    (r.duration === undefined || r.duration === null || (typeof r.duration === 'number' && Number.isFinite(r.duration))) &&
    typeof r.created_at === 'string' &&
    !Number.isNaN(Date.parse(r.created_at))
  );
}

/** A row as the game sees it, or null if its build code does not decode. */
export function toEntry(row: ScoreRow): LeaderboardEntry | null {
  const build = decodeBuild(row.build_code);
  if (!build) return null;
  return {
    id: row.id,
    // A name that slipped past the filter (an older score, a gap in the list) shows as "Player".
    name: isCleanName(row.name) ? cleanName(row.name) : 'Player',
    build,
    distance: row.distance,
    trackSeed: row.track_seed,
    createdAt: Date.parse(row.created_at),
  };
}

/** Best first; equal distances keep the earlier score ahead. */
export const byRank = (a: ScoreRow, b: ScoreRow): number =>
  b.distance - a.distance || Date.parse(a.created_at) - Date.parse(b.created_at);
