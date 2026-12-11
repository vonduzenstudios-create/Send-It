import { createRng } from '../core/rng';
import type { Profile } from './profile';

/**
 * Where the gadgets go. Pure maths: the same seed always gives the same
 * gadgets at the same places, however far ahead has been asked for.
 */

export type GadgetType =
  | 'booster'
  | 'ramp'
  | 'bump'
  | 'dynamite'
  | 'conveyor'
  | 'trampoline'
  | 'fan'
  | 'cannon'
  | 'geyser'
  | 'bumper'
  | 'log'
  | 'slick'
  | 'slingshot'
  | 'barrel';

/** Loose things to smash through: see obstacles.ts. */
export type ObstacleType = 'pins' | 'cones' | 'cans' | 'jello' | 'boxes' | 'gnomes' | 'dominoes' | 'balls' | 'glass' | 'roadwork';

/** Things that move about on the track: see critters.ts and trolls.ts. They take an obstacle's slot. */
export type CrossingType = 'pets' | 'trolls';

export interface Placement {
  index: number;
  kind: GadgetType | ObstacleType | CrossingType;
  /** Where the gadget starts. */
  z: number;
  /** How much track it occupies. */
  length: number;
  /** Seeds everything else about it (side, size, strength). */
  seed: number;
}

interface Spec {
  /** How likely on a run-out and on a drop. */
  flat: number;
  steep: number;
  length: number;
  /** Needs a straight piece of track under its whole length. */
  planar: boolean;
}

export const GADGET_SPECS: Record<GadgetType, Spec> = {
  booster: { flat: 3, steep: 3, length: 4, planar: true },
  // Ramps and bumps are the only things that make the road climb, so they are kept rare.
  ramp: { flat: 1.5, steep: 0.5, length: 8, planar: true },
  bump: { flat: 0.5, steep: 0.8, length: 8, planar: true },
  dynamite: { flat: 3, steep: 2, length: 4, planar: true },
  conveyor: { flat: 3.5, steep: 0.5, length: 18, planar: true },
  trampoline: { flat: 3, steep: 0.5, length: 5, planar: true },
  fan: { flat: 3, steep: 1, length: 24, planar: false },
  cannon: { flat: 2.5, steep: 0, length: 13, planar: true },
  geyser: { flat: 2.5, steep: 0, length: 6, planar: true },
  bumper: { flat: 2, steep: 2.5, length: 6, planar: false },
  log: { flat: 2, steep: 2, length: 4, planar: true },
  slick: { flat: 1.5, steep: 2.5, length: 14, planar: true },
  slingshot: { flat: 0.6, steep: 0, length: 5, planar: true },
  barrel: { flat: 2, steep: 1.5, length: 30, planar: false },
};

/**
 * Obstacles are extra: they are slotted in between the gadgets, from their
 * own random stream, and never take a gadget's place.
 */
export const OBSTACLE_SPECS: Record<ObstacleType, Spec> = {
  pins: { flat: 3, steep: 1, length: 5, planar: false },
  cones: { flat: 2.5, steep: 2.5, length: 9, planar: false },
  cans: { flat: 2, steep: 1.5, length: 4, planar: false },
  jello: { flat: 1.6, steep: 0, length: 6, planar: true },
  boxes: { flat: 2, steep: 1, length: 3, planar: false },
  gnomes: { flat: 1.6, steep: 1, length: 3, planar: false },
  dominoes: { flat: 1.6, steep: 0, length: 9, planar: true },
  balls: { flat: 1.5, steep: 1.5, length: 4, planar: false },
  glass: { flat: 1.2, steep: 0.8, length: 3, planar: false },
  /** A whole stretch of road works (roadwork.ts, construction.ts): sign, closed lane, taped-off dig. */
  roadwork: { flat: 0.5, steep: 0.35, length: 40, planar: false },
};

/**
 * Pets wandering across and troll kids with a trip line. They are dealt from
 * the same hand as the obstacles (one of them, or an obstacle, in the gap
 * after a gadget), so they never crowd the smashables or the gadgets.
 */
export const CROSSING_SPECS: Record<CrossingType, Spec> = {
  pets: { flat: 1.8, steep: 1.1, length: 10, planar: false },
  trolls: { flat: 1.3, steep: 0.9, length: 6, planar: true },
};

export const isCrossing = (kind: string): kind is CrossingType => kind in CROSSING_SPECS;
/** Anything dealt into the gap after a gadget: a smashable obstacle or a crossing. */
export const isObstacle = (kind: string): kind is ObstacleType | CrossingType => kind in OBSTACLE_SPECS || kind in CROSSING_SPECS;
export const specOf = (kind: GadgetType | ObstacleType | CrossingType): Spec =>
  kind in OBSTACLE_SPECS ? OBSTACLE_SPECS[kind as ObstacleType] : kind in CROSSING_SPECS ? CROSSING_SPECS[kind as CrossingType] : GADGET_SPECS[kind as GadgetType];

