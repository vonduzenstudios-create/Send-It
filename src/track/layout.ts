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

export interface Placement {
  index: number;
  kind: GadgetType;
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
  ramp: { flat: 3, steep: 1, length: 8, planar: true },
  bump: { flat: 1, steep: 1.5, length: 8, planar: true },
  dynamite: { flat: 3, steep: 2, length: 4, planar: true },
  conveyor: { flat: 3.5, steep: 0.5, length: 18, planar: true },
  trampoline: { flat: 3, steep: 0.5, length: 5, planar: true },
  fan: { flat: 3, steep: 1, length: 24, planar: false },
  cannon: { flat: 2.5, steep: 0, length: 13, planar: true },
  geyser: { flat: 2.5, steep: 0, length: 6, planar: true },
  bumper: { flat: 2, steep: 2.5, length: 6, planar: false },
  log: { flat: 2, steep: 2, length: 4, planar: true },
  slick: { flat: 1.5, steep: 2.5, length: 14, planar: true },
  slingshot: { flat: 1.5, steep: 0, length: 5, planar: true },
  barrel: { flat: 2, steep: 1.5, length: 30, planar: false },
};

export const LAYOUT_TUNING = {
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

export function createLayout(seed: number, profile: Profile): Layout {
  const root = createRng(seed).fork('gadgets');
  const T = LAYOUT_TUNING;
  const placements: Placement[] = [];
  let cursor = T.firstZ;
  let previous: GadgetType | null = null;

  const addNext = (): void => {
    const index = placements.length;
    const rng = root.fork(`gadget-${index}`);
    const steep = profile.gradeAt(cursor) > T.steepGrade;
    const choices = KINDS.filter((kind) => kind !== previous && (steep ? GADGET_SPECS[kind].steep : GADGET_SPECS[kind].flat) > 0);
    const weights = choices.map((kind) => (steep ? GADGET_SPECS[kind].steep : GADGET_SPECS[kind].flat));
    let roll = rng.next() * weights.reduce((a, b) => a + b, 0);
    let kind: GadgetType = index === 0 ? 'booster' : choices[choices.length - 1]!;
    if (index > 0) {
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
    if (spec.planar) {
      // Slide forward off the curved blends, so it sits flush on the surface.
      for (let tries = 0; tries < 12 && Math.abs(profile.gradeAt(z + spec.length) - profile.gradeAt(z)) > T.maxBend; tries++) z += 4;
    }
    placements.push({ index, kind, z, length: spec.length, seed: rng.int(0, 0x7fffffff) });
    previous = kind;
    cursor = z + spec.length + rng.range(...T.gap) * (1 + z / T.gapGrowth);
  };

  return {
    between(z0, z1) {
      while (cursor < z1) addNext();
      return placements.filter((p) => p.z >= z0 && p.z < z1);
    },
  };
}
