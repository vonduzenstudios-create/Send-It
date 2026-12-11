import { decodeBuild, encodeBuild } from '../core/build';
import type { LeaderboardEntry } from '../core/contracts';
import { cleanName, roundDistance } from './backend';

/**
 * A leaderboard vehicle as a link. Until the hosted board exists this is how
 * a vehicle gets from one phone to another: the link carries the whole build
 * and its track, and opening it offers a test drive.
 */
export type SharedVehicle = Pick<LeaderboardEntry, 'name' | 'build' | 'distance' | 'trackSeed'>;

export function shareQuery(vehicle: SharedVehicle): string {
  const params = new URLSearchParams({
    drive: encodeBuild(vehicle.build),
    seed: (vehicle.trackSeed >>> 0).toString(16),
    by: vehicle.name,
    m: roundDistance(vehicle.distance).toString(),
  });
  return `?${params.toString()}`;
}

/** Reads a share link's query string. Null unless it holds a well-formed vehicle. */
export function parseShareQuery(query: string): SharedVehicle | null {
  const params = new URLSearchParams(query);
  const code = params.get('drive');
  const seed = params.get('seed') ?? '';
  if (!code || code.length > 4096 || !/^[0-9a-f]{1,8}$/.test(seed)) return null;
  const build = decodeBuild(code);
  if (!build) return null;
  return {
    name: cleanName(params.get('by') ?? ''),
    build,
    distance: roundDistance(Number(params.get('m') ?? 0)),
    trackSeed: parseInt(seed, 16),
  };
}
