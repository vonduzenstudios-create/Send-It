/**
 * What stands beside each road, and how it is arranged. A recipe has two
 * halves: `scatter`, single things strewn about (trees, rocks, tufts), and
 * `scenes`, little arrangements that belong together (a farmyard, a street
 * of houses, a colony of penguins). Every 44 m of hillside gets a scene or
 * none on each side, and the scatter fills in round it.
 *
 * Looks only. To add a scene, write it in `SCENES` and give it a weight in a
 * theme's recipe.
 */
import type { TrackThemeId } from '../core/contracts';
import type { Rng } from '../core/rng';
import type { PropId } from './catalogue';

export interface PutOptions {
  /** Radians turned from facing the road towards facing up the hill, where the vehicle comes from. */
  turn?: number;
  scale?: number;
  variant?: number;
  /** For buildings: stand level on the highest ground under this footprint (across, along). */
  level?: readonly [number, number];
  /** Metres above the ground (or above the level). */
  lift?: number;
  lean?: readonly [number, number];
}

/** A patch of hillside to arrange things on. `out` is metres away from the road, `along` metres down the hill, both from the patch's middle. */
export interface Plot {
  rng: Rng;
  put(id: PropId, out: number, along: number, options?: PutOptions): void;
  /** A hoarding with one of the theme's slogans on it. */
  billboard(out: number, along: number): void;
  /** Something that moves by itself. */
  moving(what: 'sails' | 'pump' | 'tumbleweed', out: number, along: number, options?: PutOptions): void;
}

export interface Scene {
  /** Room it needs, as a radius, and how far from the middle of the road its middle may be. */
  radius: number;
  reach: readonly [number, number];
  arrange(plot: Plot): void;
}

const HALF = Math.PI / 2;

/** A run of fence panels along the hill (`x` out) or across it. */
function fence(plot: Plot, id: 'railFence' | 'picket', panel: number, out: number, from: number, to: number, across = false): void {
  for (let at = from + panel / 2; at <= to - panel / 2 + 0.01; at += panel) plot.put(id, across ? at : out, across ? out : at, { turn: across ? HALF : 0 });
}
function rows(across: number, along: number, gap: number, put: (out: number, down: number) => void): void {
  for (let o = -across / 2; o <= across / 2; o += gap) for (let a = -along / 2; a <= along / 2; a += gap) put(o, a);
}

