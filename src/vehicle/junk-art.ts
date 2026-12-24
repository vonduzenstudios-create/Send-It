/**
 * What every piece of junk looks like, drawn in code with the modelling kit in
 * src/core/sculpt.ts. Drawn in centimetres at true proportions, +Y up and +Z
 * to the front, then fitted to the part's box from the catalogue, so a drawing
 * can never drift from the shape its physics has.
 *
 * To replace a drawing with a model of your own, name it in the part's
 * catalogue entry (`model`); the drawing is then only the stand-in while it
 * loads. Nothing here affects how anything behaves.
 */
import * as THREE from 'three';
import type { PartId } from '../core/contracts';
import { Shape, around, ball, block, hoop, letters, pair, rod, sculpt, sculptOnce, slab, tube, turned } from '../core/sculpt';
import type { Vec3 } from '../core/sculpt';

/** A drawing: either just its pieces, or pieces plus bits that may poke out of the part's box. */
type Drawing = Shape[] | { body: Shape[]; loose: Shape[] };

const PI = Math.PI;
const INK = 0x24232b;
const CREAM = 0xf6efdf;
const WHITE = 0xfaf8f2;
const CHROME = 0xd7dde4;
const STEEL = 0xa3abb6;
const IRON = 0x4b515d;
const WOOD = 0xc8904f;
const WOOD_DARK = 0x8a5630;
const RED = 0xe5402f;
const ORANGE = 0xff7f1f;
const YELLOW = 0xffc928;
const GREEN = 0x3fae5a;
const PINK = 0xff7fb0;
const TAPE = 0xb4bac2;

const mix = (from: number, to: number, t: number): number => new THREE.Color(from).lerp(new THREE.Color(to), t).getHex();

/** A shiny black bead with a glint, for an eye looking along +Z. */
const eye = (r: number, x: number, y: number, z: number): Shape[] => [
  ball(r, INK, 1).shine(0.15).at(x, y, z),
  ball(r * 0.36, WHITE, 0).glow(0.4).at(x + r * 0.35, y + r * 0.45, z + r * 0.78),
];

/** A cartoon eye: white, with a pupil that may look somewhere odd. */
const googly = (r: number, x: number, y: number, z: number, lookX = 0, lookY = 0): Shape[] => [
  ball(r, WHITE, 1).shine(0.25).at(x, y, z),
  ball(r * 0.5, INK, 1).shine(0.15).at(x + lookX * r * 0.5, y + lookY * r * 0.5, z + r * 0.72),
];

/** A wavering ribbon of bad smell. */
const stink = (x: number, z: number, height: number, lean: number): Shape =>
  tube([[x, 0, z], [x + 1.3, height * 0.3, z], [x - 1.1, height * 0.62, z + lean], [x + 0.6, height, z + lean]], (t) => 0.62 * Math.sin(PI * (0.12 + 0.82 * t)), 0x9fd62e, 5, 10).glow(0.35);

