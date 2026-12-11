import { mixSeed } from '../core/rng';
import { isObstacle, specOf } from './layout';
import type { Layout } from './layout';
import { logHeight, logShape, type LogShape } from './log';
import { roadworkHeight, roadworkShape, type RoadworkShape } from './roadwork';

/**
 * The lumps in the road. Pure maths: a height above the smooth track surface
 * at (x, z), never negative, the same for the same seed.
 *
 * The solid track stays perfectly smooth (see solid.ts for why). The lumps
 * exist only as this height: wheels ride over it through their suspension
 * (`ctx.physics.relief`), and index.ts draws it as the road's skin.
 *
 * Four layers, all different across the width of the track, so the left and
 * right wheels never get quite the same road and the vehicle rocks:
 *
 *   ripple   small, close-set unevenness, everywhere
 *   swell    longer, lazier undulations that come and go along the track
 *   lumps    single mounds dotted about, the size of a manhole cover
 *   ribs     ridges right across the track, alone or as a short washboard
 *   logs     the log gadget: one tall, sharp ridge across a single lane (log.ts)
 *   works    road works: gravel and a spoil heap in the closed lane (roadwork.ts)
 *
 * Under flat gadgets (boosters, conveyors, ramps ...) the road is smoothed
 * out, so their pads sit flush.
 */
export const RELIEF_TUNING = {
  /** Smooth for this far from the start line, then the lumps fade in over `fadeIn` metres. */
  startClear: 4,
  fadeIn: 8,
  /** Heights in metres; lengths are the distance from one crest to the next. */
  ripple: { height: 0.018, length: 1.7, across: 1.3 },
  swell: { height: 0.055, length: 6.5, across: 4 },
  /** Rough stretches and calm stretches alternate about this often (metres). */
  roughLength: 60,
  /** One chance of a mound in every `every` metres of track. */
  lumps: { every: 4, chance: 0.55, radius: [0.5, 1.1] as const, height: [0.025, 0.055] as const },
  /** One chance of a set of ridges in every `every` metres of track. */
  ribs: { every: 26, chance: 0.6, count: [1, 5] as const, length: [1.3, 2.2] as const, height: [0.022, 0.045] as const, skew: 0.22 },
  /** The road is smoothed out this far either side of a flat gadget. */
  gadgetMargin: 1.5,
};

/** The tallest the road can get, all layers at once. */
export const RELIEF_MAX =
  RELIEF_TUNING.ripple.height + RELIEF_TUNING.swell.height + RELIEF_TUNING.lumps.height[1] + RELIEF_TUNING.ribs.height[1];

export type ReliefField = (x: number, z: number) => number;

const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** A repeatable number in [0, 1) for a pair of whole numbers. */
function hash(seed: number, a: number, b: number): number {
  return mixSeed(mixSeed(seed, a | 0), b | 0) / 4294967296;
}

/** Smooth random values in [0, 1], one new value per unit of x and z. */
function noise(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const tx = smooth(x - ix);
  const tz = smooth(z - iz);
  const a = hash(seed, ix, iz);
  const b = hash(seed, ix + 1, iz);
  const c = hash(seed, ix, iz + 1);
  const d = hash(seed, ix + 1, iz + 1);
  return a + (b - a) * tx + (c - a + (a - b - c + d) * tx) * tz;
}

/** A rounded hump: 1 at the middle, 0 from `t` = 1 outwards. */
const hump = (t: number): number => (t >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * t));