export const SCENES = {
  billboard: { radius: 4.5, reach: [12.5, 17], arrange: (p) => p.billboard(0, 0) },

  // ------------------------------------------------------------ town
  homes: {
    radius: 14,
    reach: [18, 26],
    arrange(p) {
      const first = p.rng.int(0, 9);
      for (const [i, z] of [-9, 9].entries()) {
        p.put('house', 1.5, z, { level: [7, 8], variant: first + i, turn: 0.18 });
        p.put('mailbox', -6.2, z + 4.6, { variant: first + i });
        p.put('parkedCar', -3.6, z + 6.6, { variant: p.rng.int(0, 7), turn: HALF, lift: 0.1 });
        for (let k = 0; k < 3; k++) if (p.rng.chance(0.6)) p.put('flamingo', p.rng.range(-5.6, -4.2), z - p.rng.range(0, 5), { turn: p.rng.range(-1, 2) });
        p.put('bush', -2.6, z - 3.4, { variant: p.rng.int(0, 5) });
        p.put('hedge', 5.4, z, { variant: i, scale: 1.2 });
      }
      fence(p, 'picket', 2.4, -7, -15.6, 13.2);
      if (p.rng.chance(0.4)) p.put('peg', -5.2, 0, { variant: p.rng.int(0, 8), turn: 0.8 });
    },
  },
  gasStation: {
    radius: 9.5,
    reach: [18, 22],
    arrange(p) {
      p.put('gasStation', 0, 0, { level: [10, 12], turn: 0.25 });
      p.put('parkedCar', -5.5, 4.5, { variant: p.rng.int(0, 3), level: [10, 12], lift: 0.12, turn: 0.4 });
    },
  },
  donuts: {
    radius: 7,
    reach: [15, 19],
    arrange(p) {
      p.put('donutShop', 0, 0, { level: [6, 7], turn: 0.55 });
      for (const z of [-5, -6.2, 5.4]) p.put('peg', -3.4, z, { variant: p.rng.int(0, 8), turn: 0.7 });
    },
  },
  waterTower: { radius: 5, reach: [24, 40], arrange: (p) => p.put('waterTower', 0, 0, { variant: 1, scale: p.rng.range(1, 1.25), level: [2, 2] }) },
  /** People who came to see this for some reason. */
  fans: {
    radius: 4,
    reach: [9.6, 11],
    arrange(p) {
      const first = p.rng.int(0, 8);
      for (let i = 0; i < 7; i++) p.put('peg', (i % 2) * 1.1 + p.rng.range(-0.2, 0.2), i * 0.85 - 2.6, { variant: first + i, turn: 0.6 + p.rng.range(-0.3, 0.3), scale: p.rng.range(0.95, 1.2) });
    },
  },

  // ------------------------------------------------------------ farm
  farmyard: {
    radius: 16,
    reach: [21, 28],
    arrange(p) {
      p.put('barn', 1, 2, { level: [8, 11], turn: 0.2, variant: p.rng.int(0, 1) });
      p.put('silo', 3, 11.5, { level: [3, 3] });
      if (p.rng.chance(0.5)) p.put('silo', 7, 10, { level: [3, 3], scale: 0.8 });
      p.put('tractor', -8, -7, { turn: 0.9, variant: p.rng.int(0, 1), lift: 0.1 });
      for (let i = 0; i < 5; i++) p.put('chicken', p.rng.range(-9, -6), p.rng.range(-3, 8), { variant: i, turn: p.rng.range(-3, 3) });
      p.put('hayRoll', -6.6, 9, { turn: 0.4 });
      p.put('hayRoll', -7, 11.5, { turn: 1.2 });
      fence(p, 'railFence', 3, -11, -15, 15);
    },
  },
  pasture: {
    radius: 14,
    reach: [21, 34],
    arrange(p) {
      const sheep = p.rng.chance(0.45);
      for (let i = 0; i < (sheep ? 9 : 6); i++) p.put(sheep ? 'sheep' : 'cow', p.rng.range(-7, 8), i * (sheep ? 2.6 : 3.8) - 10.5, { turn: p.rng.range(-3, 3), variant: p.rng.int(0, 19), scale: p.rng.range(1.15, 1.45) });
      fence(p, 'railFence', 3, -10, -13.5, 13.5);
      fence(p, 'railFence', 3, 10, -13.5, 13.5);
      for (const end of [-13.5, 13.5]) fence(p, 'railFence', 3, end, -10, 10, true);
    },
  },
  corn: {
    radius: 12,
    reach: [19, 30],
    arrange(p) {
      rows(15, 19, 1.6, (o, a) => p.put('corn', o + p.rng.range(-0.15, 0.15), a + p.rng.range(-0.2, 0.2), { turn: p.rng.range(0, 6), scale: p.rng.range(1, 1.35) }));
      p.put('scarecrow', -9, -4, { turn: 0.6, scale: 1.25 });
    },
  },
  sunflowers: {
    radius: 11,
    reach: [17, 26],
    arrange: (p) => rows(13, 17, 1.65, (o, a) => p.put('sunflower', o + p.rng.range(-0.2, 0.2), a + p.rng.range(-0.2, 0.2), { turn: 1.1 + p.rng.range(-0.25, 0.25), variant: p.rng.int(0, 2), scale: p.rng.range(1.05, 1.4) })),
  },
  pumpkins: {
    radius: 9,
    reach: [16, 22],
    arrange(p) {
      rows(12, 14, 2.4, (o, a) => p.put(p.rng.chance(0.75) ? 'pumpkin' : 'crops', o + p.rng.range(-0.6, 0.6), a + p.rng.range(-0.6, 0.6), { turn: p.rng.range(0.3, 1.4), variant: p.rng.int(0, 1), scale: p.rng.range(1, 2) }));
      p.put('scarecrow', 0, 1, { turn: 0.7, scale: 1.4 });
    },
  },
  orchard: { radius: 13, reach: [24, 40], arrange: (p) => rows(18, 18, 6, (o, a) => p.put('appleTree', o, a, { turn: p.rng.range(0, 6), scale: p.rng.range(0.85, 1.1) })) },
  windmill: {
    radius: 7,
    reach: [19, 34],
    arrange(p) {
      p.put('windmill', 0, 0, { level: [5, 5], turn: 0.9, scale: 1.25 });
      p.moving('sails', 0, 0, { level: [5, 5], turn: 0.9, scale: 1.25 });
      p.put('mushrooms', -4.5, 2, { variant: 1, scale: 1.4 });
    },
  },
  outhouse: { radius: 2, reach: [11, 18], arrange: (p) => p.put('outhouse', 0, 0, { turn: 0.7, scale: 1.2 }) },

  // ------------------------------------------------------------ desert
  frontier: {
    radius: 14,
    reach: [18, 24],
    arrange(p) {
      p.put('saloon', 0, -4, { level: [7, 8], turn: 0.3, variant: p.rng.int(0, 1) });
      p.put('shack', 1.5, 6, { level: [4, 5], turn: 0.15 });
      p.put('waterTower', 6, 12, { scale: 0.8, level: [2, 2] });
      p.put('wagonWheel', -3, 8.4, { turn: 0.3 });
      p.put('outhouse', 5.5, 1.5, { turn: 0.4 });
      for (let i = 0; i < 3; i++) p.put('peg', -5.6, -7 + i * 2.6, { turn: 0.6, variant: p.rng.int(0, 8) });
    },
  },
  oilfield: {
    radius: 10,
    reach: [18, 30],
    arrange(p) {
      for (const z of [-6, 5]) {
        p.put('pumpBase', z * 0.3, z, { level: [4, 2], turn: 0.35, scale: 1.4 });
        p.moving('pump', z * 0.3, z, { level: [4, 2], turn: 0.35, scale: 1.4 });
      }
      p.put('shack', 5, 0, { level: [4, 5], turn: 0.4, scale: 0.8 });
    },
  },
  crashSite: {
    radius: 8,
    reach: [15, 22],
    arrange(p) {
      p.put('saucer', 0, 0, { turn: 0.5, scale: 1.3 });
      for (const [i, z] of [-5.4, -4, 5].entries()) p.put('alien', -4 - i * 0.6, z, { variant: i, turn: 0.7, scale: 1.35 });
    },
  },
  cactusParty: {
    radius: 5,
    reach: [12, 17],
    arrange(p) {
      for (let i = 0; i < 4; i++) p.put('cactusDude', Math.sin(i * 1.5) * 2.4, i * 2.4 - 3.6, { variant: i, turn: 0.85 + p.rng.range(-0.25, 0.25), scale: p.rng.range(0.7, 1.05) });
    },
  },
  windPump: { radius: 3, reach: [16, 32], arrange: (p) => p.put('windPump', 0, 0, { turn: 1.1, scale: p.rng.range(1, 1.3) }) },
  bones: { radius: 3, reach: [11, 18], arrange: (p) => p.put('bones', 0, 0, { turn: 0.9, scale: p.rng.range(1.2, 2.2) }) },
  tumbleweeds: { radius: 1, reach: [18, 24], arrange: (p) => [-6, 2, 9].forEach((z) => p.moving('tumbleweed', 0, z, { scale: p.rng.range(1, 1.8) })) },

  // ------------------------------------------------------------ snow
  cabins: {
    radius: 11,
    reach: [17, 26],
    arrange(p) {
      p.put('cabin', 0, -4, { level: [5, 6], turn: 0.3, variant: p.rng.int(0, 1) });
      if (p.rng.chance(0.5)) p.put('cabin', 2.5, 6.5, { level: [5, 6], turn: 0.1, variant: p.rng.int(0, 1), scale: 0.85 });
      p.put('festiveFir', -4.6, 2.6, { scale: 0.75 });
      p.put('logPile', -4.6, -8.4, { turn: 0.2 });
      p.put('snowman', -5.4, -0.6, { turn: 0.6, variant: p.rng.int(0, 3) });
      p.put('sled', -5.6, 6, { turn: 1.2 });
    },
  },
  penguins: {
    radius: 9,
    reach: [16, 22],
    arrange(p) {
      p.put('igloo', 3, 2, { turn: 0.5, scale: 1.25, level: [3, 3] });
      for (let i = 0; i < 12; i++) p.put('penguin', p.rng.range(-6, -1), i * 1.15 - 7, { variant: p.rng.int(0, 5), turn: 0.6 + p.rng.range(-0.6, 0.6), scale: p.rng.range(0.9, 1.5) });
    },
  },
  rink: {
    radius: 6.5,
    reach: [15, 24],
    arrange(p) {
      p.put('icePond', 0, 0, { level: [5, 5], lift: 0.35 });
      for (let i = 0; i < 4; i++) p.put('penguin', Math.sin(i * 1.9) * 2.4, Math.cos(i * 1.9) * 2.4, { level: undefined, lift: 0.5, variant: i, turn: i * 1.7 });
      p.put('snowman', -5.6, -2, { variant: 3, turn: 0.7 });
    },
  },
  slalom: { radius: 9, reach: [15, 24], arrange: (p) => { for (let i = 0; i < 5; i++) p.put('skiGate', (i % 2) * 5 - 2.5, i * 4 - 8, { variant: i, turn: HALF, scale: 1.2 }); } },
  snowmen: { radius: 4, reach: [11.5, 15], arrange: (p) => { for (let i = 0; i < 4; i++) p.put('snowman', (i % 2) * 1.6, i * 1.9 - 3, { variant: i, turn: 0.7, scale: p.rng.range(0.7, 1.15) }); } },

  // ------------------------------------------------------------ the giant's lawn
  blocks: { radius: 4.5, reach: [15, 24], arrange: (p) => p.put('blocks', 0, 0, { variant: p.rng.int(0, 2), turn: p.rng.range(0.2, 1), scale: p.rng.range(1.2, 1.7) }) },
  crayons: {
    radius: 7,
    reach: [14, 19],
    arrange(p) {
      const first = p.rng.int(0, 5);
      for (let i = 0; i < 7; i++) p.put('crayon', p.rng.range(-0.3, 0.3), i * 1.7 - 5, { variant: first + i, scale: p.rng.range(0.8, 1.15), lean: [p.rng.range(-0.08, 0.08), p.rng.range(-0.08, 0.08)] });
    },
  },
  duck: { radius: 5, reach: [14, 24], arrange: (p) => p.put('rubberDuck', 0, 0, { variant: p.rng.int(0, 1), turn: p.rng.range(0.5, 1.1), scale: p.rng.range(1.2, 2) }) },
  rings: { radius: 4, reach: [14, 26], arrange: (p) => p.put('ringStack', 0, 0, { scale: p.rng.range(1, 1.5) }) },
  top: { radius: 4, reach: [13, 20], arrange: (p) => p.put('spinningTop', 0, 0, { scale: p.rng.range(1, 1.5) }) },
  dinos: {
    radius: 8,
    reach: [16, 26],
    arrange(p) {
      const kind = p.rng.int(0, 2);
      p.put('dino', 0, 0, { variant: kind, turn: 0.8, scale: 1.5 });
      p.put('dino', -2, 6.4, { variant: kind, turn: 0.7, scale: 0.55 });
      p.put('dino', -2.4, -6, { variant: kind + 1, turn: 1.3, scale: 0.5 });
    },
  },
  castle: { radius: 8, reach: [19, 30], arrange: (p) => p.put('castle', 0, 0, { variant: p.rng.int(0, 1), level: [6, 8], turn: 0.4, scale: 1.2 }) },
  marbles: {
    radius: 5,
    reach: [12, 17],
    arrange(p) {
      for (let i = 0; i < 5; i++) p.put(i % 2 ? 'jack' : 'marble', p.rng.range(-2, 2), i * 2 - 4, { variant: p.rng.int(0, 11), turn: p.rng.range(0, 6), scale: p.rng.range(0.7, 1.3) });
    },
  },
} satisfies Record<string, Scene>;
export type SceneId = keyof typeof SCENES;