const DRAWINGS: Record<PartId, () => Drawing> = {
  // ------------------------------------------------------------ heavy things
  anvil: () => {
    const side: [number, number][] = [
      // Seen from the side, horn to the right: feet, waist, face.
      [-13, 0], [13, 0], [13, 3.4], [7, 6.6], [5.6, 10], [9, 13], [13, 14.6], [13, 21], [-17, 21], [-17, 15.5], [-9, 13], [-5.6, 10], [-7, 6.6], [-13, 3.4],
    ];
    const metal = (shape: Shape): Shape => shape.shine(0.42, 0.55);
    return [
      metal(slab(side, 13, 0x565d6b, 1).turn(0, -PI / 2, 0)),
      metal(block(20, 3.6, 26, 0x4a505c, 0.8).at(0, 1.8, 0)),
      metal(block(14.5, 2, 30.4, 0x8d97a6, 0.5).at(0, 21, -2)),
      metal(turned([[0, -1], [6.2, 0], [5.6, 5], [3.6, 11], [0.6, 16], [0, 16.4]], 0x737c8b, 10).turn(PI / 2).size(0.95, 0.75, 1).at(0, 17.8, 12.4)),
      block(2.6, 0.5, 2.6, INK, 0).at(3, 21.9, -13),
      ...letters('1 TON', 4.4, 0.6, YELLOW).map((s) => s.turn(0, PI / 2, 0).at(6.7, 17.7, -2)),
      ...letters('1 TON', 4.4, 0.6, YELLOW).map((s) => s.turn(0, -PI / 2, 0).at(-6.7, 17.7, -2)),
    ];
  },
  'bowling-ball': () => [
    ball(11, 0x5b2aa8, 9)
      .stain((x, y, z) => {
        // Marbled: bands bent round by other bands, running into each other.
        const swirl = Math.sin(x * 0.42 + Math.sin(y * 0.4 + z * 0.22) * 2.2);
        return swirl > 0 ? mix(0x5b2aa8, 0xd65be6, swirl ** 2) : mix(0x5b2aa8, 0x35c4e6, (-swirl) ** 5);
      })
      .shine(0.12),
    ...([[-2.1, 2.2], [2.1, 2.2], [0, -2]] as const).map(([x, y]) =>
      rod(1.25, 1.25, 0.5, 0x120b22, 10).turn(PI / 2).at(x, y, 10.75).turn(-0.75),
    ),
  ],
  'cinder-block': () => {
    const hole = (at: number): [number, number][] => [[at - 6.4, -5.6], [at + 6.4, -5.6], [at + 6.4, 5.6], [at - 6.4, 5.6]];
    const leaf = (turn: number, lean: number, long: number): Shape =>
      rod(0, 1, long, 0x55b247, 4).size(1, 1, 0.35).at(0, long / 2, 0).turn(lean, turn, 0).at(3, 6, 10);
    return {
      body: [
        slab([[-19.4, -10], [19.4, -10], [20, -9.4], [20, 7.4], [17.6, 10], [-19.4, 10], [-20, 9.4], [-20, -9.4]], 20, 0xa9a79f, 0.5, [hole(-9), hole(9)])
          .pattern((x, y, z) => (Math.sin(x * 91.7 + y * 47.3 + z * 13.1) > 0.8 ? 0x93918a : null))
          .turn(-PI / 2, -PI / 2, 0)
          .shine(1),
      ],
      // Something has started to grow in it.
      loose: [leaf(0.4, 0.5, 9), leaf(2.4, 0.6, 7.5), leaf(4.4, 0.45, 8), tube([[3, 5, 10], [3.4, 12, 10.6], [2.6, 15, 11]], 0.4, 0x55b247, 5),
        ...around(6, () => ball(1.3, WHITE, 0).size(1, 0.4, 1).at(1.9, 0, 0)).map((s) => s.turn(0.5).at(2.6, 15.2, 11)), ball(1.1, YELLOW, 1).at(2.6, 15.5, 11.2)],
    };
  },
  'car-battery': () => [
    block(26, 14.6, 18, 0x2c3040, 0.8).at(0, 7.3, 0).shine(0.5),
    block(26.4, 3, 18.4, 0x3d6fd0, 0.7).at(0, 15.6, 0).shine(0.4),
    ...[-7, 0, 7].map((x) => rod(1.7, 1.7, 1, 0x274b94, 8).at(x, 17.3, 3.4)),
    ...pair((side) => [
      rod(1.6, 1.9, 2.6, STEEL, 10).shine(0.3, 0.9).at(side * 9, 18.2, -4),
      hoop(2.4, 0.8, side < 0 ? RED : INK, 12).at(side * 9, 17.4, -4),
      block(0.7, 6.4, 1, side < 0 ? RED : INK, 0.2).at(side * 9, 0, 0).at(0, 14, 9.2),
    ]),
    // The label: a warning worth ignoring.
    block(15, 9, 0.5, YELLOW, 0).at(0, 7.4, 9.1),
    slab([[-1, 4], [2.6, 4], [0.9, 0.8], [3, 0.8], [-1.8, -4.2], [-0.4, -0.8], [-2.6, -0.8]], 0.5, INK).at(-3.8, 7.4, 9.4),
    ...letters('ZAP', 3.6, 0.4, INK).map((s) => s.at(3, 7.4, 9.4)),
    // Fizzing over at one corner.
    ...([[11, 17, 6, 1.9], [12.2, 15.4, 7.6, 1.5], [9, 17.2, 7.8, 1.3], [12.4, 13.4, 8.2, 1.1]] as const).map(([x, y, z, r]) => ball(r, 0xb6f03c, 1).glow(0.5).shine(0.3).at(x, y, z)),
  ],
  dumbbell: () => [
    rod(1.5, 1.5, 24, CHROME, 10).turn(0, 0, PI / 2).shine(0.25, 0.9),
    ...[-5, -3, -1, 1, 3, 5].map((x) => hoop(1.5, 0.3, STEEL, 10).turn(0, 0, PI / 2).at(x, 0, 0).shine(0.4, 0.8)),
    ...pair((side) => [
      rod(7, 7, 5, IRON, 6).turn(PI / 6).turn(0, 0, PI / 2).shine(0.4, 0.3).at(side * 11.6, 0, 0).facet(),
      rod(6, 6, 3.4, 0x363b46, 6).turn(PI / 6).turn(0, 0, PI / 2).shine(0.4, 0.3).at(side * 16, 0, 0).facet(),
      rod(3.6, 3.6, 0.8, RED, 12).turn(0, 0, PI / 2).shine(0.4).at(side * 18.2, 0, 0),
      rod(1.7, 1.7, 2.6, CHROME, 8).turn(0, 0, PI / 2).shine(0.25, 0.9).at(side * 18.7, 0, 0),
    ]),
  ],

  // ------------------------------------------------------------ kitchen
  microwave: () => [
    block(48, 28, 34, 0xf1ede2, 1.6).at(0, 15.6, -1).shine(0.45),
    ...pair((side) => [block(4, 2, 4, INK, 0.3).at(side * 19, 1, 11), block(4, 2, 4, INK, 0.3).at(side * 19, 1, -13)]),
    // Door, with last week's dinner still on the inside of the glass.
    block(33, 24, 1.8, 0xd8d3c6, 0.5).at(-6, 15.6, 16.6).shine(0.4),
    block(27, 17.6, 0.6, 0x1d2530, 0).at(-6.6, 15.6, 17.5).shine(0.1),
    ball(4.4, 0xd96a28, 1).rough(0.8).size(1.5, 1, 0.12).at(-9, 14.4, 17.8).glow(0.25),
    ...([[-15, 20, 1.3], [-2, 19.5, 1.7], [0.6, 11, 1.1], [-16.4, 11, 1.6], [-4, 9.4, 1]] as const).map(([x, y, r]) => ball(r, 0xe88a35, 1).size(1, 1, 0.25).at(x, y, 17.8).glow(0.25)),
    tube([[8.6, 7.4, 17.6], [9.4, 9, 19], [9.4, 22, 19], [8.6, 23.8, 17.6]], 0.8, CHROME, 6).shine(0.25, 0.9),
    // Controls: the clock has never been set.
    block(9.4, 24, 1.4, 0x39404d, 0.4).at(17.4, 15.6, 16.5).shine(0.35),
    block(8, 4.4, 0.4, 0x0e1a16, 0).at(17.4, 23.8, 17.4),
    ...letters('12:00', 2, 0.3, 0x4dffa6).map((s) => s.size(0.86, 1, 1).at(17.4, 23.8, 17.7).glow(1.1)),
    ...[0, 1, 2].flatMap((row) => [-1, 0, 1].map((col) => block(1.9, 1.5, 0.6, 0xaeb6c2, 0.2).at(17.4 + col * 2.6, 19 - row * 2.6, 17.4))),
    rod(2.7, 2.9, 1.4, CHROME, 12).turn(PI / 2).at(17.4, 8, 17.5).shine(0.3, 0.8),
    block(0.6, 2.4, 0.4, RED, 0).at(17.4, 8.6, 18.3),
    ...[0, 1, 2, 3, 4].map((i) => block(0.3, 1, 11, 0x8d8a80, 0).at(24, 19 - i * 2.1, -4)),
  ],
  toaster: () => {
    const toast = (z: number, y: number, lean: number, crust: number, crumb: number, face: boolean): Shape[] => {
      const outline: [number, number][] = [[-4.4, -5], [4.4, -5], [4.4, 1.4], [5.3, 2.6], [5, 4.6], [3.2, 5.4], [-3.2, 5.4], [-5, 4.6], [-5.3, 2.6], [-4.4, 1.4]];
      const parts = [slab(outline, 1.7, crust, 0.2), slab(outline, 1.9, crumb).size(0.82, 0.82, 1)];
      if (face) parts.push(...pair((side) => ball(0.62, INK, 1).at(side * 1.7, 2, 1)), tube([[-1.8, -0.4, 1], [0, -1.6, 1.05], [1.8, -0.4, 1]], 0.32, INK, 5));
      return parts.map((s) => s.turn(0, 0, lean).at(0, y, z));
    };
    return [
      slab([[-12, 0], [12, 0], [12.4, 9], [10.4, 12.6], [7, 13.6], [-7, 13.6], [-10.4, 12.6], [-12.4, 9]], 14.6, CHROME, 1.2).at(0, 1, 0).shine(0.16, 0.9),
      block(24.6, 2, 14.8, INK, 0.5).at(0, 1, 0),
      ...pair((side) => block(17, 0.6, 2.8, 0x15161c, 0).at(0, 14.5, side * 3.4)),
      ...toast(3.4, 16.6, 0.1, 0xa9652b, 0xf1c27a, true),
      ...toast(-3.4, 14.6, -0.06, 0x3a241a, 0x59382a, false), // this one is charcoal
      block(1.6, 1.8, 4.4, RED, 0.4).at(13, 10, 0).shine(0.35),
      block(0.4, 9, 1, INK, 0).at(12.3, 7, 0),
      rod(1.5, 1.7, 1, INK, 10).turn(PI / 2).at(8.4, 4.4, 7.7),
      block(9, 0.9, 0.3, RED, 0).at(-3, 5, 7.3), block(9, 0.9, 0.3, ORANGE, 0).at(-3, 6.4, 7.3), block(9, 0.9, 0.3, YELLOW, 0).at(-3, 7.8, 7.3),
    ];
  },
  watermelon: () => {
    const R = 14;
    // A slice has gone. The rind is a globe left open where it was; two flat faces close it.
    const open = 1.15;
    const stripes = (x: number, y: number, z: number): number => {
      const angle = Math.atan2(z, x) + Math.sin(y * 0.7) * 0.1;
      return Math.sin(angle * 9) > 0.15 ? 0x1f7a37 : 0x74c44a;
    };
    const rind = new THREE.SphereGeometry(R, 36, 14, open / 2, PI * 2 - open);
    const half = (scale: number): [number, number][] => Array.from({ length: 13 }, (_, i) => [Math.sin((i / 12) * PI) * R * scale, -Math.cos((i / 12) * PI) * R * scale]);
    const face = (side: -1 | 1): Shape[] => [
      slab(half(1), 0.3, 0x2c8a3e),
      slab(half(0.95), 0.44, 0xe9f5c4),
      slab(half(0.88), 0.6, 0xff4a55).shine(0.35),
      ...([[4, 6], [8, 3], [9.4, -2.4], [6, -6.4], [3.4, -2], [4.6, 1.8], [2.4, -9]] as const).map(([x, y]) => ball(0.62, INK, 0).size(0.8, 1.4, 1).at(x, y, 0)),
    ].map((s) => s.turn(0, PI - (side * open) / 2, 0));
    // SphereGeometry starts at -X and runs round towards +Z.
    const melon = [new Shape(rind, 0x74c44a).pattern(stripes).shine(0.35), ...pair(face)];
    return [...melon.map((s) => s.turn(0, PI * 0.72 - PI * 0.55, 0)), tube([[0, 13.6, 0], [0.6, 14.8, 0.2], [1.8, 15.4, 0]], 0.6, 0x7a5a2c, 5)];
  },
  'pizza-box': () => {
    const print = (r: number, y: number, color: number): Shape => rod(r, r, 0.3, color, 18).at(0, y, 0);
    const lid = [
      block(40, 0.9, 40, 0xf2e4c6, 0).at(0, 0, 0),
      block(40, 3, 0.8, 0xe6d3ab, 0).at(0, -1.6, 19.6),
      ...pair((side) => block(0.8, 3, 39, 0xe6d3ab, 0).at(side * 19.6, -1.6, 0)),
      print(13.4, 0.4, 0xd97b29), print(12, 0.5, 0xffd24a), print(12, 0.45, RED).size(1.04, 1, 1.04),
      ...([[-5, 5], [4, 6.4], [6.6, -2], [-1, -1], [-7, -3.6], [1.4, -8]] as const).map(([x, z]) => rod(2.1, 2.1, 0.3, 0xc7321f, 10).at(x, 0.65, z)),
      ...([[-2, 8.4], [2.4, 2], [-4, -7.4], [8, 3]] as const).map(([x, z]) => block(1.8, 0.3, 0.8, GREEN, 0).turn(0, x, 0).at(x, 0.65, z)),
      ...letters('PIZZA', 5, 0.3, RED).map((s) => s.turn(-PI / 2).at(0, 0.5, 16.4)),
      // Grease, and where a mug stood.
      ball(3.6, 0xc49a55, 1).size(1.3, 0.05, 1).at(-14, 0.5, -14), hoop(3, 0.22, 0x8a5a34, 14).at(14, 0.5, -13.4),
    ].map((s) => s.at(0, 0, 20).turn(-0.05).at(0, 3.6, -20));
    return [
      block(40, 0.8, 40, 0xcfae78, 0).at(0, 0.4, 0),
      ...pair((side) => block(0.8, 3, 40, 0xcfae78, 0).at(side * 19.4, 1.9, 0)),
      block(40, 3, 0.8, 0xcfae78, 0).at(0, 1.9, -19.6),
      block(40, 2.4, 0.8, 0xcfae78, 0).at(0, 1.6, 19.4),
      ...lid,
      // The one slice nobody would eat is hanging out.
      slab([[-5, 0], [5, 0], [0, -11]], 0.9, 0xffc93c).size(1.3).turn(-PI / 2).at(8, 3.3, 9.6).shine(0.4),
      rod(1.4, 1.4, 1.1, 0xc7321f, 10).at(8, 3.4, 20.4),
    ];
  },
  'tin-can': () => [
    turned([[0, 0], [3.7, 0], [4, 0.3], [4, 0.8], [3.75, 1], [3.75, 9.2], [4, 9.5], [4, 10], [3.6, 10], [3.6, 8.4], [0, 8.4]], CHROME, 16).shine(0.22, 0.85),
    rod(3.86, 3.86, 7, RED, 16).at(0, 5.1, 0).pattern((_, y) => (y > 7.2 || y < 3 ? CREAM : null)),
    rod(3.55, 3.55, 0.3, 0xb5521f, 14).at(0, 8.6, 0).shine(0.3),
    ...([[-1.6, 1], [0.6, 1.8], [1.8, -0.4], [-0.4, -1.4], [-2, -1.2], [0.4, 0.2]] as const).map(([x, z], i) => ball(0.8, 0xd9752c, 1).size(1.3, 0.8, 0.9).turn(0, i, 0).at(x, 8.9, z).shine(0.3)),
    ...letters('BEANS', 1.5, 0.3, YELLOW).map((s) => s.size(0.72, 1.3, 1).at(0, 5.1, 3.9)),
    // The lid, bent back on its hinge, all teeth.
    ...[slab(Array.from({ length: 20 }, (_, i) => { const r = i % 2 ? 3.1 : 3.7; return [Math.cos((i / 20) * PI * 2) * r, 3.4 + Math.sin((i / 20) * PI * 2) * r] as [number, number]; }), 0.25, CHROME).shine(0.2, 0.9)].map((s) => s.turn(-0.62).at(0, 9.4, -3.6)),
  ],
  'fish-bones': () => [
    // Lies in the Y-Z plane, nose to +Z, spine along the middle.
    tube([[0, 0, -11], [0, 0.4, -4], [0, 0.4, 4], [0, 0, 9]], 0.62, WHITE, 6),
    ...[-8.4, -5.6, -2.8, 0, 2.8, 5.6].flatMap((z, i) => {
      const long = 2.4 + i * 0.72;
      return pair((side) => tube([[0, 0.2, z], [0.5, side * long * 0.6, z - 0.5], [0, side * long, z - 2]], (t) => 0.5 - 0.28 * t, i % 2 ? WHITE : CREAM, 5));
    }),
    // Skull: jaw hanging open.
    slab([[7.6, -4.6], [11, -4.8], [15.6, -2.2], [12, -0.9], [16, 0.2], [13.6, 3.6], [10, 5], [7.4, 4.4], [8.4, 0]], 3, WHITE, 0.6).turn(0, -PI / 2, 0),
    ...pair((side) => [
      // One X for each eye.
      ...[-0.8, 0.8].map((a) => block(0.4, 2.7, 0.65, RED, 0).turn(a).at(side * 1.6, 2.1, 10.8)),
      slab([[-10.4, 0], [-13, side * 3], [-16, side * 7], [-14.8, side * 3], [-13.2, 0]].map(([x, y]) => [x, y] as [number, number]), 0.9, CREAM).turn(0, -PI / 2, 0),
    ]),
    ...[12.6, 13.8].map((z) => rod(0, 0.4, 0.9, WHITE, 4).at(0, -1, z)),
  ],
  'banana-peel': () => {
    const strip = (length: number, curl: number): Shape[] => {
      const path: Vec3[] = [[0, 6.6, 0.8], [0, 5.8, 3], [0, 2, 5.4], [0, 0.6, length * 0.75], [0, curl, length]];
      const flat = (s: Shape): Shape => s;
      return [
        flat(tube(path, (t) => 1.75 * Math.sin(PI * (0.2 + 0.72 * t)), 0xffd02e, 6, 12)).pattern((x, y, z) => (Math.sin(x * 7 + y * 5 + z * 3) > 0.93 ? 0x8a5a24 : null)).shine(0.45),
        flat(tube(path.map(([x, y, z]) => [x, y + 0.75, z] as Vec3), (t) => 1.35 * Math.sin(PI * (0.18 + 0.72 * t)), 0xfff0b8, 6, 12)),
        ball(0.7, 0x5b3a1c, 0).at(0, curl, length),
      ];
    };
    return [
      ...strip(10.4, 1.8), ...strip(9, 0.6).map((s) => s.turn(0, 1.75, 0)), ...strip(10.8, 2.6).map((s) => s.turn(0, 3.3, 0)), ...strip(9.6, 0.8).map((s) => s.turn(0, 4.8, 0)),
      tube([[0, 6, 0], [0, 8, 0], [0.7, 10, 0.3]], (t) => 1.5 - 0.7 * t, 0xf2bd22, 6),
      rod(0.95, 0.85, 0.8, 0x4d3018, 6).turn(0, 0, -0.35).at(0.9, 10.3, 0.35),
    ];
  },

  // ------------------------------------------------------------ living room
  'crt-tv': () => {
    const bars = [0xf4f4ee, 0xf2dc3a, 0x35d3dc, 0x3fd85a, 0xd94adf, 0xe8433a, 0x3f5be8];
    return {
      body: [
        block(44, 34, 26, 0x9a5f33, 1.6).at(0, 20, 7).fade(0x7a4726).shine(0.5),
        block(32, 26, 18, 0x54331e, 3).at(0, 19, -12),
        ...pair((side) => [rod(1.2, 0.8, 4, INK, 6).at(side * 16, 1.6, 15), rod(1.2, 0.8, 4, INK, 6).at(side * 16, 1.6, -2)]),
        block(31, 27, 1.6, 0x2b2a31, 0.6).at(-5, 20.4, 20),
        // The picture bulges, and is stuck on the test card.
        ...bars.map((color, i) => block(3.7, 22, 1.2, color, 0).at(-16.1 + i * 3.7, 20.4, 21 - ((i - 3) / 3) ** 2 * 0.5).glow(0.75).shine(0.2)),
        block(25.9, 4.6, 1.4, 0x22232b, 0).at(-5, 11.6, 20.95).glow(0.2),
        block(9, 27, 1.4, 0xc8a878, 0.4).at(16, 20.4, 20),
        ...[29, 22.6].map((y) => rod(2.7, 3, 1.8, INK, 12).turn(PI / 2).at(16, y, 21.4).shine(0.35)),
        ...[29, 22.6].map((y, i) => block(0.6, 2.4, 0.5, WHITE, 0).turn(0, 0, i ? -0.8 : 0.5).at(16, y, 22.4)),
        ...[0, 1, 2, 3].map((i) => block(6.4, 0.8, 0.6, 0x5d4426, 0).at(16, 17 - i * 2.1, 20.8)),
        // Fixed with tape.
        block(9, 0.4, 5, TAPE, 0).turn(0, 0.5, 0).at(-14, 37.1, 6),
      ],
      loose: [
        rod(3, 4, 1.8, INK, 10).at(3, 37.8, 4),
        tube([[2.4, 38, 4], [-9, 47, 3]], 0.4, CHROME, 5).shine(0.25, 0.9),
        tube([[3.6, 38, 4], [9, 43, 4], [17, 45, 5]], 0.4, CHROME, 5).shine(0.25, 0.9),
        ball(2.1, 0xe4e8ee, 1).rough(0.35).facet().shine(0.25, 0.7).at(-9, 47, 3), // kitchen foil
      ],
    };
  },
  lampshade: () => {
    const pleats = 20;
    return [
      ...around(pleats, (i) => {
        const w = 5.9;
        return slab([[-w / 2, 0], [w / 2, 0], [w * 0.29, 21], [-w * 0.29, 21]], 0.8, i % 2 ? 0xf4dfae : 0xe5b765, 0).turn(-0.36).at(0, 0, 15.6).glow(0.12);
      }),
      hoop(15.8, 0.85, 0xb7542f, 20).at(0, 0, 0),
      hoop(8.2, 0.7, 0xb7542f, 20).at(0, 20.4, 0),
      // Fringe, with a few bobbles missing.
      ...around(18, (i) => (i % 7 === 3 ? rod(0.2, 0.2, 2, 0xb7542f, 4) : ball(1.05, i % 2 ? 0xe06a3a : 0xffc65a, 1).size(1, 1.35, 1)).at(0, -2.4, 15.8)),
      ...[0, PI / 2].map((a) => tube([[-7.8, 20, 0], [7.8, 20, 0]], 0.35, 0xc9a24a, 5).turn(0, a, 0).shine(0.3, 0.8)),
      turned([[0, 20], [1.6, 20], [1, 21.4], [1.7, 22.6], [0, 24]], 0xd8ae4c, 8).shine(0.25, 0.85),
    ];
  },
  'bean-bag': () => {
    const panels = 8;
    const skin = new THREE.SphereGeometry(30, panels * 4, 14);
    return [
      new Shape(skin, 0x8b4fe0)
        .pattern((x, _, z) => (Math.floor(((Math.atan2(z, x) + PI) / (PI * 2)) * panels) % 2 ? 0xb57cf7 : null))
        .bend((p) => {
          // Slumped: flat underneath, fat low down, pinched along the seams, and still dented from the last person.
          const around = Math.atan2(p.z, p.x);
          const out = Math.hypot(p.x, p.z) / 30;
          const pinch = 1 - 0.05 * Math.abs(Math.cos((around * panels) / 2)) ** 8 * out;
          p.x *= pinch;
          p.z *= pinch;
          if (p.y < 0) p.y *= 0.42;
          const dent = Math.max(0, 1 - Math.hypot(p.x, p.z - 6) / 20);
          p.y -= dent * dent * (3 - 2 * dent) * 11;
        })
        .shine(0.7),
      // Taped up, but it still leaks.
      ...[0.75, -0.75].map((a) => block(14, 1.4, 3.8, TAPE, 0).turn(0, a, 0).turn(0.95).at(9, 9, 26.6).shine(0.45)),
      ...([[15, -11.6, 27, 1.7], [19, -12, 24.6, 1.5], [12, -12, 29, 1.4], [17.6, -12, 28.6, 1.3], [21.6, -12.2, 21.4, 1.4]] as const).map(([x, y, z, r]) => ball(r, WHITE, 1).at(x, y, z)),
    ];
  },
  'teddy-bear': () => {
    const fur = (shape: Shape): Shape => shape.shine(0.95);
    const brown = 0xa8703d;
    const tan = 0xe2bd86;
    return [
      fur(ball(9.4, brown, 2).size(1, 1.05, 0.85).at(0, 9.6, -0.6)),
      fur(ball(6.6, tan, 2).size(1, 1.1, 0.5).at(0, 9.4, 4.8)),
      fur(ball(8.2, brown, 2).size(1.08, 0.95, 0.9).turn(0, 0, 0.14).at(0.8, 24, 0)),
      ...pair((side) => [
        fur(ball(3.4, brown, 1).size(1, 1, 0.6).at(side * 6.4 + 0.6, 30.4 + side * 0.9, -0.4)),
        fur(ball(2.1, tan, 1).size(1, 1, 0.5).at(side * 6.4 + 0.6, 30.4 + side * 0.9, 1.4)),
        // Legs stuck straight out, arms gone limp.
        fur(tube([[side * 5.4, 4, 0], [side * 8, 3.6, 6], [side * 9, 4, 10.6]], (t) => 3.4 + 0.6 * t, brown, 9)),
        fur(ball(3.1, tan, 1).size(1, 1.1, 0.35).at(side * 9.1, 4, 11)),
        fur(tube([[side * 7.6, 14.6, 0], [side * 11, 10.4, 2.4], [side * 11.4, 6.4, 5]], (t) => 2.7 + 0.5 * Math.sin(PI * t), brown, 8)),
      ]),
      fur(ball(3.9, tan, 2).size(1.1, 0.8, 0.8).at(1, 22, 6.2)),
      ball(1.3, INK, 1).size(1.2, 0.8, 0.8).at(1, 23.6, 9.2).shine(0.2),
      tube([[1, 22.4, 9.3], [1, 21, 9.4], [-0.6, 20.4, 9]], 0.26, INK, 4),
      // One bead eye, one shirt button hanging by a thread.
      ...eye(1.2, -2.4, 25.8, 6.8),
      rod(1.7, 1.7, 0.6, 0x49a7e0, 10).turn(PI / 2 - 0.1).at(4.2, 25, 7.9).shine(0.3),
      tube([[3.8, 26.6, 6.7], [4, 25.8, 8.2], [4.2, 25, 8.3]], 0.16, INK, 4),
      // Patched and leaking stuffing.
      block(4.6, 4.6, 0.7, 0x4f86c9, 0).turn(-0.15, 0, 0.25).at(-2.8, 7.8, 8),
      ...[-1, 0, 1].flatMap((i) => [block(0.4, 1.3, 0.9, YELLOW, 0).at(-2.8 + i * 1.5, 10.2 + i * 0.4, 7.9), block(0.4, 1.3, 0.9, YELLOW, 0).at(-2.6 + i * 1.5, 5.4 + i * 0.4, 7.9)]),
      ball(1.7, WHITE, 1).rough(0.3).at(4.6, 13.2, 6), ball(1.2, WHITE, 1).rough(0.3).at(5.6, 11.8, 6.6),
      // Soggy: a drip off the ear and a damp bottom.
      fur(ball(9.6, 0x6f4a2c, 1).size(1, 0.3, 0.9).at(0, 2.6, -0.4)),
    ];
  },
  'garden-gnome': () => [
    turned([[0, 0], [8, 0], [8.6, 1.2], [8, 2.4], [0, 2.6]], 0x62a845, 12),
    ...pair((side) => ball(3, 0x5b3a22, 1).size(0.9, 0.75, 1.4).at(side * 3.2, 3.6, 3.4)),
    turned([[0, 3], [6.2, 3.4], [7.2, 7], [6.4, 13], [4.4, 18], [0, 19]], 0x2f7fd0, 12).shine(0.5),
    hoop(6.9, 0.8, 0x53331d, 14).at(0, 8.4, 0),
    block(2.6, 2.4, 0.9, YELLOW, 0.2).at(0, 8.4, 7.3).shine(0.25, 0.8),
    ball(4.5, 0xf3bb92, 2).at(0, 20.4, 0.3).shine(0.6),
    // Beard down to the belt.
    ball(4.8, WHITE, 1).size(0.95, 1.55, 0.62).at(0, 15.6, 4).rough(0.25),
    ...pair((side) => tube([[0, 18.8, 5.2], [side * 2.4, 18.6, 5], [side * 4, 19.6, 3.8]], (t) => 1.15 - 0.7 * t, WHITE, 6)),
    ball(1.6, 0xf08a72, 1).at(0, 20.3, 5).shine(0.4),
    // Sunglasses. He has seen what comes down this hill.
    ...pair((side) => block(3.1, 1.9, 0.9, INK, 0.4).turn(0, side * 0.25, 0).at(side * 1.9, 22, 4.2).shine(0.08)),
    block(1, 0.6, 0.7, INK, 0).at(0, 22.3, 4.7),
    turned([[5, 23], [5.4, 23.6], [4.6, 26], [2.7, 32], [1.1, 37], [0, 39]], RED, 12).bend((p) => { const k = Math.max(0, p.y - 25) / 14; p.x += k * k * 3.4; }).shine(0.55),
    hoop(4.9, 0.75, 0xb82c20, 14).at(0, 23.4, 0),
    // Arms folded, one thumb up.
    tube([[-6, 15, 0], [-8, 11.4, 2.6], [-4, 11, 6.4]], 1.9, 0x2a6fb8, 7),
    tube([[6, 15, 0], [8.6, 12, 2], [7, 14, 6]], 1.9, 0x2a6fb8, 7),
    ball(1.9, 0xf3bb92, 1).at(-3.4, 11, 6.8), ball(2, 0xf3bb92, 1).at(6.8, 14.8, 6.9), rod(0.7, 0.8, 2.6, 0xf3bb92, 6).at(6.8, 17, 6.9),
  ],

  // ------------------------------------------------------------ bathroom
  toilet: () => {
    const oval = (s: Shape): Shape => s.size(1, 1, 1.28).at(0, 0, 8);
    return [
      block(17, 5, 32, WHITE, 1.4).at(0, 2.4, 2).shine(0.18),
      block(12.6, 18, 22, WHITE, 2.6).at(0, 13, 0).shine(0.18),
      oval(turned([[6, 12], [9, 16], [14, 24], [16.4, 31], [16.4, 33.4], [12.4, 33.4], [12, 30], [7, 24], [0, 23]], WHITE, 18)).shine(0.14),
      oval(rod(11.6, 10.6, 0.6, 0x4cc3ea, 16).at(0, 29.4, 0)).shine(0.06),
      oval(hoop(13.9, 2, 0xf2a6bd, 20).size(1, 0.62, 1).at(0, 34.4, 0)).shine(0.25),
      // Lid up, cistern behind, with a chain nobody has pulled.
      slab(Array.from({ length: 18 }, (_, i) => [Math.cos((i / 18) * PI * 2) * 15.4, Math.sin((i / 18) * PI * 2) * 17.6] as [number, number]), 2, 0xf2a6bd, 0.5).turn(-0.1).at(0, 51, -10.6).shine(0.25),
      block(35, 26, 14.6, WHITE, 1.8).at(0, 47, -21).shine(0.18),
      block(38, 3.6, 17, WHITE, 1.2).at(0, 61.4, -21).shine(0.14),
      rod(1.4, 1.4, 1.4, CHROME, 8).turn(PI / 2).at(-13.4, 54, -13.4).shine(0.2, 0.9),
      tube([[-13.4, 54, -12.6], [-9, 53.6, -12.2], [-6.4, 52.6, -12.2]], 0.8, CHROME, 6).shine(0.2, 0.9),
      // A spare roll on top, and a duck on patrol.
      rod(3.8, 3.8, 9, WHITE, 14).turn(0, 0, PI / 2).at(8, 66.6, -21), rod(1.4, 1.4, 9.2, 0xb58b57, 8).turn(0, 0, PI / 2).at(8, 66.6, -21),
      ball(3.6, YELLOW, 1).size(1, 0.75, 1.2).at(3, 31, 12).shine(0.3), ball(2.3, YELLOW, 1).at(3, 34.4, 14.4).shine(0.3), rod(0, 1, 2, ORANGE, 5).turn(PI / 2).at(3, 34.2, 17.2),
      ...pair((side) => ball(0.42, INK, 0).at(3 + side * 1.1, 35.2, 16.2)),
      // A crack.
      tube([[17.3, 57, -14.2], [14, 52, -13.6], [15.6, 47, -13.6], [12.4, 41, -13.6]], 0.3, 0x8a8f97, 4, 6),
    ];
  },
  'toilet-roll': () => [
    turned([[1.9, 0], [5.3, 0], [5.5, 0.3], [5.5, 9.7], [5.3, 10], [1.9, 10]], WHITE, 20).shine(0.95),
    turned([[1.6, 9.9], [1.6, 0.1]], 0x8d6637, 12), turned([[1.9, 0], [1.9, 10.1], [1.6, 10.1]], 0xc79a62, 12),
    ...[2.8, 3.7, 4.6].map((r) => hoop(r, 0.1, 0xcfcabd, 18).at(0, 10, 0)),
    // The loose end, still perforated.
    slab([[0, 0], [3, -0.4], [5.4, -1.6], [6.6, -1.2], [6.6, -0.9], [5.4, -1.2], [3, 0], [0, 0.35]], 9.6, WHITE).turn(PI / 2, 0, 0).turn(0, 0.5, 0).at(1.4, 5, 5.1),
  ],
  plunger: () => [
    turned([[0, 12], [1.5, 12], [1.3, 30], [1.5, 46], [1.9, 48], [1.2, 50], [0, 50]], WOOD, 10).fade(WOOD_DARK).shine(0.5),
    rod(1.62, 1.6, 2.6, RED, 10).at(0, 42, 0),
    turned([[6.4, 0], [7, 0.6], [6.6, 2], [6.8, 4.6], [5.4, 8], [2.8, 10.2], [2.3, 13.6], [0, 14]], 0xc9302b, 16).shine(0.28),
    turned([[0, 8], [4.6, 7], [6, 3], [6.4, 0]], 0x7a1717, 16), // the inside
    hoop(6.7, 0.55, 0x9c1f1f, 18).at(0, 1.1, 0).shine(0.28), hoop(6.1, 0.4, 0x9c1f1f, 18).at(0, 5.8, 0).shine(0.28), hoop(2.5, 0.5, 0x9c1f1f, 12).at(0, 13, 0).shine(0.28),
  ],
  'rubber-duck': () => {
    const skin = 0xffcf24;
    const rubber = (s: Shape): Shape => s.shine(0.2);
    return [
      rubber(ball(9, skin, 3).size(1, 0.72, 1.12).bend((p) => { if (p.z < -4) p.y += ((-4 - p.z) / 6) ** 2 * 5; if (p.y < -4) p.y = -4 + (p.y + 4) * 0.4; }).at(0, 5.6, -1)),
      rubber(ball(5.9, skin, 2).at(0, 14, 4)),
      ...pair((side) => [
        rubber(ball(5, 0xf5b514, 2).size(0.34, 0.66, 1.1).turn(-0.35, 0, side * -0.2).at(side * 7.7, 6.6, -2)),
        ...googly(1.75, side * 2.5, 16, 8.3, -side * 0.5, -0.2),
        // Not a happy duck.
        block(4, 1.1, 1, INK, 0.2).turn(0, side * 0.35, side * 0.42).at(side * 2.9, 18.1, 8.6),
      ]),
      rubber(slab([[-3.4, 0], [-2.6, -1], [2.6, -1], [3.4, 0], [2.2, 1.5], [-2.2, 1.5]], 4.4, 0xff7a1a, 0.3)).at(0, 12.8, 10.4),
      block(5.6, 0.35, 3.4, 0xa53c10, 0).at(0, 12.7, 10.8),
      rubber(tube([[0, 19, 3.4], [0.4, 20.4, 2.6], [1.6, 21, 1.4]], (t) => 1 - 0.75 * t, skin, 6)),
    ];
  },

  // ------------------------------------------------------------ garden
  'traffic-cone': () => [
    block(28, 3, 28, 0x2b2d36, 0.8).at(0, 1.5, 0),
    turned([[11, 3], [10.4, 4.4], [2.6, 48], [2, 50], [0, 50]], ORANGE, 16).shine(0.45),
    ...([[14, 24], [30, 37]] as const).map(([low, high]) => turned([[10.6 - (low - 4.4) * 0.179, low], [10.6 - (high - 4.4) * 0.179, high]], WHITE, 16).shine(0.3)),
  ],
  'patio-umbrella': () => {
    const panels = 8;
    const cloth = Array.from({ length: panels }, (_, i) => {
      const a = PI / panels;
      const color = i % 2 ? 0xfff3dc : 0xf0483e;
      const edge = (r: number, y: number, s: number): THREE.Vector3 => new THREE.Vector3(Math.sin(s * a) * r, y, Math.cos(s * a) * r);
      const points: THREE.Vector3[] = [];
      const quad = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, s: THREE.Vector3): void => void points.push(p, q, r, p, r, s);
      // Two sagging rows of cloth, then a scalloped flap; every sheet is drawn from both sides.
      const rows: [number, number][] = [[0.5, 76], [24, 66], [47, 54]];
      for (let k = 0; k < 2; k++) {
        const [r0, y0] = rows[k]!;
        const [r1, y1] = rows[k + 1]!;
        const top = [edge(r0, y0, -1), edge(r0, y0, 1), edge(r1, y1, 1), edge(r1, y1, -1)] as const;
        quad(top[0], top[3], top[2], top[1]);
        quad(top[0], top[1], top[2], top[3]);
      }
      const flap = [edge(47, 54, -1), edge(47, 54, 1), edge(47.5, 48.6, 0.7), edge(47.5, 47, 0), edge(47.5, 48.6, -0.7)] as const;
      for (const [p, q, r] of [[0, 4, 3], [0, 3, 1], [1, 3, 2]] as const) points.push(flap[p], flap[q], flap[r], flap[p], flap[r], flap[q]);
      return new Shape(new THREE.BufferGeometry().setFromPoints(points), color).turn(0, (i / panels) * PI * 2, 0);
    });
    return [
      ...cloth,
      ...around(panels, () => tube([[0, 69, 0], [0, 47.6 + 5.4, 46]], 0.5, 0x9a6b3c, 4), PI / panels),
      rod(1.5, 1.5, 74, 0xc08a4c, 8).at(0, 39, 0),
      ball(2.4, YELLOW, 1).at(0, 78, 0).shine(0.3),
      turned([[0, 0], [15, 0], [15.6, 1.6], [13, 4.4], [4, 6], [3.4, 11], [0, 11]], 0x6d7685, 14).shine(0.7),
      // A bird has been.
      ball(3, WHITE, 1).size(1, 0.25, 1.5).turn(0.42).at(5, 65.4, 26),
    ];
  },
  'lawn-chair': () => {
    const pipe = (points: Vec3[]): Shape => tube(points, 1.15, CHROME, 7).shine(0.25, 0.85);
    const web = (i: number): number => (i % 2 ? 0xfff3dc : 0x23a7b8);
    const seat: Shape[] = [];
    for (let i = 0; i < 5; i++) seat.push(block(43, 0.7, 6.4, web(i), 0).at(0, 26 - Math.sin((i / 4) * PI) * 1.4, 20 - i * 8));
    for (let i = 0; i < 6; i++) seat.push(block(6, 0.7, 40, web(i + 1), 0).at(-17.5 + i * 7, 26.1, 4));
    const back: Shape[] = [];
    for (let i = 0; i < 4; i++) back.push(block(43, 6, 0.7, web(i), 0).at(0, 6 + i * 7.6, 0));
    for (let i = 0; i < 6; i++) if (i !== 4) back.push(block(6, 30, 0.7, web(i + 1), 0).at(-17.5 + i * 7, 17, 0.2));
    return [
      ...seat,
      ...back.map((s) => s.turn(-0.3).at(0, 26, -15)),
      // One strap has given up.
      tube([[10.5, 56, -23], [11.4, 48, -14.4], [10, 40, -15], [11, 33, -12]], 1, web(5), 4).size(1, 1, 1),
      ...pair((side) => [
        pipe([[side * 22, 57, -25.4], [side * 22, 26, -16], [side * 22, 0.6, 20]]),
        pipe([[side * 23.4, 0.6, -20], [side * 23.4, 26, 14], [side * 23.4, 39, 20], [side * 23.4, 41, 14], [side * 23.4, 41, -19]]),
        block(4, 2, 26, 0xc98a4b, 0.7).at(side * 23.4, 42.4, 0),
      ]),
      pipe([[-22, 57, -25.4], [0, 58.4, -25.8], [22, 57, -25.4]]), pipe([[-22, 26, 23.6], [22, 26, 23.6]]), pipe([[-22, 1.2, 20], [22, 1.2, 20]]), pipe([[-23.4, 1.2, -20], [23.4, 1.2, -20]]),
      ...pair((side) => pipe([[side * 22, 26, -15.6], [side * 22, 26, 23.6]])),
    ];
  },
  bucket: () => [
    // Upside down: the rim is at the bottom.
    turned([[14.4, 1], [15.8, 0], [16, 2.6], [14.9, 3.2], [14.2, 12], [13.9, 12], [12.4, 33.6], [11.4, 35], [0, 35]], 0xf0523a, 18).shine(0.3),
    turned([[0, 33.6], [11.4, 33.6], [13.6, 6], [14.4, 1]], 0xb8361f, 18), // the inside
    hoop(14.4, 0.6, 0xc93a26, 18).at(0, 12.2, 0).shine(0.3), hoop(11.9, 0.8, 0xc93a26, 18).at(0, 34.6, 0).shine(0.3), hoop(7, 0.5, 0xc93a26, 14).at(0, 35, 0),
    ...pair((side) => ball(1.9, 0xc93a26, 1).at(side * 14.8, 6, 0)),
    tube([[-15, 6, 0], [-13.4, 3.4, 9], [0, 2, 16], [13.4, 3.4, 9], [15, 6, 0]], 0.55, CHROME, 5).shine(0.25, 0.9),
    rod(1.3, 1.3, 8, CREAM, 8).turn(0, 0, PI / 2).at(0, 2, 16.2),
    // Paint that ran, up as it was then and down as it is now.
    ...([[0.4, 13, 3.4], [0.72, 20, 2.6], [0.98, 9, 2.2], [1.3, 15, 2.8]] as const).map(([a, long, w]) =>
      tube([[0, 4, 15.4], [0, 4 + long * 0.5, 14.9 - long * 0.018], [0, 4 + long, 14.3 - long * 0.035]], (t) => w * (0.62 + 0.38 * Math.sin(PI * (0.5 + t * 0.4))), 0x3fc4d8, 6, 6).size(1, 1, 1).turn(0, a, 0).shine(0.2),
    ),
  ],
  'bar-stool': () => [
    turned([[0, 73.4], [16, 73.4], [17, 76], [16, 78.6], [12, 80], [0, 80]], 0xe0362f, 20).shine(0.22),
    hoop(16.6, 1, CHROME, 22).at(0, 73.6, 0).shine(0.18, 0.9),
    ball(1.2, 0xa82420, 1).size(1, 0.5, 1).at(0, 80, 0),
    // A rip, mended.
    ...[0.6, -0.5].map((a) => block(11, 0.7, 3, TAPE, 0).turn(0, a, 0).at(-5, 80, 5).shine(0.45)),
    turned([[3, 5], [3, 38], [2.2, 40], [2.4, 68], [3.4, 73]], CHROME, 12).shine(0.18, 0.9),
    hoop(11.6, 1.2, CHROME, 20).at(0, 26, 0).shine(0.18, 0.9),
    ...around(3, () => tube([[0, 30, 2.6], [0, 27, 11.4]], 0.9, CHROME, 6).shine(0.18, 0.9)),
    turned([[0, 0], [16.6, 0], [17, 0.6], [16, 1.8], [6, 4], [3, 6], [0, 6]], CHROME, 20).shine(0.18, 0.9),
    ball(2, PINK, 1).size(1, 0.6, 1.1).at(8, 73, 8).shine(0.35), // gum
  ],

  // ------------------------------------------------------------ rubbish
  'smelly-sock': () => {
    const knit = 0xf4efe2;
    const grubby = 0xb9a679;
    return {
      body: [
        // Lies on its side: cuff at the back, bent at the heel, never washed.
        tube([[-3, 3.7, -12.6], [-2.6, 3.8, -6], [-2.6, 3.7, 1], [-1.4, 3.6, 6.4], [2.6, 3.6, 9], [7.6, 3.6, 9.4]], (t) => (3.4 + 0.9 * Math.exp(-(((t - 0.62) / 0.1) ** 2)) + 0.3 * t) * (t > 0.94 ? 0.66 : 1), knit, 14, 30)
          .pattern((x, y, z) => {
            if (z < -11.4 || (z > -6.6 && z < -5.2)) return RED;
            if (z > -9.4 && z < -8) return 0x2f7fd0;
            if (x > 4.4 || (z > 6 && x < -1)) return grubby;
            return z > -4 && Math.sin(x * 3.1 + z * 2.3 + y) > 0.8 ? 0xd9cba4 : null;
          })
          .shine(1),
        hoop(3.6, 0.7, 0xc9301f, 14).turn(PI / 2).at(-3, 3.7, -12.6),
        rod(3, 3, 0.4, 0x3a2f2a, 12).turn(PI / 2).at(-3, 3.7, -13),
        // A big toe has worn through.
        ball(1.7, 0xf3b48c, 1).at(8, 5.4, 11).shine(0.5), ball(0.9, 0xffe1cd, 1).size(1, 0.5, 1).at(8.6, 6.8, 11.2), hoop(1.5, 0.35, 0x7e6d48, 10).turn(0.4, 0, -0.6).at(7.4, 5, 10.8),
      ],
      loose: [
        ...[stink(-3, -7, 8.5, 1), stink(-2, 1, 10, -1), stink(5, 9, 7.5, 1.4)].map((s) => s.at(0, 8.2, 0)),
        // Flies.
        ...([[-4, 14, -2], [5, 16.5, 4], [1, 12.6, 11]] as const).flatMap(([x, y, z]) => [ball(0.7, INK, 1).at(x, y, z), ...pair((side) => ball(0.62, 0xdff4ff, 0).size(1.3, 0.25, 0.7).at(x + side * 0.9, y + 0.5, z))]),
      ],
    };
  },
  'old-boot': () => {
    const leather = 0x7d4a26;
    return [
      block(12, 2, 11, INK, 0.4).at(0, 1, -9), // heel
      // The sole has come away at the toe, and it looks hungry.
      slab([[-9, 1.8], [2, 1.8], [9, 0.2], [15, -0.2], [15, 0.9], [9, 1.7], [2, 3.2], [-9, 3.2]], 11, INK).turn(0, -PI / 2, 0).at(0, 0, 0),
      block(11.6, 1.6, 14, INK, 0.3).at(0, 2.4, -8),
      turned([[0, 4], [5.6, 4], [5.8, 8], [5, 15], [5.6, 21], [6, 23], [5, 23], [4.4, 16], [0, 15]], leather, 14).size(1, 1, 1.18).at(0, -0.6, -7.4).fade(0x5b3318).shine(0.6),
      ball(6.6, leather, 2).size(0.88, 0.75, 1.5).bend((p) => { if (p.y < -1.6) p.y = -1.6; }).at(0, 7, 5).fade(0x5b3318).shine(0.6),
      ball(5.6, 0x65391b, 2).size(0.92, 0.66, 0.8).bend((p) => { if (p.y < -1.2) p.y = -1.2; }).at(0, 7, 11).shine(0.5),
      hoop(5.7, 0.7, 0x5b3318, 14).size(1, 1, 1.18).at(0, 22.2, -7.4),
      // Teeth, a tongue, and toes.
      ...[-3.4, -1.1, 1.2, 3.5].map((x) => rod(0.5, 0, 1.7, CHROME, 5).at(x, 4.6, 14.2 - Math.abs(x) * 0.35).shine(0.3, 0.7)),
      slab([[-2.6, 0], [2.6, 0], [3, 8], [0, 9.4], [-3, 8]], 1, 0xa86534, 0.2).turn(-0.35).at(0, 13.6, 0.4),
      ...[-3.2, -1.2, 0.9, 2.9].map((x, i) => ball(1.25 - i * 0.12, 0xf3b48c, 1).at(x, 3, 13 - Math.abs(x) * 0.4)),
      ...[0, 1, 2].flatMap((i) => pair((side) => [
        tube([[side * 2.6, 10.8 + i * 2.6, 3.6 - i * 2.1], [-side * 2.2, 12.6 + i * 2.6, 3 - i * 2.1]], 0.42, YELLOW, 5),
        rod(0.7, 0.7, 0.5, CHROME, 7).turn(1.1).at(side * 2.8, 10.9 + i * 2.6, 3.6 - i * 2.1).shine(0.25, 0.8),
      ])),
      tube([[2.4, 17.6, -1], [4.6, 17, 1.6], [5, 13, 3.2], [5.6, 9, 5]], 0.42, YELLOW, 5),
    ];
  },
  'rubber-chicken': () => {
    const skin = 0xffd75e;
    const rubber = (s: Shape): Shape => s.shine(0.28);
    return [
      // Flat on its back, screaming: plucked body, long neck, limp legs.
      rubber(tube([[0, 5, -8], [0, 5.6, -4], [0, 5.4, 2], [0, 5, 7], [0.6, 5.4, 12], [0, 6.4, 16]], (t) => (t < 0.45 ? 2.2 + Math.sin((t / 0.45) * PI * 0.62) * 3.6 : 2.3 + 3.1 * (1 - Math.min(1, (t - 0.45) / 0.25)) ** 1.4), skin, 11, 22)),
      rubber(ball(3.7, skin, 2).at(0, 7.4, 17.4)),
      rubber(rod(0, 1.7, 4.6, ORANGE, 6).turn(PI / 2 - 0.45).at(0, 9.2, 22)), rubber(rod(0, 1.5, 3.8, ORANGE, 6).turn(PI / 2 + 0.5).at(0, 5.6, 21.4)),
      ball(1.5, 0x8c1f2a, 1).at(0, 7.4, 20.4),
      ...pair((side) => [
        ...googly(1.5, side * 2.3, 9.8, 19, side * 0.4, 0.6),
        rubber(tube([[side * 4.4, 6.8, 2], [side * 7, 5.6, -0.6], [side * 6.6, 3.4, -4.4]], (t) => 1.7 - 1.1 * t, 0xf7c63f, 6)),
        rubber(tube([[side * 2.4, 4.6, -7], [side * 4, 3.6, -13], [side * 3, 2.6, -18.6]], 0.8, ORANGE, 6)),
        ...[-0.6, 0, 0.6].map((a) => rubber(tube([[0, 0, 0], [0, 0.4, -3.6]], (t) => 0.75 - 0.35 * t, ORANGE, 5, 2)).turn(0, a, 0).at(side * 3, 2.6, -18.4)),
      ]),
      // Comb and wattle.
      ...([[15.4, 1.5], [17.2, 1.9], [19, 1.5]] as const).map(([z, r]) => rubber(ball(r, RED, 1).size(0.5, 1.2, 1)).at(0, 11.4, z)),
      rubber(ball(1.4, RED, 1).size(0.6, 1.4, 0.8)).at(0, 3.6, 18.6),
    ];
  },
  'pool-flamingo': () => {
    const pink = 0xff6fa5;
    const vinyl = (s: Shape): Shape => s.shine(0.14);
    return [
      vinyl(new Shape(new THREE.TorusGeometry(21, 9, 12, 26).rotateX(PI / 2), pink)).size(1, 0.95, 1.12).at(0, 9, -5).pattern((x, _, z) => (Math.abs(Math.sin(Math.atan2(z + 5, x) * 5)) > 0.985 ? 0xffb7d2 : null)),
      // The S of the neck, and a head that thinks it is better than you.
      vinyl(tube([[0, 13, 24], [0, 24, 31], [0, 36, 27], [0, 46, 21], [0, 54, 24], [0, 55, 31]], (t) => 6 - 2.4 * Math.min(1, t * 1.4), pink, 11, 24)),
      vinyl(ball(5.6, pink, 2).size(0.9, 0.95, 1.12)).at(0, 54.4, 32),
      vinyl(tube([[0, 53.6, 36], [0, 52.6, 40.4], [0, 48, 42.4]], (t) => 3 - 1.9 * t, CREAM, 8)), vinyl(tube([[0, 50.4, 41.8], [0, 47, 42.4], [0, 45, 41.4]], (t) => 1.9 - 1.4 * t, INK, 7)),
      ...pair((side) => [
        ...eye(1.25, side * 4.4, 55.8, 34.2),
        block(3.4, 1, 3.8, 0xd94784, 0.3).turn(0, 0, side * -0.3).at(side * 4, 57.4, 33.6),
        // Wings folded back along the ring.
        ...[0, 1, 2].map((i) => vinyl(ball(8.4 - i * 1.4, i === 1 ? 0xffa3c6 : 0xff8bb8, 2).size(0.32, 0.6, 1.25)).turn(0.35, side * 0.18, 0).at(side * (22.5 + i * 1.6), 17 + i * 1.4, -6 - i * 5.4)),
      ]),
      ...[-0.5, 0, 0.5].map((a) => vinyl(ball(6.4, 0xff8bb8, 1).size(0.55, 0.3, 1.2)).turn(0.7, a, 0).at(a * 9, 18, -31)),
      rod(1.4, 1.6, 2.4, WHITE, 8).at(15, 18, 9), // valve
      ...[0.7, -0.7].map((a) => block(9, 0.9, 2.8, TAPE, 0).turn(0, a, 0).at(-15, 17.8, 11).shine(0.45)),
    ];
  },
};

