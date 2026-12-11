/**
 * Track themes: the same connected track pieces, dressed as different roads.
 *
 * A theme is looks only. It never changes the hill, the gadgets, the grip or
 * anything else a run's distance depends on, and it is picked from the track
 * seed, so a leaderboard test drive shows the same road the score was set on.
 *
 * To add a theme: add its id to `TrackThemeId` in core/contracts.ts, describe
 * it here, and give it a weight in `THEME_WEIGHTS`. Barrier props live in
 * barriers.ts, roadside props in scenery.ts.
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

export type RoadsideProp = 'lamp' | 'sign' | 'hayRoll' | 'scarecrow' | 'cactus' | 'mesa' | 'bones' | 'snowman' | 'iceSpike' | 'stump';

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
  };
  /**
   * What the kit's track piece is painted (base and side rails), or null to
   * keep the kit's own colours.
   */
  kerb: number | null;
  /** Height of the kit piece: the toy track's tall rails, or a road's low kerbs. */
  pieceHeight: number;
  /** Raised on the kit's supports above the hillside (the toy track), or lying on the ground like a road. */
  raised: boolean;
  /** The strip of ground along each side of a road, where the barriers stand. */
  verge: number;
  /** Four shades for the hillside's facets. */
  ground: readonly [number, number, number, number];
  trees: {
    /** Least and most per 44 m of track. */
    count: readonly [number, number];
    /** Share of pines among them, 0 to 1. */
    pines: number;
    /** A cap of snow on each. */
    snowy: boolean;
  };
  rocks: { count: readonly [number, number]; colors: readonly number[] };
  /** Things dotted about beside the road, with how many per 44 m of track on average. */
  roadside: readonly { prop: RoadsideProp; perChunk: number }[];
  barriers: readonly BarrierRun[];
}

const GREEN: TrackTheme['ground'] = [0x7fc05c, 0x8fcf6a, 0x6fb04f, 0x9ad673];

export const THEMES: Record<TrackThemeId, TrackTheme> = {
  // The original: bright toy plastic on blue supports, high above the grass.
  toy: {
    id: 'toy',
    name: 'Toy Track',
    road: { color: 0xf58545, worn: 0x9a431c, patch: 0, patchAmount: 0, speckle: 0, rut: 0, rutAmount: 0, edge: 0, edgeAmount: 0, centreLine: 0xfff3d6, edgeLine: null },
    kerb: null,
    pieceHeight: 0.9,
    raised: true,
    verge: 0,
    ground: GREEN,
    trees: { count: [5, 9], pines: 0.5, snowy: false },
    rocks: { count: [2, 5], colors: [0x8d99ae, 0xa3acb9] },
    roadside: [],
    barriers: [],
  },
  paved: {
    id: 'paved',
    name: 'Blacktop',
    road: { color: 0x4b4e57, worn: 0x2e3038, patch: 0x3a3c44, patchAmount: 0.75, speckle: 0.16, rut: 0x3d3f47, rutAmount: 0.35, edge: 0x5b5d63, edgeAmount: 0.3, centreLine: 0xf6c343, edgeLine: 0xeeeeea },
    kerb: 0xb9bcc2,
    pieceHeight: 0.54,
    raised: false,
    verge: 0x8a8d86,
    ground: GREEN,
    trees: { count: [4, 8], pines: 0.35, snowy: false },
    rocks: { count: [1, 3], colors: [0x8d99ae, 0xa3acb9] },
    roadside: [
      { prop: 'lamp', perChunk: 1 },
      { prop: 'sign', perChunk: 0.5 },
    ],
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
    road: { color: 0x9a6b42, worn: 0x6b4526, patch: 0xb07c4c, patchAmount: 0.6, speckle: 0.2, rut: 0x6f4a2b, rutAmount: 0.6, edge: 0x8a8a4a, edgeAmount: 0.75, centreLine: null, edgeLine: null },
    kerb: 0x8b5e3c,
    pieceHeight: 0.42,
    raised: false,
    verge: 0x86934e,
    ground: [0x8fbf52, 0xa6cc5e, 0x7fae48, 0xb7d36a],
    trees: { count: [4, 8], pines: 0.2, snowy: false },
    rocks: { count: [1, 3], colors: [0x9a8f80, 0xa8a090] },
    roadside: [
      { prop: 'hayRoll', perChunk: 1.6 },
      { prop: 'scarecrow', perChunk: 0.3 },
      { prop: 'stump', perChunk: 0.6 },
    ],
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
    road: { color: 0xd9a868, worn: 0xa8743f, patch: 0xe6bd80, patchAmount: 0.7, speckle: 0.14, rut: 0xb88350, rutAmount: 0.5, edge: 0xe9c88f, edgeAmount: 0.8, centreLine: null, edgeLine: null },
    kerb: 0xb5763f,
    pieceHeight: 0.42,
    raised: false,
    verge: 0xe2bd82,
    ground: [0xe6c088, 0xdcb277, 0xeccb96, 0xd4a76b],
    trees: { count: [0, 0], pines: 0, snowy: false },
    rocks: { count: [4, 8], colors: [0xc0683c, 0xb05a34, 0xd07a48] },
    roadside: [
      { prop: 'cactus', perChunk: 3.5 },
      { prop: 'mesa', perChunk: 0.7 },
      { prop: 'bones', perChunk: 0.3 },
    ],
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
    road: { color: 0xcfdfec, worn: 0x9dbbd2, patch: 0xb3cfe3, patchAmount: 0.8, speckle: 0.07, rut: 0xa7c3d9, rutAmount: 0.55, edge: 0xffffff, edgeAmount: 0.9, centreLine: null, edgeLine: null },
    kerb: 0xcfdde8,
    pieceHeight: 0.42,
    raised: false,
    verge: 0xf4f8fb,
    ground: [0xf2f6fa, 0xe6eef5, 0xffffff, 0xdce7f0],
    trees: { count: [6, 10], pines: 1, snowy: true },
    rocks: { count: [1, 4], colors: [0x8d99ae, 0xb9c6d6] },
    roadside: [
      { prop: 'snowman', perChunk: 0.4 },
      { prop: 'iceSpike', perChunk: 1.2 },
    ],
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
