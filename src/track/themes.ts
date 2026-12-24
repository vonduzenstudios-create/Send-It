/**
 * Track themes: the same connected track pieces, dressed as different roads.
 *
 * A theme is looks only. It never changes the hill, the gadgets, the grip or
 * anything else a run's distance depends on, and it is picked from the track
 * seed, so a leaderboard test drive shows the same road the score was set on.
 *
 * To add a theme: add its id to `TrackThemeId` in core/contracts.ts, describe
 * it here, and give it a weight in `THEME_WEIGHTS`. Barrier props live in
 * barriers.ts; what stands on the hillside is in recipes.ts, arches in arches.ts.
 */
import type { TrackThemeId } from '../core/contracts';
import { createRng } from '../core/rng';

export type BarrierProp = 'hayBale' | 'tyre' | 'trafficBarrel' | 'jersey' | 'cone' | 'fence' | 'oilDrum' | 'boulder' | 'snowBank' | 'pole' | 'crate';

/** A stretch of one kind of barrier along the side of the road. */
export interface BarrierRun {
  prop: BarrierProp;
  /** How likely this run is, against the theme's other runs. */
  weight: number;
  /** Metres from one to the next. */
  spacing: number;
  /** How many are piled on top of each other, least and most. */
  layers?: readonly [number, number];
  /** Colours an item may be painted. Multiplies the prop's own colours. */
  tints?: readonly number[];
  /** `cycle` paints them in order (red, white, red ...) instead of at random. */
  tintOrder?: 'random' | 'cycle';
  /** How far an item may be turned out of line, radians. */
  wobble?: number;
}

export interface TrackTheme {
  id: TrackThemeId;
  name: string;
  road: {
    color: number;
    /** Lumps are drawn towards this colour the taller they are. */
    worn: number;
    /** Slow drifts of a second colour along the road (repairs, damp patches), and how strong, 0 to 1. */
    patch: number;
    patchAmount: number;
    /** Grain: how much each point of the road is lightened or darkened at random, 0 to 1. */
    speckle: number;
    /** Two wheel ruts down the road, and how strong, 0 to 1. */
    rut: number;
    rutAmount: number;
    /** The outer edge of the road fades to this (loose dirt, drifted snow), and how strong, 0 to 1. */
    edge: number;
    edgeAmount: number;
    /** Dashed line down the middle, or none. */
    centreLine: number | null;
    /** Solid line down each side, or none. */
    edgeLine: number | null;
    /** More lines down both sides of the middle, `at` metres out. */
    stripes?: readonly { at: number; width: number; color: number }[];
    /** Shine: 1 is chalk, 0.4 is polished plastic. */
    roughness: number;
  };
  /**
   * The kerb down each side of a road: its colours in turn, how many metres
   * of each, how high, and how lumpy (0 cut stone, 1 heaped snow). Null for
   * the toy track, which has the kit's own rails.
   */
  kerb: { colors: readonly number[]; run: number; height: number; lump: number } | null;
  /** Raised on the kit's supports above the hillside (the toy track), or lying on the ground like a road. */
  raised: boolean;
  /** The strip of ground along each side of a road, where the barriers stand. */
  verge: number;
  /** Four shades for the hillside's facets. */
  ground: readonly [number, number, number, number];
  /** How those shades are laid out: chequers, garden lawn, a quilt of fields, layered rock, or drifts. */
  groundStyle: 'mown' | 'lawn' | 'fields' | 'dunes' | 'drifts';
  /** The other colours that pattern uses (crops, strata, shadowed snow). */
  fields: readonly number[];
  /** The mountains on the horizon: how high, how jagged (0 to 1), colours from foot to top, and a snow cap or none. */
  far: { low: number; high: number; sharp: number; base: number; top: number; cap: number | null };
  /** The boards on the arches. */
  board: { back: string; ink: string; accent: string };
  barriers: readonly BarrierRun[];
}

const GREEN: TrackTheme['ground'] = [0x6db552, 0x80c55c, 0x92d268, 0xa8dc72];