/** One kind of thing strewn along the hill. */
export interface Scatter {
  prop: PropId;
  /** How many per 44 m, on average. */
  count: number;
  /** Nearest and furthest from the middle of the road. */
  reach: readonly [number, number];
  /** Above 1 crowds them towards the road. */
  lean?: number;
  scale?: readonly [number, number];
  /** Room each one keeps from the scenes and from other scatter with a radius; 0 is allowed anywhere. */
  radius?: number;
  /** Grow in clumps of this many. */
  clump?: number;
  /** Turned to look at the road and up the hill, instead of any way round. */
  faces?: boolean;
}

export interface Recipe {
  scatter: readonly Scatter[];
  scenes: readonly (readonly [SceneId, number])[];
  /** Chance of a scene on each side of each 44 m. */
  busy: number;
  /** Which side of the road the telegraph poles stand, if any. */
  wires?: -1 | 1;
  /** Street lamps along one side. */
  lamps?: boolean;
  /** Eight slogans for the hoardings: headline, small print, background, ink. */
  slogans: readonly (readonly [string, string, string, string])[];
}

const meadow = (tufts: number, flowers: number): Scatter[] => [
  { prop: 'tuft', count: tufts, reach: [7.6, 34], lean: 1.7, scale: [0.8, 1.9] },
  { prop: 'flowers', count: flowers, reach: [8.4, 36], lean: 1.4, scale: [0.8, 1.5], clump: 4 },
];

