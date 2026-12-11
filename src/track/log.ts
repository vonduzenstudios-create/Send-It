import { createRng } from '../core/rng';
import type { Placement } from './layout';

/**
 * Where a log lies, worked out from its placement alone, so the gadget that
 * draws it and the road lumps that the wheels feel (relief.ts) agree.
 *
 * A log is a real obstacle but not a collider: a hard edge across the road
 * stops a vehicle dead (the wheels' sweep reads its side as a wall). It is a
 * tall, sharp lump in the road instead, which wheels thump over through their
 * suspension. One side of the vehicle hits it, so it trips and twists, then
 * rolls on.
 */
export const LOG_TUNING = {
  length: [2.8, 3.8] as const,
  /** Height of the lump, metres. */
  height: [0.16, 0.24] as const,
  /** How far the lump runs either side of the log's middle line, metres. */
  halfDepth: 0.42,
  /** Most it is laid askew, radians. */
  skew: 0.25,
};

export interface LogShape {
  /** Middle of the log across the track (world x) and along it (world z, near enough). */
  x: number;
  z: number;
  length: number;
  height: number;
  yaw: number;
}

export function logShape(placement: Placement, halfWidth: number): LogShape {
  const T = LOG_TUNING;
  const rng = createRng(placement.seed).fork('log');
  const length = rng.range(...T.length);
  const height = rng.range(...T.height);
  const x = rng.range(-1, 1) * (halfWidth - length / 2 - 0.3);
  const yaw = rng.range(-T.skew, T.skew);
  return { x, z: placement.z + placement.length / 2, length, height, yaw };
}

const hump = (t: number): number => (t >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * t));

/** The log's lump at (x, z): its height above the road. */
export function logHeight(log: LogShape, x: number, z: number): number {
  const dx = x - log.x;
  const c = Math.cos(log.yaw);
  const s = Math.sin(log.yaw);
  // Along the log, and across it.
  const along = dx * c - (z - log.z) * s;
  const across = dx * s + (z - log.z) * c;
  const end = Math.abs(along) - log.length / 2;
  if (end > 0.15) return 0;
  const taper = end <= 0 ? 1 : hump(end / 0.15);
  return log.height * taper * hump(Math.abs(across) / LOG_TUNING.halfDepth);
}