export const THEMES: Record<TrackThemeId, TrackTheme> = {
  // The original: bright toy plastic on blue supports, high above the grass.
  toy: {
    id: 'toy',
    name: 'Toy Track',
    road: { color: 0xf58545, worn: 0x9a431c, patch: 0, patchAmount: 0, speckle: 0, rut: 0, rutAmount: 0, edge: 0, edgeAmount: 0, centreLine: 0xfff3d6, edgeLine: null, stripes: [{ at: 4.55, width: 0.34, color: 0xffd23f }, { at: 1.75, width: 0.12, color: 0xffa566 }], roughness: 0.42 },
    kerb: null,
    raised: true,
    verge: 0,
    ground: GREEN,
    groundStyle: 'mown',
    fields: [0x7fc05c],
    far: { low: 14, high: 62, sharp: 0.1, base: 0x6fb86a, top: 0xb5e08a, cap: null },
    board: { back: '#2f6fbf', ink: '#ffffff', accent: '#ffd23f' },
    barriers: [],
  },
  paved: {
    id: 'paved',
    name: 'Blacktop',
    road: { color: 0x4b4e57, worn: 0x2e3038, patch: 0x3a3c44, patchAmount: 0.75, speckle: 0.16, rut: 0x3d3f47, rutAmount: 0.35, edge: 0x5b5d63, edgeAmount: 0.3, centreLine: 0xf6c343, edgeLine: 0xeeeeea, roughness: 0.92 },
    kerb: { colors: [0xe03a30, 0xf4f4f0], run: 1.375, height: 0.2, lump: 0 },
    raised: false,
    verge: 0x8a8d86,
    ground: GREEN,
    groundStyle: 'lawn',
    fields: [0x5f9f4c, 0xa9d76a, 0x74b256],
    far: { low: 14, high: 58, sharp: 0.3, base: 0x4f8f6a, top: 0x8fbf8a, cap: null },
    board: { back: '#1f7a4d', ink: '#ffffff', accent: '#ffe28a' },
    barriers: [
      { prop: 'tyre', weight: 3, spacing: 0.98, layers: [2, 4], tints: [0x26272c, 0x26272c, 0x303138, 0xd9342b, 0xf1f1f1], wobble: 0.5 },
      { prop: 'jersey', weight: 2.5, spacing: 2.15, tints: [0xd9342b, 0xf4f4f0], tintOrder: 'cycle' },
      { prop: 'trafficBarrel', weight: 2, spacing: 1.5, tints: [0xffffff, 0xf2f2f2], wobble: 3 },
      { prop: 'cone', weight: 1, spacing: 1.9, tints: [0xffffff], wobble: 3 },
    ],
  },
  dirt: {
    id: 'dirt',
    name: 'Farm Lane',
    road: { color: 0x9a6b42, worn: 0x6b4526, patch: 0xb07c4c, patchAmount: 0.6, speckle: 0.2, rut: 0x6f4a2b, rutAmount: 0.6, edge: 0x8a8a4a, edgeAmount: 0.75, centreLine: null, edgeLine: null, roughness: 0.95 },
    kerb: { colors: [0x8b5e3c, 0x7a5233, 0x9c6d45], run: 2.75, height: 0.2, lump: 0.25 },
    raised: false,
    verge: 0x86934e,
    ground: [0x7fae48, 0x92c052, 0xa6cc5e, 0xbcd86c],
    groundStyle: 'fields',
    fields: [0xe6c14f, 0xc9a35a, 0x6fa03c, 0xd9d05a, 0x9b7a4a, 0x8f7fc9, 0xf0b84a],
    far: { low: 14, high: 56, sharp: 0.12, base: 0x5f8f4f, top: 0xa9c76a, cap: null },
    board: { back: '#a5281f', ink: '#fff3d6', accent: '#ffd98a' },
    barriers: [
      { prop: 'hayBale', weight: 5, spacing: 1.62, layers: [1, 2], tints: [0xe8c35a, 0xdcb54c, 0xf0cf6a], wobble: 0.12 },
      { prop: 'fence', weight: 2.5, spacing: 2.4, tints: [0xa9814f, 0x9a7446] },
      { prop: 'crate', weight: 1, spacing: 1.25, layers: [1, 2], tints: [0xb98a52, 0xa67a45], wobble: 0.3 },
      { prop: 'tyre', weight: 1, spacing: 0.98, layers: [1, 3], tints: [0x2a2a2e, 0x34343a], wobble: 0.5 },
    ],
  },
  desert: {
    id: 'desert',
    name: 'Dust Bowl',
    road: { color: 0xd9a868, worn: 0xa8743f, patch: 0xe6bd80, patchAmount: 0.7, speckle: 0.14, rut: 0xb88350, rutAmount: 0.5, edge: 0xe9c88f, edgeAmount: 0.8, centreLine: null, edgeLine: null, roughness: 0.9 },
    kerb: { colors: [0xc98a50, 0xb5703c, 0xd9a068], run: 1.375, height: 0.2, lump: 0.4 },
    raised: false,
    verge: 0xe2bd82,
    ground: [0xd4a76b, 0xdfb478, 0xe9c388, 0xf0d09a],
    groundStyle: 'dunes',
    fields: [0xd98f5a, 0xc87345, 0xe6ab72, 0xb9623a],
    far: { low: 12, high: 48, sharp: 0.45, base: 0xb5623c, top: 0xe8a066, cap: null },
    board: { back: '#6b3a22', ink: '#ffe9bd', accent: '#ffb84d' },
    barriers: [
      { prop: 'oilDrum', weight: 4, spacing: 1.08, layers: [1, 2], tints: [0xb5482e, 0x2f6f9f, 0xd8a52a, 0x4f7f4a, 0x9c5a3a], wobble: 3 },
      { prop: 'tyre', weight: 2, spacing: 0.98, layers: [1, 3], tints: [0x2a2a2e, 0x3a3532], wobble: 0.5 },
      { prop: 'boulder', weight: 2, spacing: 1.7, tints: [0xc0683c, 0xb05a34, 0xd07a48], wobble: 3 },
      { prop: 'fence', weight: 1.5, spacing: 2.4, tints: [0xb9a07a, 0xa89070] },
    ],
  },
  snow: {
    id: 'snow',
    name: 'Snow Run',
    road: { color: 0xcfdfec, worn: 0x9dbbd2, patch: 0xb3cfe3, patchAmount: 0.8, speckle: 0.07, rut: 0xa7c3d9, rutAmount: 0.55, edge: 0xffffff, edgeAmount: 0.9, centreLine: null, edgeLine: null, roughness: 0.55 },
    kerb: { colors: [0xf4f9ff, 0xe3eef8], run: 0.6875, height: 0.32, lump: 0.6 },
    raised: false,
    verge: 0xf4f8fb,
    ground: [0xdce7f0, 0xe8f0f7, 0xf4f8fc, 0xffffff],
    groundStyle: 'drifts',
    fields: [0xb9d0e6],
    far: { low: 34, high: 118, sharp: 0.85, base: 0x5f7fa5, top: 0x8fabc9, cap: 0xffffff },
    board: { back: '#26394f', ink: '#ffffff', accent: '#8fd4f2' },
    barriers: [
      { prop: 'snowBank', weight: 5, spacing: 1.55, tints: [0xffffff, 0xf0f5fa, 0xe6eef6], wobble: 3 },
      { prop: 'pole', weight: 2, spacing: 3.2, tints: [0xffffff] },
      { prop: 'jersey', weight: 1.5, spacing: 2.15, tints: [0xd9342b, 0xf4f4f0], tintOrder: 'cycle' },
      { prop: 'hayBale', weight: 1, spacing: 1.62, layers: [1, 2], tints: [0xe8c35a, 0xdcb54c], wobble: 0.12 },
    ],
  },
};

/** How often each theme comes up. */
export const THEME_WEIGHTS: Record<TrackThemeId, number> = { toy: 1, paved: 1.5, dirt: 1.5, desert: 1, snow: 1 };

export const THEME_IDS = Object.keys(THEMES) as TrackThemeId[];

/** The theme a seed's track is dressed in. Pure: the same seed always gives the same theme. */
export function themeFor(seed: number): TrackTheme {
  let roll = createRng(seed).fork('theme').next() * THEME_IDS.reduce((sum, id) => sum + THEME_WEIGHTS[id], 0);
  for (const id of THEME_IDS) {
    roll -= THEME_WEIGHTS[id];
    if (roll < 0) return THEMES[id];
  }
  return THEMES.toy;
}

/**
 * For looking at a theme on purpose: `?theme=dirt` in the address picks it
 * whatever the seed says. Null when absent, unknown, or outside a browser.
 */
export function themeOverride(): TrackTheme | null {
  if (typeof location === 'undefined') return null;
  const asked = new URLSearchParams(location.search).get('theme');
  return asked && asked in THEMES ? THEMES[asked as TrackThemeId] : null;
}