export function createRelief(seed: number, layout: Layout, halfWidth: number): ReliefField {
  const T = RELIEF_TUNING;
  const rippleSeed = mixSeed(seed, 0x51ab);
  const swellSeed = mixSeed(seed, 0x7e11);
  const roughSeed = mixSeed(seed, 0x40c4);
  const lumpSeed = mixSeed(seed, 0x1b3d);
  const ribSeed = mixSeed(seed, 0x91f5);

  // Flat gadgets, looked up in 64 m blocks.
  const BLOCK = 64;
  const calm = new Map<number, Array<[number, number]>>();
  const logBlocks = new Map<number, LogShape[]>();
  const logsNear = (z: number): LogShape[] => {
    const block = Math.floor(z / BLOCK);
    let list = logBlocks.get(block);
    if (!list) {
      list = layout
        .between(block * BLOCK - 10, (block + 1) * BLOCK + 2)
        .filter((p) => p.kind === 'log')
        .map((p) => logShape(p, halfWidth));
      logBlocks.set(block, list);
      if (logBlocks.size > 64) logBlocks.delete(logBlocks.keys().next().value!);
    }
    return list;
  };
  const logs = (x: number, z: number): number => {
    let h = 0;
    for (const log of logsNear(z)) if (Math.abs(z - log.z) < 2) h = Math.max(h, logHeight(log, x, z));
    return h;
  };
  const workBlocks = new Map<number, RoadworkShape[]>();
  const works = (x: number, z: number): number => {
    const block = Math.floor(z / BLOCK);
    let list = workBlocks.get(block);
    if (!list) {
      list = layout
        .between(block * BLOCK - 45, (block + 1) * BLOCK + 2)
        .filter((p) => p.kind === 'roadwork')
        .map((p) => roadworkShape(p, halfWidth));
      workBlocks.set(block, list);
      if (workBlocks.size > 64) workBlocks.delete(workBlocks.keys().next().value!);
    }
    let h = 0;
    for (const shape of list) if (z >= shape.digFrom - 0.2 && z <= shape.digTo + 0.2) h = Math.max(h, roadworkHeight(shape, x, z));
    return h;
  };
  const calmNear = (z: number): Array<[number, number]> => {
    const block = Math.floor(z / BLOCK);
    let list = calm.get(block);
    if (!list) {
      list = layout
        .between(block * BLOCK - 40, (block + 1) * BLOCK + T.gadgetMargin + 1)
        .filter((p) => (specOf(p.kind).planar && p.kind !== 'log') || isObstacle(p.kind))
        .map((p): [number, number] => [p.z, p.z + p.length]);
      calm.set(block, list);
      if (calm.size > 64) calm.delete(calm.keys().next().value!);
    }
    return list;
  };

  /** 0 on a flat gadget, rising to 1 a margin away from it. */
  const clearOfGadgets = (z: number): number => {
    let clear = 1;
    for (const [from, to] of calmNear(z)) {
      const outside = Math.max(from - z, z - to);
      if (outside < T.gadgetMargin) clear = Math.min(clear, clamp01(outside / T.gadgetMargin));
    }
    return smooth(clear);
  };

  const lumps = (x: number, z: number): number => {
    const { every, chance, radius, height } = T.lumps;
    const cell = Math.floor(z / every);
    let h = 0;
    for (let c = cell - 1; c <= cell + 1; c++) {
      if (hash(lumpSeed, c, 0) >= chance) continue;
      const r = radius[0] + (radius[1] - radius[0]) * hash(lumpSeed, c, 1);
      const cx = (hash(lumpSeed, c, 2) * 2 - 1) * (halfWidth - 0.6);
      const cz = (c + hash(lumpSeed, c, 3)) * every;
      // A little longer than wide, so a wheel climbs it rather than slapping into it.
      const d = Math.hypot((x - cx) / r, (z - cz) / (r * 1.4));
      if (d < 1) h = Math.max(h, (height[0] + (height[1] - height[0]) * hash(lumpSeed, c, 4)) * hump(d));
    }
    return h;
  };

  const ribs = (x: number, z: number): number => {
    const { every, chance, count, length, height, skew } = T.ribs;
    const cell = Math.floor(z / every);
    let h = 0;
    for (let c = cell - 1; c <= cell; c++) {
      if (hash(ribSeed, c, 0) >= chance) continue;
      const n = count[0] + Math.floor(hash(ribSeed, c, 1) * (count[1] - count[0] + 1));
      const span = length[0] + (length[1] - length[0]) * hash(ribSeed, c, 2);
      const tall = height[0] + (height[1] - height[0]) * hash(ribSeed, c, 3);
      // Laid a little askew, so one side meets each ridge before the other.
      const slant = (hash(ribSeed, c, 4) * 2 - 1) * skew;
      const first = c * every + hash(ribSeed, c, 5) * (every - n * span);
      const along = z - x * slant - first;
      if (along <= 0 || along >= n * span) continue;
      const t = (along % span) / span;
      h = Math.max(h, tall * (0.5 - 0.5 * Math.cos(2 * Math.PI * t)));
    }
    return h;
  };

  return (x, z) => {
    const fade = clamp01((z - T.startClear) / T.fadeIn);
    if (fade <= 0) return 0;
    const log = Math.max(logs(x, z), works(x, z));
    const clear = clearOfGadgets(z);
    if (clear <= 0) return log;
    // Rough stretches and calm ones: the swell and the ripple swell up and die down together.
    const rough = smooth(noise(roughSeed, 0, z / T.roughLength));
    const ripple = T.ripple.height * (0.45 + 0.55 * rough) * noise(rippleSeed, x / T.ripple.across, z / T.ripple.length);
    const swell = T.swell.height * rough * noise(swellSeed, x / T.swell.across, z / T.swell.length);
    return Math.max(log, smooth(fade) * clear * (ripple + swell + lumps(x, z) + ribs(x, z)));
  };
}
