import { createRng, mixSeed } from '../core/rng';
import type { Placement } from './layout';

/**
 * Where everything in a stretch of road works goes, worked out from its
 * placement alone, so the builder that stands it up (construction.ts) and the
 * road lumps the wheels feel (relief.ts) agree.
 *
 * A "Road Work Ahead" sign at the side of the road, then a lane closed off
 * with a taper of cones and a couple of barricades, then a taped-off dig in
 * that lane: a patch of gravel with a spoil heap the wheels ride over, a
 * wheelbarrow and a portable toilet, with a digger parked on the verge
 * leaning over it. Often a line of tape across the whole road at the end.
 *
 * All distances along the track (`z`) are metres from the placement's start.
 */
export const ROADWORK_TUNING = {
  /** The signs stand here. */
  signZ: 1,
  /** Chance of a second sign on the open side too. */
  bothSigns: 0.5,
  /** The cones close the lane between these. */
  taper: [9, 16] as const,
  /** The barricades stand across the closed lane here. */
  barricadeZ: 17.5,
  /** The taped-off dig. */
  dig: [20.5, 32] as const,
  /** The closed lane starts this far from the middle of the road (metres). */
  inner: [0.8, 1.6] as const,
  /** And ends this far from the wall. */
  wallGap: 0.45,
  /** Chance of tape right across the road at the end, and where. */
  across: { chance: 0.65, z: 37.5 },
  /** Gravel lumps: height, and how far apart. */
  gravel: { height: 0.045, grain: 0.32, edge: 0.4 },
  /** The spoil heap: a mound the wheels climb over. */
  heap: { height: [0.22, 0.34] as const, radius: [1.1, 1.5] as const },
  /** Tape is tied this high on its posts. */
  tapeHeight: 0.92,
};

export interface RoadworkShape {
  /** World z where it starts and ends. */
  z0: number;
  z1: number;
  /** The closed lane's side of the road: -1 or +1. */
  side: -1 | 1;
  /** Where the closed lane starts across the road (absolute metres from the middle) and where it ends. */
  inner: number;
  outer: number;
  /** World z of the front and back of the dig. */
  digFrom: number;
  digTo: number;
  /** The spoil heap: world x, world z, radius, height. */
  heap: { x: number; z: number; radius: number; height: number };
  bothSigns: boolean;
  /** World z of the tape across the road, or null. */
  across: number | null;
  /** A seed for the gravel's grain. */
  grain: number;
}

export function roadworkShape(placement: Placement, halfWidth: number): RoadworkShape {
  const T = ROADWORK_TUNING;
  const rng = createRng(placement.seed).fork('roadwork');
  const side = rng.chance() ? 1 : -1;
  const inner = rng.range(...T.inner);
  const outer = halfWidth - T.wallGap;
  const digFrom = placement.z + T.dig[0];
  const digTo = placement.z + T.dig[1];
  const radius = rng.range(...T.heap.radius);
  const heap = {
    x: side * rng.range(inner + radius * 0.6, outer - radius * 0.6),
    z: rng.range(digFrom + radius + 0.6, digTo - radius - 0.6),
    radius,
    height: rng.range(...T.heap.height),
  };
  const bothSigns = rng.chance(T.bothSigns);
  const across = rng.chance(T.across.chance) ? placement.z + T.across.z : null;
  return { z0: placement.z, z1: placement.z + placement.length, side, inner, outer, digFrom, digTo, heap, bothSigns, across, grain: mixSeed(placement.seed, 0x6a7e1) };
}

const hump = (t: number): number => (t >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * t));
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Repeatable 0..1 for a grid cell. */
function cell(seed: number, a: number, b: number): number {
  return mixSeed(mixSeed(seed, a | 0), b | 0) / 4294967296;
}

/** Inside the dig: 1, fading to 0 over the gravel's edge. */
export function inDig(shape: RoadworkShape, x: number, z: number): number {
  const e = ROADWORK_TUNING.gravel.edge;
  const ax = Math.abs(x);
  if (Math.sign(x) !== shape.side) return 0;
  const across = Math.min(ax - shape.inner, shape.outer - ax);
  const along = Math.min(z - shape.digFrom, shape.digTo - z);
  return smooth(Math.min(across, along) / e);
}

/** The gravel and spoil heap at (x, z): height above the road, never negative. */
export function roadworkHeight(shape: RoadworkShape, x: number, z: number): number {
  if (z < shape.digFrom - 0.1 || z > shape.digTo + 0.1) return 0;
  const inside = inDig(shape, x, z);
  if (inside <= 0) return 0;
  const { height, grain } = ROADWORK_TUNING.gravel;
  // Loose stones: little bumps on a grid, each its own height.
  const gx = x / grain;
  const gz = z / grain;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix - 0.5;
  const fz = gz - iz - 0.5;
  const stone = height * (0.35 + 0.65 * cell(shape.grain, ix, iz)) * hump(Math.hypot(fx, fz) * 1.6);
  const { heap } = shape;
  const mound = heap.height * hump(Math.hypot((x - heap.x) / heap.radius, (z - heap.z) / (heap.radius * 1.25)));
  return inside * Math.max(mound + stone * 0.6, stone + height * 0.25);
}