export const RECIPES: Record<TrackThemeId, Recipe> = {
  toy: {
    busy: 0.72,
    scatter: [
      { prop: 'toyTree', count: 9, reach: [11, 90], lean: 1.5, scale: [0.9, 1.8], radius: 2.6 },
      { prop: 'oak', count: 3, reach: [30, 110], scale: [1, 1.7], radius: 3 },
      { prop: 'jack', count: 1.2, reach: [9, 24], scale: [0.6, 1.1], radius: 1.4 },
      { prop: 'marble', count: 1.2, reach: [9, 30], scale: [0.5, 1.2], radius: 1.4 },
      ...meadow(34, 12),
    ],
    scenes: [['blocks', 3], ['crayons', 3], ['duck', 2.5], ['rings', 2], ['top', 1.5], ['dinos', 2], ['castle', 1.6], ['marbles', 1.5], ['billboard', 1.4], ['fans', 0.8]],
    slogans: [
      ['AGES 3 AND UP', 'mostly up', '#ffd23f', '#c0272d'],
      ['BATTERIES NOT INCLUDED', 'neither are brakes', '#2f8fd8', '#ffffff'],
      ['PUT YOUR TOYS AWAY', 'love, Mum', '#ff8fbf', '#4a1f5c'],
      ['SOME ASSEMBLY REQUIRED', 'you skipped some', '#57b85a', '#ffffff'],
      ['DO NOT SWALLOW', 'small vehicles', '#e8493f', '#fff3d6'],
      ['BATH TIME 7 PM', 'ask for Quackers', '#26b3a6', '#ffffff'],
      ['NO RETURNS', 'we saw what you did', '#9a6bea', '#ffe28a'],
      ['LOOSE BRICKS AHEAD', 'wear shoes', '#ff8c2b', '#2a2c33'],
    ],
  },
  paved: {
    busy: 0.78,
    wires: 1,
    lamps: true,
    scatter: [
      { prop: 'oak', count: 6, reach: [12, 100], lean: 1.3, scale: [0.8, 1.35], radius: 3 },
      { prop: 'poplar', count: 2.4, reach: [14, 80], scale: [0.9, 1.4], radius: 1.6, clump: 3 },
      { prop: 'birch', count: 1.6, reach: [12, 60], scale: [0.8, 1.2], radius: 1.6 },
      { prop: 'bush', count: 5, reach: [9.4, 50], lean: 1.4, scale: [0.7, 1.5], radius: 1.1 },
      { prop: 'rock', count: 1.4, reach: [10, 60], scale: [0.5, 1.3], radius: 1.2 },
      ...meadow(30, 9),
    ],
    scenes: [['homes', 5], ['gasStation', 1], ['donuts', 1.2], ['waterTower', 0.8], ['billboard', 2.2], ['fans', 1]],
    slogans: [
      ["DAVE'S USED WHEELS", 'some of them round', '#ffd23f', '#1d2b4f'],
      ['BRAKES', 'sold separately', '#e8493f', '#ffffff'],
      ['GRAVITY: IT WORKS', 'a public information notice', '#2f6fbf', '#ffffff'],
      ['CRASHED? CALL LARRY', 'he also crashed', '#fff3d6', '#c0272d'],
      ['YOUR AD HERE', 'please. anyone.', '#f7f4ea', '#55585f'],
      ['EXIT 1', 'there is no exit 1', '#2f8a57', '#ffffff'],
      ['DONUTS NEXT 400 M', 'holes extra', '#ff7fae', '#5b2417'],
      ['HAVE YOU SEEN MY CAR?', 'it went that way', '#26b3a6', '#ffffff'],
    ],
  },
  dirt: {
    busy: 0.85,
    scatter: [
      { prop: 'oak', count: 4, reach: [13, 100], scale: [0.85, 1.4], radius: 3 },
      { prop: 'autumn', count: 2.4, reach: [13, 90], scale: [0.8, 1.3], radius: 2.8 },
      { prop: 'poplar', count: 1.6, reach: [16, 90], scale: [1, 1.5], radius: 1.6, clump: 4 },
      { prop: 'hayRoll', count: 2.4, reach: [12, 70], scale: [0.95, 1.3], radius: 1.6 },
      { prop: 'bush', count: 3, reach: [9.4, 50], scale: [0.7, 1.4], radius: 1.1 },
      { prop: 'mushrooms', count: 1.6, reach: [8.8, 20], scale: [0.8, 1.5] },
      { prop: 'tallGrass', count: 34, reach: [7.5, 34], lean: 1.8, scale: [0.6, 1.2], clump: 3 },
      { prop: 'rock', count: 1, reach: [10, 60], scale: [0.5, 1.1], radius: 1.2 },
      ...meadow(16, 12),
    ],
    scenes: [['farmyard', 2.4], ['pasture', 3.2], ['corn', 2], ['sunflowers', 2.2], ['pumpkins', 1.4], ['orchard', 1.4], ['windmill', 1.8], ['outhouse', 0.7], ['billboard', 1.4], ['fans', 0.6]],
    slogans: [
      ['FREE RANGE VEHICLES', 'next 5 km', '#fff3d6', '#5b3417'],
      ['EGGS', 'and one regret', '#ffd98a', '#a5281f'],
      ['CORN', 'a-maize-ing prices', '#ffd23f', '#2f6b2f'],
      ['COWS HAVE RIGHT OF WAY', 'they know it', '#f7f4ea', '#2a2622'],
      ['TRACTOR PULL SUNDAY', 'bring your own tractor', '#a5281f', '#ffe28a'],
      ['SLOW CHICKENS', 'fast ones too', '#ffb52e', '#2a2c33'],
      ['MANURE $2', 'smell it free', '#7a5233', '#fff3d6'],
      ['MISSING: ONE BATHTUB', 'last seen doing 90', '#dfe8ee', '#1d2b4f'],
    ],
  },
  desert: {
    busy: 0.7,
    wires: -1,
    scatter: [
      { prop: 'cactus', count: 6, reach: [11, 80], lean: 1.4, scale: [0.7, 1.5], radius: 1.5 },
      { prop: 'barrelCactus', count: 4, reach: [9, 40], scale: [0.7, 1.4], radius: 0.9 },
      { prop: 'redRock', count: 6, reach: [10, 90], lean: 1.3, scale: [0.6, 3.2], radius: 2.2 },
      { prop: 'deadTree', count: 1.4, reach: [12, 60], scale: [0.9, 1.5], radius: 1.4 },
      { prop: 'dryBush', count: 7, reach: [8.6, 60], lean: 1.4, scale: [0.8, 1.6] },
      { prop: 'dryTuft', count: 26, reach: [7.6, 36], lean: 1.6, scale: [0.8, 1.7], clump: 2 },
      { prop: 'pebbles', count: 12, reach: [7.4, 24], lean: 1.6, scale: [0.8, 2] },
    ],
    scenes: [['frontier', 2], ['oilfield', 1.8], ['crashSite', 1.1], ['cactusParty', 1.8], ['windPump', 1.4], ['bones', 1.4], ['tumbleweeds', 1.6], ['billboard', 1.8]],
    slogans: [
      ['LAST WATER 400 KM', 'we drank it', '#e9b44c', '#7a2f1c'],
      ['ALIEN PARKING ONLY', 'others will be probed', '#1f3b33', '#8cf5c8'],
      ['HOT TODAY', 'same tomorrow', '#e8493f', '#ffe28a'],
      ['THE THING?', '2 km. bring $1', '#ffd23f', '#1f1d22'],
      ['NO BRAKES? NO PROBLEM', 'problem ahead', '#2f7f8f', '#fff3d6'],
      ['VULTURE LOUNGE', 'hurry, or do not', '#4a2f45', '#ffc9a8'],
      ['CACTUS HUGS', 'free', '#57a05a', '#ffffff'],
      ['WANTED: STEERING', 'dead or alive', '#e6cf9f', '#4c2a17'],
    ],
  },
  snow: {
    busy: 0.74,
    scatter: [
      { prop: 'snowFir', count: 13, reach: [11.5, 100], lean: 1.4, scale: [0.75, 1.6], radius: 2.2, clump: 3 },
      { prop: 'snowRock', count: 3, reach: [10, 70], scale: [0.6, 2.4], radius: 1.8 },
      { prop: 'snowMound', count: 5, reach: [8.8, 50], lean: 1.4, scale: [0.6, 1.5] },
      { prop: 'iceCrystal', count: 2, reach: [10, 45], scale: [0.7, 1.7], radius: 1.4 },
      { prop: 'deadTree', count: 0.8, reach: [13, 60], scale: [0.9, 1.3], radius: 1.4 },
      { prop: 'frostTuft', count: 16, reach: [7.8, 30], lean: 1.5, scale: [0.7, 1.4], clump: 2 },
    ],
    scenes: [['cabins', 2.6], ['penguins', 2.2], ['rink', 1.5], ['slalom', 1.2], ['snowmen', 1.8], ['billboard', 1.8], ['fans', 0.6]],
    slogans: [
      ['SKI SCHOOL', 'you missed it', '#2f6fbf', '#ffffff'],
      ['WARM SOUP', 'was', '#e8493f', '#fff3d6'],
      ['BEWARE OF THE YETI', 'he is shy', '#dff2ff', '#1d2b4f'],
      ['ICE', 'it is all ice', '#8fd4f2', '#12355b'],
      ['PENGUIN CROSSING', 'wrong pole, do not ask', '#ffd23f', '#1f2430'],
      ['WINTER TYRES?', 'you have a donut', '#26394f', '#ffd98a'],
      ['YELLOW SNOW', 'just do not', '#fff6b0', '#7a5a12'],
      ['AVALANCHE CLUB', 'meets once', '#7f5fd0', '#ffffff'],
    ],
  },
};