export const LAYOUT_TUNING = {
  /** No obstacles before this (metres): the first drop is for getting going. */
  obstaclesFrom: 60,
  /** How likely an obstacle follows a gadget. */
  obstacleChance: 0.6,
  /** Clear track before and after an obstacle, in metres. */
  obstacleGap: [3, 6] as const,
  /** First gadget (always a booster) sits here. */
  firstZ: 26,
  /** Clear track between gadgets, in metres ... */
  gap: [5, 13] as const,
  /** ... stretching by 100% every this many metres, so gadgets thin out and runs end. */
  gapGrowth: 350,
  /** A drop counts as steep above this grade. */
  steepGrade: 0.1,
  /** "Planar" gadgets wait until the grade changes less than this over their length. */
  maxBend: 0.02,
};

export interface Layout {
  /** Gadgets that start in [z0, z1), in order. */
  between(z0: number, z1: number): Placement[];
}

const KINDS = Object.keys(GADGET_SPECS) as GadgetType[];
type Extra = ObstacleType | CrossingType;
const EXTRA_SPECS: Record<Extra, Spec> = { ...OBSTACLE_SPECS, ...CROSSING_SPECS };
const OBSTACLES = Object.keys(EXTRA_SPECS) as Extra[];

export function createLayout(seed: number, profile: Profile): Layout {
  const root = createRng(seed).fork('gadgets');
  const T = LAYOUT_TUNING;
  const placements: Placement[] = [];
  let cursor = T.firstZ;
  let previous: GadgetType | null = null;
  let previousObstacle: Extra | null = null;
  let gadgets = 0;

  /** Slide forward off the curved blends, so it sits flush on the surface. */
  const settle = (z: number, length: number): number => {
    for (let tries = 0; tries < 12 && Math.abs(profile.gradeAt(z + length) - profile.gradeAt(z)) > T.maxBend; tries++) z += 4;
    return z;
  };

  /** Maybe something to smash through, after the gadget that ends at `from`. Returns where the track is clear again. */
  const addObstacle = (from: number, slot: number): number => {
    const rng = root.fork(`obstacle-${slot}`);
    if (from < T.obstaclesFrom || !rng.chance(T.obstacleChance)) return from;
    let z = from + rng.range(...T.obstacleGap);
    const steep = profile.gradeAt(z) > T.steepGrade;
    const weight = (kind: Extra): number => (steep ? EXTRA_SPECS[kind].steep : EXTRA_SPECS[kind].flat);
    const choices = OBSTACLES.filter((kind) => kind !== previousObstacle && weight(kind) > 0);
    let roll = rng.next() * choices.reduce((sum, kind) => sum + weight(kind), 0);
    let kind = choices[choices.length - 1]!;
    for (const choice of choices) {
      roll -= weight(choice);
      if (roll < 0) {
        kind = choice;
        break;
      }
    }
    const spec = EXTRA_SPECS[kind];
    if (spec.planar) z = settle(z, spec.length);
    placements.push({ index: placements.length, kind, z, length: spec.length, seed: rng.int(0, 0x7fffffff) });
    previousObstacle = kind;
    return z + spec.length;
  };

  const addNext = (): void => {
    const index = placements.length;
    const slot = gadgets++;
    const rng = root.fork(`gadget-${slot}`);
    const steep = profile.gradeAt(cursor) > T.steepGrade;
    const choices = KINDS.filter((kind) => kind !== previous && (steep ? GADGET_SPECS[kind].steep : GADGET_SPECS[kind].flat) > 0);
    const weights = choices.map((kind) => (steep ? GADGET_SPECS[kind].steep : GADGET_SPECS[kind].flat));
    let roll = rng.next() * weights.reduce((a, b) => a + b, 0);
    let kind: GadgetType = slot === 0 ? 'booster' : choices[choices.length - 1]!;
    if (slot > 0) {
      for (let i = 0; i < choices.length; i++) {
        roll -= weights[i]!;
        if (roll < 0) {
          kind = choices[i]!;
          break;
        }
      }
    }
    const spec = GADGET_SPECS[kind];
    let z = cursor;
    if (spec.planar) z = settle(z, spec.length);
    placements.push({ index, kind, z, length: spec.length, seed: rng.int(0, 0x7fffffff) });
    previous = kind;
    // An obstacle goes into the gap after the gadget where it fits, so the gadgets stay as close together as they were.
    const end = z + spec.length;
    const next = end + rng.range(...T.gap) * (1 + z / T.gapGrowth);
    const clear = addObstacle(end, slot);
    cursor = clear > end ? Math.max(next, clear + T.obstacleGap[0]) : next;
  };

  return {
    between(z0, z1) {
      while (cursor < z1) addNext();
      return placements.filter((p) => p.z >= z0 && p.z < z1);
    },
  };
}