// ---------------------------------------------------------------- sticks
// Drawn at real size in metres, lying along X: `length` long, with a shaft of
// radius `r` on the axis, because old builds also use them as axles.

const STICKS: Record<PartId, (length: number, r: number) => Shape[]> = {
  'rolling-pin': (length, r) => [
    rod(r, r, length * 0.6, 0xe6bd85, 14).turn(0, 0, PI / 2),
    ...pair((side) => turned([[0, 0], [r * 0.35, 0], [r * 0.6, length * 0.06], [r * 0.5, length * 0.17], [0, length * 0.2]], WOOD, 10).turn(0, 0, (-side * PI) / 2).at(side * length * 0.3, 0, 0)),
  ],
  broom: (length, r) => {
    const x = length / 2 - 0.035;
    return [
      rod(r, r, length - 0.04, 0x3aa7c9, 9).turn(0, 0, PI / 2).at(-0.02, 0, 0).shine(0.35),
      rod(r * 1.25, r * 1.25, 0.1, INK, 9).turn(0, 0, PI / 2).at(-length / 2 + 0.05, 0, 0),
      rod(r * 1.9, r * 1.5, 0.07, RED, 10).turn(0, 0, PI / 2).at(x - 0.05, 0, 0),
      block(0.07, 0.045, 0.28, RED, 0.01).at(x, 0, 0).shine(0.35),
      // Bristles that have swept up worse things than this.
      ...Array.from({ length: 9 }, (_, i) => {
        const z = (i - 4) * 0.031;
        const splay = (i - 4) * 0.055 + (i % 3 === 1 ? 0.12 : 0);
        return rod(0.018, 0.027, 0.13 - (i % 2) * 0.012, i % 2 ? 0xf5c542 : 0xe0a52c, 5).at(0, -0.065, 0).turn(-splay, 0, i % 2 ? 0.1 : -0.08).at(x, -0.02, z);
      }),
      ball(0.018, 0x9aa0a8, 1).size(1.6, 0.7, 1.2).at(x, -0.13, 0.05), // fluff
    ];
  },
  'hockey-stick': (length, r) => [
    block(length * 0.94, r * 1.7, r * 1.2, 0x24476b, r * 0.2).at(-length * 0.03, 0, 0).shine(0.4),
    block(length * 0.12, r * 1.8, r * 1.35, WHITE, 0).at(-length * 0.42, 0, 0),
    block(0.03, 0.07, 0.26, INK, 0.006).at(length / 2 - 0.015, -0.02, 0.12),
  ],
  'baseball-bat': (length, r) => [
    turned([[0, 0], [r * 0.95, 0], [r * 0.95, length * 0.02], [r * 0.5, length * 0.04], [r * 0.5, length * 0.3], [r * 1.05, length * 0.7], [r * 1.05, length * 0.96], [0, length]], 0xc98240, 14).at(0, -length / 2, 0).turn(0, 0, -PI / 2).shine(0.4),
  ],
  'pool-noodle': (length, r) => {
    const bite = length * 0.21;
    return [
      tube([[-length / 2, 0, 0], [length / 2, 0, 0]], () => r, 0x4be07b, 12, 44)
        .pattern((x, y, z) => ((((Math.atan2(z, y) / (PI * 2) + x * 5) % 1) + 1) % 1 < 0.34 ? 0xff5fa8 : null))
        // Somebody has had a bite.
        .bend((p) => { const d = Math.abs(p.x - bite) / 0.05; if (d < 1 && p.y > 0) p.y *= 0.25 + 0.75 * d * d; })
        .shine(0.7),
      ...pair((side) => [rod(r * 0.42, r * 0.42, 0.004, 0x16553a, 10).turn(0, 0, PI / 2).at((side * length) / 2, 0, 0)]),
    ];
  },
  crowbar: (length, r) => {
    const end = length / 2;
    const steel = (s: Shape): Shape => s.shine(0.35, 0.35);
    const red = 0xc92f2f;
    return [
      steel(rod(r, r, length * 0.84, red, 6).turn(0, 0, PI / 2).at(-length * 0.03, 0, 0)).facet(),
      // The hook, and the flattened toe at the other end.
      steel(tube([[end * 0.77, 0, 0], [end * 0.9, 0, 0.004], [end - 0.012, 0, 0.03], [end - 0.014, 0, 0.062]], r, red, 6, 10)),
      ...pair((side) => steel(block(0.022, 0.012, 0.03, CHROME, 0.002)).turn(0, 0.25, 0).at(end - 0.02, side * 0.009, 0.07)),
      steel(slab([[0, -r], [0.07, -r * 0.3], [0.07, r * 0.3], [0, r]], r * 2.6, CHROME, 0.001)).turn(PI / 2, PI, 0).turn(0, 0.22, 0).at(-end + 0.066, 0, 0),
      ...[-0.05, 0, 0.05].map((x) => rod(r * 1.12, r * 1.12, 0.03, INK, 6).turn(0, 0, PI / 2).at(x - 0.12, 0, 0)),
    ];
  },
};

type Half = readonly [number, number, number];
const full = (half: Half): Vec3 => [half[0] * 2, half[1] * 2, half[2] * 2];

/** A piece of junk that fills its half extents exactly. Null for ids without a drawing. */
export function drawJunk(id: PartId, half: Half): THREE.Mesh | null {
  const draw = DRAWINGS[id];
  if (!draw) return null;
  return sculptOnce(id, () => {
    const drawing = draw();
    return Array.isArray(drawing) ? sculpt(drawing, { fit: full(half) }) : sculpt(drawing.body, { fit: full(half), loose: drawing.loose });
  });
}

/** One of the sticks as a piece of junk, filling its box. Null for ids that are not sticks. */
export function drawStickJunk(id: PartId, half: Half, radius: number): THREE.Mesh | null {
  const draw = STICKS[id];
  return draw ? sculptOnce(`${id}:junk`, () => sculpt(draw(half[0] * 2, radius), { fit: full(half) })) : null;
}

/** One of the sticks as an old build's axle: its shaft on the X axis, `length` long. */
export function drawStickAxle(id: PartId, length: number, radius: number): THREE.Mesh | null {
  const draw = STICKS[id];
  return draw ? sculpt(draw(length, radius)) : null;
}
