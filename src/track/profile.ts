import { createRng } from '../core/rng';

/**
 * The shape of the hill. Pure maths (no Three.js, no physics) so it can be
 * tested and so a track is a pure function of its seed.
 *
 * The track is a string of cycles: a steep drop, a smooth blend, a nearly
 * flat run-out, a smooth blend into the next drop. The grade (metres dropped
 * per metre travelled) is piecewise linear between knots, so the surface is
 * smooth and can never go uphill. Drops get gentler and run-outs longer with
 * distance, and far enough out the hill fades into a plain, so every run ends.
 */

/** The surface continues this far behind the start line, so the vehicle has something to sit on. */
export const START_RUNUP = 8;

export const PROFILE_TUNING = {
  /** Grade of the very first drop (0.48 is about 26 degrees). */
  firstGrade: 0.48,
  /** Later drops: a random grade in this range, scaled by the fade ... */
  steepGrade: [0.34, 0.55] as const,
  /** ... which halves every this many metres. Run-outs fade the same way, so far enough out the world is flat. */
  fadeHalfLife: 450,
  steepLength: [45, 85] as const,
  flatGrade: [0.004, 0.028] as const,
  flatLength: [45, 80] as const,
  /** Run-outs stretch by 100% every this many metres. */
  flatGrowth: 600,
  /** Length of the curve at the bottom of a drop. */
  blend: 16,
  /**
   * Length of the curve over the top of the next drop. Long, so the track
   * falls away gently enough for a vehicle at speed to stay on its wheels
   * (a crest this long holds a vehicle down up to roughly 28 m/s).
   */
  crest: 40,
};

export interface Profile {
  /** Surface height at z. Never increases with z. */
  heightAt(z: number): number;
  /** Downhill slope at z in radians, >= 0. */
  slopeAt(z: number): number;
  /** Metres dropped per metre travelled at z, >= 0. */
  gradeAt(z: number): number;
  /**
   * The piece of hill containing z. The track alternates between two kinds:
   * a `hill` (a flat run-out, the crest after it and the drop after that: it
   * only ever curves downward) and a `valley` (the curve at the bottom of a
   * drop: it only ever curves upward). `bends` are where the hill's crest
   * starts and ends (empty for the very first drop and for valleys).
   */
  partAt(z: number): { z0: number; z1: number; kind: 'hill' | 'valley'; bends: number[] };
}

export function createProfile(seed: number): Profile {
  const root = createRng(seed).fork('profile');
  const T = PROFILE_TUNING;
  // Knots: at zs[i] the grade is gs[i] and the height ys[i]; linear grade in between.
  const zs: number[] = [0];
  const gs: number[] = [T.firstGrade];
  const ys: number[] = [0];
  let cycles = 0;

  const push = (z: number, g: number): void => {
    const i = zs.length - 1;
    const dz = z - zs[i]!;
    ys.push(ys[i]! - ((gs[i]! + g) / 2) * dz);
    zs.push(z);
    gs.push(g);
  };

  const addCycle = (): void => {
    const rng = root.fork(`cycle-${cycles}`);
    const z = zs[zs.length - 1]!;
    const steep = gs[gs.length - 1]!;
    const steepEnd = z + rng.range(...T.steepLength);
    const flatStart = steepEnd + T.blend;
    const flat = rng.range(...T.flatGrade) * Math.pow(0.5, flatStart / T.fadeHalfLife);
    const flatEnd = flatStart + rng.range(...T.flatLength) * (1 + flatStart / T.flatGrowth);
    const nextStart = flatEnd + T.crest;
    const nextSteep = rng.range(...T.steepGrade) * Math.pow(0.5, nextStart / T.fadeHalfLife);
    push(steepEnd, steep);
    push(flatStart, flat);
    push(flatEnd, flat);
    push(nextStart, Math.max(flat, nextSteep));
    cycles++;
  };

  /** Index of the knot at or before z (z >= 0). */
  const find = (z: number): number => {
    while (zs[zs.length - 1]! <= z) addCycle();
    let lo = 0;
    let hi = zs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (zs[mid]! <= z) lo = mid;
      else hi = mid;
    }
    return lo;
  };

  const gradeAt = (z: number): number => {
    if (z <= 0) return T.firstGrade;
    const i = find(z);
    const t = (z - zs[i]!) / (zs[i + 1]! - zs[i]!);
    return gs[i]! + (gs[i + 1]! - gs[i]!) * t;
  };

  return {
    // Behind the start line the first slope simply continues upward.
    heightAt(z) {
      if (z <= 0) return -T.firstGrade * z;
      const i = find(z);
      const dz = z - zs[i]!;
      const span = zs[i + 1]! - zs[i]!;
      return ys[i]! - (gs[i]! * dz + ((gs[i + 1]! - gs[i]!) * dz * dz) / (2 * span));
    },
    gradeAt,
    slopeAt: (z) => Math.atan(gradeAt(z)),
    partAt(z) {
      // Knots repeat in fours: drop start, drop end, run-out start, run-out end.
      const i = find(Math.max(0, z));
      if (i === 0) return { z0: 0, z1: zs[1]!, kind: 'hill', bends: [] };
      if (i % 4 === 1) return { z0: zs[i]!, z1: zs[i + 1]!, kind: 'valley', bends: [] };
      const start = i % 4 === 0 ? i - 2 : i - ((i % 4) - 2);
      find(zs[start + 2]!); // make sure the drop after the crest exists
      return { z0: zs[start]!, z1: zs[start + 3]!, kind: 'hill', bends: [zs[start + 1]!, zs[start + 2]!] };
    },
  };
}
