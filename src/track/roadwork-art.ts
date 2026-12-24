/**
 * What the road works look like: signs, barricades, posts, the wheelbarrow,
 * the portable toilet, the digger and its crew. Shapes only (see craft.ts);
 * where they stand and what they weigh is in construction.ts.
 * Fronts face -z, back up the track, unless it says otherwise.
 */
import * as THREE from 'three';
import { block, both, coat, diamondLabel, drum, egg, eye, label, loft, octagonLabel, pipe, put, slab, spike, spun, weld, type Geometry, type Label, type Triple } from './craft';

const ORANGE = 0xff6a14;
const WHITE = 0xffffff;
const DARK = 0x262a35;
const STEEL = 0xa3adbd;
const YELLOW = 0xffb414;
const GLASS = 0x9fdcf5;
const SKIN = 0xf4c19a;

/** A sandbag, slumped over whatever it is holding down. */
const sandbag = (x: number, y: number, z: number, turn = 0): Geometry[] => [
  coat(0xc9ad7a, put(egg(0.15, 0.055, 0.09), [x, y, z], [0, turn, 0])),
  coat(0x9c8152, put(block(0.012, 0.05, 0.1, 0.004), [x + Math.cos(turn) * 0.11, y + 0.02, z - Math.sin(turn) * 0.11], [0, turn, 0.3]), { shade: 0 }),
];

/** A strip of slanting stripes across a board `w` by `h`, its face at z = `z`, facing -z. */
function stripes(w: number, h: number, y: number, z: number, color: number, pitch = 0.3): Geometry[] {
  const out: Geometry[] = [];
  const lean = h * 0.8;
  for (let x = -w / 2 - lean; x < w / 2; x += pitch) {
    // A parallelogram, cut off at the ends of the board.
    const clip = (v: number): number => Math.max(-w / 2, Math.min(w / 2, v));
    const outline: Array<[number, number]> = [[clip(x), -h / 2], [clip(x + pitch / 2), -h / 2], [clip(x + pitch / 2 + lean), h / 2], [clip(x + lean), h / 2]];
    if (outline[1]![0] - outline[0]![0] + (outline[2]![0] - outline[3]![0]) < 0.02) continue;
    out.push(coat(color, put(slab(outline, 0.004), [0, y, z - 0.002]), { shade: 0 }));
  }
  return out;
}

/** The sign on its folding stand, sandbagged, with a pair of flags. */
export function signShape(words: Label): Geometry {
  const leg = (s: number, e: number): Geometry => coat(DARK, pipe([[s * 0.4, 0.02, e * 0.3], [s * 0.05, 0.86, e * 0.02]], 0.022, 5));
  const flag = (s: number): Geometry[] => [
    coat(STEEL, pipe([[s * 0.02, 1.95, 0.05], [s * 0.2, 2.24, 0.05]], 0.011, 5), { shade: 0 }),
    coat(ORANGE, put(loft([[0, 0, 0, 0.012, 0.085], [0.08, 0.012, 0.02, 0.012, 0.085], [0.16, -0.01, -0.02, 0.012, 0.08], [0.24, -0.005, 0.015, 0.01, 0.075]], 4), [s * 0.185, 2.16, 0.05], [0, s < 0 ? Math.PI : 0, 0]), { shade: 0.1 }),
  ];
  return weld([
    ...both((s) => both((e) => leg(s, e))),
    ...both((s) => both((e) => coat(DARK, put(block(0.09, 0.03, 0.12, 0.01), [s * 0.4, 0.015, e * 0.3])))),
    ...both((e) => coat(DARK, pipe([[-0.27, 0.34, e * 0.2], [0.27, 0.34, e * 0.2]], 0.016, 5), { shade: 0 })),
    ...sandbag(-0.02, 0.4, 0.18, 0.1),
    // A spring, so it can wobble in the wind.
    ...[0, 1, 2, 3].map((i) => coat(STEEL, put(drum(0.05, 0.018, 9), [0, 0.87 + i * 0.03, 0]), { shade: 0 })),
    coat(DARK, put(block(0.05, 1.05, 0.03, 0.008), [0, 1.46, 0.055])),
    coat(DARK, put(block(1.0, 0.045, 0.02, 0.006), [0, 1.5, 0.045])),
    // The plate: a dark edge, the orange face, the words.
    coat(0x3a3f4e, put(block(0.76, 0.76, 0.022, 0.02), [0, 1.5, 0.022], [0, 0, Math.PI / 4]), { shade: 0 }),
    coat(ORANGE, put(block(0.735, 0.735, 0.018, 0.02), [0, 1.5, 0.008], [0, 0, Math.PI / 4]), { shade: 0.06 }),
    coat(ORANGE, put(diamondLabel(words, 1.0), [0, 1.5, -0.003], [0, Math.PI, 0])),
    ...both(flag),
  ]);
}

/** A striped barricade on sandbagged feet. The lamps are apart (`lampShape`), so they can flash. */
export function barricadeShape(closed: boolean): Geometry {
  const parts: Geometry[] = both((s) => [
    coat(WHITE, put(block(0.065, 0.98, 0.065, 0.014), [s * 0.62, 0.5, 0.01]), { shade: 0.3 }),
    coat(DARK, put(block(0.11, 0.05, 0.5, 0.015), [s * 0.62, 0.025, 0])),
    ...both((e) => coat(DARK, pipe([[s * 0.62, 0.05, e * 0.2], [s * 0.62, 0.26, e * 0.02]], 0.018, 5))),
    ...sandbag(s * 0.62, 0.09, 0.16, Math.PI / 2 + s * 0.15),
    // The lamps' housing.
    coat(DARK, put(block(0.13, 0.06, 0.08, 0.015), [s * 0.62, 1.005, 0.01])),
  ]);
  for (const [y, h] of [[0.86, 0.19], [0.6, 0.19]] as const) {
    parts.push(coat(WHITE, put(block(1.58, h, 0.035, 0.012), [0, y, -0.045]), { shade: 0.08 }), ...stripes(1.55, h - 0.02, y, -0.0635, ORANGE));
    parts.push(...stripes(1.55, h - 0.02, y, -0.0235, ORANGE));
  }
  if (closed) parts.push(coat(WHITE, put(block(0.72, 0.36, 0.02, 0.01), [0, 0.74, -0.08]), { shade: 0 }), coat(0xffe14d, put(block(0.68, 0.32, 0.006, 0.002), [0, 0.74, -0.09]), { shade: 0 }), coat(0xffe14d, put(label('roadClosed', 0.66, 0.31), [0, 0.74, -0.094], [0, Math.PI, 0])));
  return weld(parts);
}

/** The two amber lamps on a barricade. */
export const lampShape = (): Geometry => weld(both((s) => coat(WHITE, put(drum(0.07, 0.05, 12), [s * 0.62, 1.1, 0.01], [Math.PI / 2, 0, 0]), { smooth: false, shade: 0 })));

/** An orange delineator post on a rubber foot. The tape is tied under its collar. */
export function postShape(): Geometry {
  return weld([
    coat(DARK, put(drum(0.18, 0.05, 6, 0.155), [0, 0.025, 0])),
    coat(DARK, put(drum(0.09, 0.05, 8, 0.06), [0, 0.07, 0])),
    coat(ORANGE, spun([[0.05, 0.07], [0.048, 0.94], [0.06, 0.955], [0.06, 0.985], [0.03, 1.0], [0, 1.0]], 10), { smooth: false, shade: 0.25 }),
    coat(WHITE, spun([[0.0505, 0.52], [0.0535, 0.525], [0.0535, 0.625], [0.05, 0.63]], 10), { shade: 0 }),
    coat(WHITE, spun([[0.05, 0.7], [0.053, 0.705], [0.053, 0.805], [0.0495, 0.81]], 10), { shade: 0 }),
    // A loop to carry it by.
    coat(ORANGE, pipe([[-0.035, 0.99, 0], [-0.03, 1.04, 0], [0.03, 1.04, 0], [0.035, 0.99, 0]], 0.012, 5), { shade: 0 }),
  ]);
}

/** Stones heaped in a mound `rx` by `rz`, `h` high, from `y` up. The same every time. */
function stones(rx: number, h: number, rz: number, y: number, z: number, count: number): Geometry[] {
  const tones = [0x9a9083, 0x7f7669, 0xb2a797, 0x6e655b];
  const out = [coat(0x857b6d, put(egg(rx, h, rz), [0, y, z]))];
  for (let i = 0; i < count; i++) {
    // A sunflower spiral, so they spread evenly.
    const t = Math.sqrt((i + 0.5) / count) * 0.92;
    const a = i * 2.39996;
    const r = 0.045 + ((i * 7) % 5) * 0.008;
    out.push(coat(tones[i % 4]!, put(egg(r, r * 0.75, r * 1.1, 0), [Math.cos(a) * rx * t, y + h * Math.sqrt(1 - t * t) * 0.98, z + Math.sin(a) * rz * t], [i, i * 2, 0])));
  }
  return out;
}

export function barrowShape(): Geometry {
  const green = 0x2aa352;
  const parts: Geometry[] = [
    // The tray, wider at the top, with a rolled lip.
    coat(green, put(block(0.44, 0.3, 0.66, 0.04, [1.38, 1.3]), [0, 0.5, 0.06]), { shade: 0.32 }),
    ...both((s) => coat(0x5fd07f, pipe([[s * 0.3, 0.65, -0.37], [s * 0.3, 0.65, 0.49]], 0.018, 5), { shade: 0 })),
    ...both((s) => coat(0x5fd07f, pipe([[-0.3, 0.65, 0.06 + s * 0.43], [0.3, 0.65, 0.06 + s * 0.43]], 0.018, 5), { shade: 0 })),
    ...stones(0.27, 0.12, 0.39, 0.645, 0.06, 20),
    // The wheel.
    coat(DARK, put(new THREE.TorusGeometry(0.135, 0.045, 6, 14), [0, 0.18, 0.62], [0, Math.PI / 2, 0])),
    coat(ORANGE, put(drum(0.1, 0.05, 10), [0, 0.18, 0.62], [0, 0, Math.PI / 2]), { shade: 0 }),
    coat(STEEL, put(drum(0.025, 0.16, 6), [0, 0.18, 0.62], [0, 0, Math.PI / 2]), { shade: 0 }),
    ...both((s) => [
      // One long tube each side, from the axle back to the grips; then a leg.
      coat(STEEL, pipe([[s * 0.075, 0.18, 0.64], [s * 0.16, 0.34, 0.36], [s * 0.24, 0.38, -0.2], [s * 0.27, 0.55, -0.62], [s * 0.27, 0.57, -0.72]], 0.02, 6), { shade: 0.1 }),
      coat(DARK, pipe([[s * 0.27, 0.555, -0.64], [s * 0.27, 0.575, -0.78]], 0.03, 6), { shade: 0 }),
      coat(STEEL, pipe([[s * 0.22, 0.38, -0.12], [s * 0.21, 0.02, -0.24], [s * 0.21, 0.015, -0.3]], 0.018, 5)),
    ]),
    // A shovel left standing in it.
    coat(0xb57c42, pipe([[0.08, 0.62, 0.12], [0.16, 1.18, 0.3]], 0.017, 5)),
    coat(DARK, pipe([[0.1, 1.185, 0.31], [0.22, 1.195, 0.305]], 0.02, 5), { shade: 0 }),
  ];
  return weld(parts);
}

/** The Loo-Tenant. Its paper has got out from under the door. */
export function pottyShape(): Geometry {
  const blue = 0x2f7be8;
  const deep = 0x1f58b8;
  const pale = 0x6aa6f5;
  const front = -0.565;
  const parts: Geometry[] = [
    coat(DARK, put(block(1.18, 0.1, 1.18, 0.03), [0, 0.05, 0])),
    coat(blue, put(block(1.08, 2.0, 1.08, 0.04, [0.97, 0.97]), [0, 1.09, 0]), { shade: 0.3 }),
    ...both((s) => both((e) => coat(pale, put(block(0.09, 1.98, 0.09, 0.02), [s * 0.525, 1.08, e * 0.525], [0, 0, s * 0.008])))),
    // Ribs pressed into the sides and back.
    ...both((s) => [-0.3, -0.1, 0.1, 0.3].map((z) => coat(deep, put(block(0.03, 1.3, 0.07, 0.01), [s * 0.538, 0.9, z]), { shade: 0.2 }))),
    ...[-0.3, -0.1, 0.1, 0.3].map((x) => coat(deep, put(block(0.07, 1.3, 0.03, 0.01), [x, 0.9, 0.538]), { shade: 0.2 })),
    ...both((s) => [0, 1, 2].map((i) => coat(DARK, put(block(0.016, 0.03, 0.5, 0.004), [s * 0.536, 1.75 + i * 0.07, 0]), { shade: 0 }))),
    // A domed white roof and its chimney.
    coat(0xf4f7fb, put(block(1.2, 0.09, 1.2, 0.03), [0, 2.11, 0]), { shade: 0.1 }),
    coat(0xf4f7fb, loft([[0, 2.14, 0, 0.6], [0, 2.22, 0, 0.56], [0, 2.29, 0, 0.42], [0, 2.32, 0, 0.18]], 8), { shade: 0.15 }),
    coat(0xc9d2de, put(drum(0.055, 0.42, 8), [0.38, 2.36, 0.34])),
    coat(DARK, put(spike(0.095, 0.07, 8), [0.38, 2.6, 0.34])),
    // The door: panel, hinges, handle, the engaged flag, and the notice.
    coat(pale, put(block(0.86, 1.86, 0.03, 0.012), [0, 1.04, front + 0.02]), { shade: 0.2 }),
    coat(0xe8f1fd, put(block(0.76, 1.74, 0.03, 0.012), [0, 1.04, front + 0.008]), { shade: 0.16 }),
    ...[0.45, 1.6].map((y) => coat(DARK, put(block(0.05, 0.12, 0.05, 0.01), [-0.42, y, front]), { shade: 0 })),
    coat(DARK, put(block(0.05, 0.2, 0.07, 0.014), [0.3, 0.98, front - 0.03]), { shade: 0 }),
    coat(0xd62828, put(block(0.27, 0.13, 0.02, 0.006), [0.2, 1.2, front - 0.012]), { shade: 0 }),
    coat(WHITE, put(label('occupied', 0.24, 0.1), [0.2, 1.2, front - 0.0235], [0, Math.PI, 0])),
    coat(WHITE, put(label('loo', 0.58, 0.52), [0, 1.58, front - 0.0085], [0, Math.PI, 0])),
    // The paper trail.
    coat(WHITE, loft([[-0.1, 0.13, front - 0.01, 0.055, 0.004], [-0.1, 0.1, front - 0.09, 0.055, 0.004], [-0.12, 0.025, front - 0.16, 0.055, 0.004], [-0.16, 0.035, front - 0.27, 0.055, 0.004], [-0.17, 0.012, front - 0.36, 0.055, 0.004]], 4), { shade: 0 }),
    coat(WHITE, put(drum(0.06, 0.11, 10), [-0.18, 0.062, front - 0.41], [0, 0.2, Math.PI / 2]), { shade: 0.1 }),
  ];
  return weld(parts);
}

/** Loose stones out of the barrow, each a few in a clump, centred on the origin. */
export const SPILL: ReadonlyArray<() => Geometry> = [0x9a9083, 0x6e655b, 0xb2a797].map((color, i) => () =>
  weld([coat(color, egg(0.065, 0.045, 0.06, 0)), coat(color, put(egg(0.04, 0.03, 0.045, 0), [0.05, 0.012 * i, 0.04], [i, 1, 0]))]),
);

/** Loose stones lying about on the dig, at the given spots. */
export function pebbles(spots: ReadonlyArray<readonly [x: number, y: number, z: number, r: number]>): Geometry {
  const tones = [0xa99e8f, 0x7f7669, 0xbdb2a2, 0x6e655b];
  return weld(spots.map(([x, y, z, r], i) => coat(tones[i % 4]!, put(egg(r, r * 0.65, r * 1.15, 0), [x, y, z], [i, i * 2, 0]))));
}

// ---------------------------------------------------------------- the digger

/** Tracks and undercarriage, along z. */
export function diggerTracks(): Geometry {
  return weld([
    ...both((s) => {
      const x = s * 0.56;
      const belt: Array<[number, number]> = [[-0.82, 0], [0.82, 0], [1.02, 0.1], [1.08, 0.24], [1.0, 0.4], [0.82, 0.46], [-0.82, 0.46], [-1.0, 0.4], [-1.08, 0.24], [-1.02, 0.1]];
      const parts = [coat(0x23262f, put(slab(belt, 0.4), [x, 0, 0], [0, -Math.PI / 2, 0]))];
      parts.push(coat(0x4d5464, put(slab(belt.map(([a, b]): [number, number] => [a * 0.84, 0.23 + (b - 0.23) * 0.62]), 0.43), [x, 0, 0], [0, -Math.PI / 2, 0]), { shade: 0.1 }));
      for (const z of [-0.78, 0.78]) parts.push(coat(YELLOW, put(drum(0.13, 0.46, 8), [x, 0.23, z], [0, 0, Math.PI / 2]), { shade: 0 }));
      for (const z of [-0.4, 0, 0.4]) parts.push(coat(0x8a93a5, put(drum(0.075, 0.45, 8), [x, 0.15, z], [0, 0, Math.PI / 2]), { shade: 0 }));
      // Treads.
      for (let i = 0; i < 9; i++) for (const y of [0.468, -0.004]) parts.push(coat(0x11131a, put(block(0.42, 0.03, 0.09, 0.008), [x, y, -0.8 + i * 0.2]), { shade: 0 }));
      return parts;
    }),
    coat(0x3a3f4e, put(block(0.8, 0.22, 1.2, 0.04), [0, 0.36, 0])),
    coat(0x4d5464, put(drum(0.4, 0.12, 14), [0, 0.5, 0]), { shade: 0.1 }),
  ]);
}

/** The house: engine, counterweight, and an open cab with the driver asleep in it. Its front is +z. */
export function diggerHouse(): Geometry {
  const cab = -0.32;
  const pillars: Geometry[] = both((s) => [
    coat(YELLOW, pipe([[cab + s * 0.36, 0.5, 0.3], [cab + s * 0.35, 0.95, 0.32], [cab + s * 0.33, 1.42, 0.14]], 0.032, 4)),
    coat(YELLOW, pipe([[cab + s * 0.36, 0.5, -0.5], [cab + s * 0.33, 1.42, -0.48]], 0.036, 4)),
  ]);
  return weld([
    coat(YELLOW, put(block(1.5, 0.42, 1.7, 0.07), [0, 0.3, -0.12]), { shade: 0.3 }),
    coat(DARK, put(block(1.42, 0.1, 1.6, 0.03), [0, 0.07, -0.1])),
    // Engine hood with a grille and an exhaust.
    coat(YELLOW, put(block(0.7, 0.42, 1.0, 0.08, [0.92, 0.9]), [0.38, 0.7, -0.42]), { shade: 0.15 }),
    ...[0, 1, 2, 3].map((i) => coat(DARK, put(block(0.012, 0.03, 0.6, 0.004), [0.722 - i * 0.006, 0.6 + i * 0.065, -0.42]), { shade: 0 })),
    coat(0x4d5464, pipe([[0.5, 0.88, -0.6], [0.5, 1.22, -0.6], [0.5, 1.3, -0.68]], 0.045, 7)),
    // Counterweight, striped.
    coat(DARK, put(block(1.52, 0.5, 0.28, 0.08), [0, 0.36, -1.02])),
    ...stripes(1.3, 0.16, 0.3, -1.162, YELLOW, 0.22),
    // The cab.
    ...pillars,
    coat(YELLOW, put(block(0.86, 0.09, 0.82, 0.03), [cab, 1.46, -0.15]), { shade: 0.1 }),
    coat(YELLOW, put(block(0.78, 0.34, 0.04, 0.015), [cab, 0.64, 0.3]), { shade: 0.1 }),
    coat(GLASS, put(block(0.7, 0.34, 0.012, 0.004), [cab, 1.24, -0.49]), { shade: 0.1, top: 0xe2f7ff }),
    coat(DARK, put(block(0.44, 0.1, 0.4, 0.03), [cab, 0.62, -0.14])),
    coat(DARK, put(block(0.44, 0.55, 0.1, 0.03), [cab, 0.9, -0.36], [-0.12, 0, 0])),
    ...both((s) => coat(DARK, pipe([[cab + s * 0.2, 0.52, 0.14], [cab + s * 0.18, 0.82, 0.1]], 0.015, 5), { shade: 0 })),
    // Beacon and work lights on the roof.
    coat(ORANGE, put(egg(0.075, 0.085, 0.075), [cab, 1.55, -0.3]), { smooth: true, shade: 0 }),
    ...both((s) => coat(0xfff3c4, put(drum(0.055, 0.05, 8), [cab + s * 0.28, 1.53, 0.24], [Math.PI / 2, 0, 0]), { shade: 0 })),
    ...napper(cab),
    // The boom's bracket.
    ...both((s) => coat(0x4d5464, put(block(0.07, 0.34, 0.3, 0.03), [0.4 + s * 0.17, 0.52, 0.62]))),
  ]);
}

/** The driver: arms folded, hard hat over the eyes, out cold. */
function napper(x: number): Geometry[] {
  return [
    coat(0xff7a1a, loft([[x, 0.68, -0.14, 0.15, 0.12], [x, 0.85, -0.17, 0.17, 0.13], [x, 1.0, -0.18, 0.12, 0.09]], 8)),
    ...both((s) => coat(0xffffff, put(block(0.035, 0.28, 0.02, 0.006), [x + s * 0.085, 0.86, -0.045], [0.05, 0, 0]), { shade: 0 })),
    coat(0xff7a1a, pipe([[x - 0.17, 0.92, -0.14], [x - 0.15, 0.82, 0.0], [x + 0.1, 0.85, 0.03]], 0.045, 6)),
    coat(0xff7a1a, pipe([[x + 0.17, 0.92, -0.14], [x + 0.15, 0.8, 0.0], [x - 0.08, 0.82, 0.04]], 0.045, 6)),
    ...both((s) => coat(0x35507a, pipe([[x + s * 0.09, 0.69, -0.1], [x + s * 0.11, 0.7, 0.18], [x + s * 0.11, 0.5, 0.24]], 0.06, 6))),
    coat(SKIN, put(egg(0.105, 0.115, 0.105), [x + 0.03, 1.1, -0.13], [0.35, 0, -0.25]), { smooth: true }),
    coat(0xe98f72, put(egg(0.028, 0.026, 0.03), [x + 0.035, 1.08, -0.02]), { smooth: true, shade: 0 }),
    coat(0x5a1420, put(egg(0.026, 0.034, 0.015), [x + 0.02, 1.02, -0.045]), { smooth: true, shade: 0 }),
    ...hardHat([x + 0.045, 1.155, -0.11], [0.5, 0, -0.25], 0xffffff),
  ];
}

/** A hard hat, its peak towards +z, sat at `position`. */
function hardHat(position: Triple, turn: Triple, color: number): Geometry[] {
  return [
    coat(color, put(new THREE.SphereGeometry(0.13, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), position, turn), { smooth: true, shade: 0.15 }),
    coat(color, put(put(drum(0.15, 0.016, 12), [0, 0, 0.025]), position, turn), { shade: 0 }),
    coat(color, put(put(block(0.035, 0.03, 0.22, 0.01), [0, 0.125, 0]), position, turn), { shade: 0 }),
  ];
}

/** The boom, a gooseneck 2.3 m long down +z, with its ram. */
export function diggerBoom(): Geometry {
  const side: Array<[number, number]> = [[-0.12, -0.1], [0.9, 0.2], [2.3, -0.13], [2.4, 0], [2.3, 0.13], [1.0, 0.52], [0.7, 0.5], [-0.12, 0.14]];
  return weld([
    coat(YELLOW, put(slab(side, 0.2), [0, 0, 0], [0, -Math.PI / 2, 0]), { shade: 0.15 }),
    coat(DARK, put(drum(0.1, 0.28, 10), [0, 0, 0], [0, 0, Math.PI / 2]), { shade: 0 }),
    coat(DARK, put(drum(0.09, 0.26, 10), [0, 0, 2.3], [0, 0, Math.PI / 2]), { shade: 0 }),
    coat(0x4d5464, pipe([[0, 0.55, 0.85], [0, 0.4, 1.55]], 0.06, 7), { shade: 0 }),
    coat(0xe3e8ef, pipe([[0, 0.4, 1.55], [0, 0.22, 2.3]], 0.03, 6), { shade: 0 }),
    ...both((s) => coat(0x15151c, put(slab([[0.75, 0.24], [1.35, 0.14], [1.35, 0.24], [0.75, 0.36]], 0.006), [s * 0.103, 0, 0], [0, -Math.PI / 2, 0]), { shade: 0 })),
  ]);
}

/** The stick, 1.5 m down +z. */
export function diggerStick(): Geometry {
  const side: Array<[number, number]> = [[-0.3, 0.1], [-0.28, 0.24], [0.15, 0.17], [1.5, 0.08], [1.56, 0], [1.5, -0.08], [0, -0.13]];
  return weld([
    coat(YELLOW, put(slab(side, 0.15), [0, 0, 0], [0, -Math.PI / 2, 0]), { shade: 0.15 }),
    coat(0x4d5464, pipe([[0, 0.22, 0.1], [0, 0.22, 0.75]], 0.045, 7), { shade: 0 }),
    coat(0xe3e8ef, pipe([[0, 0.22, 0.75], [0, 0.13, 1.3]], 0.024, 6), { shade: 0 }),
    coat(DARK, put(drum(0.065, 0.24, 9), [0, 0, 1.5], [0, 0, Math.PI / 2]), { shade: 0 }),
  ]);
}

/** The bucket: a scoop with teeth, curling under. */
export function diggerBucket(): Geometry {
  const scoop: Array<[number, number]> = [[-0.08, 0.08], [0.1, 0.1], [0.34, -0.06], [0.42, -0.3], [0.3, -0.27], [0.24, -0.1], [0.08, -0.02], [0.0, -0.12], [0.02, -0.34], [-0.08, -0.36], [-0.14, -0.12]];
  return weld([
    coat(0x3a3f4e, put(slab(scoop, 0.52), [0, 0, 0], [0, -Math.PI / 2, 0])),
    ...both((s) => coat(0x4d5464, put(slab([[-0.1, 0.06], [0.1, 0.08], [0.33, -0.07], [0.4, -0.28], [0.0, -0.34], [-0.12, -0.12]], 0.03), [s * 0.265, 0, 0], [0, -Math.PI / 2, 0]))),
    ...[-0.2, -0.07, 0.07, 0.2].map((x) => coat(0xdfe4ec, put(spike(0.04, 0.13, 4), [x, -0.38, 0.38], [Math.PI + 0.3, 0, 0]), { shade: 0 })),
    coat(0x7a5a3a, put(egg(0.22, 0.09, 0.15), [0, -0.16, 0.12])),
  ]);
}

// ---------------------------------------------------------------- the crew, on the verge

/** A worker, facing +z, 1.6 m or so, without the arm that moves. 0 leans on a shovel, 1 has the paddle. */
export function workerShape(kind: number): Geometry {
  const vest = kind ? 0xc8f03c : 0xff7a1a;
  const parts: Geometry[] = [
    ...both((s) => coat(0x35507a, loft([[s * 0.1, 0.08, 0, 0.075], [s * 0.1, 0.4, 0.01, 0.08], [s * 0.085, 0.78, 0, 0.105]], 8))),
    ...both((s) => coat(0x6b4326, put(egg(0.08, 0.065, 0.14), [s * 0.1, 0.06, 0.04]))),
    // A belly, a hi-vis vest over it, and two bright bands.
    coat(vest, loft([[0, 0.72, 0, 0.17, 0.15], [0, 0.88, 0.03, 0.225, 0.22], [0, 1.05, 0.02, 0.22, 0.18], [0, 1.24, 0, 0.17, 0.12], [0, 1.3, 0, 0.08, 0.07]], 10)),
    coat(0xf4f7fb, loft([[0, 0.9, 0.03, 0.231, 0.225], [0, 0.945, 0.029, 0.231, 0.22]], 10), { shade: 0 }),
    ...both((s) => coat(0xf4f7fb, pipe([[s * 0.1, 0.93, 0.235], [s * 0.1, 1.08, 0.18], [s * 0.095, 1.25, 0.09]], 0.018, 4), { shade: 0 })),
    coat(SKIN, put(egg(0.125, 0.135, 0.125), [0, 1.42, 0.01]), { smooth: true }),
    coat(0xe98f72, put(egg(0.036, 0.034, 0.04), [0, 1.41, 0.135]), { smooth: true, shade: 0 }),
    ...both((s) => eye(s * 0.048, 1.45, 0.105, 0.03, 1)),
    ...both((s) => coat(0x5a3a22, put(egg(0.05, 0.02, 0.025), [s * 0.04, 1.375, 0.125], [0, 0, s * -0.3]), { shade: 0 })),
    ...hardHat([0, 1.49, 0.01], [0, 0, 0], kind ? 0xffffff : YELLOW),
  ];
  const sleeve = (points: Triple[]): Geometry[] => [coat(kind ? 0x3f6db5 : 0xd7503a, pipe(points, 0.05, 7)), coat(SKIN, put(egg(0.05), points[points.length - 1]!), { smooth: true })];
  if (kind === 0) {
    // Both hands on the shovel, chin nearly on it too.
    parts.push(...sleeve([[-0.18, 1.2, 0], [-0.2, 1.02, 0.18], [-0.02, 1.1, 0.33]]), ...sleeve([[0.18, 1.2, 0], [0.2, 1.05, 0.2], [0.02, 1.15, 0.34]]));
    parts.push(coat(0xb57c42, pipe([[0, 0.25, 0.4], [0, 1.16, 0.34]], 0.018, 6)), coat(STEEL, put(slab([[-0.1, 0.12], [0.1, 0.12], [0.1, -0.06], [0, -0.16], [-0.1, -0.06]], 0.02), [0, 0.16, 0.405], [-0.06, 0, 0])), coat(DARK, pipe([[-0.07, 1.17, 0.34], [0.07, 1.17, 0.34]], 0.02, 5), { shade: 0 }));
  } else {
    // A mug of tea in the free hand.
    parts.push(...sleeve([[-0.18, 1.2, 0], [-0.24, 1.0, 0.08], [-0.14, 1.06, 0.3]]), coat(WHITE, put(drum(0.045, 0.09, 9), [-0.14, 1.1, 0.35]), { shade: 0.1 }), coat(0x7a4a26, put(drum(0.038, 0.004, 9), [-0.14, 1.146, 0.35]), { shade: 0 }));
  }
  return weld(parts);
}

/** The other arm of the one with the paddle, hanging from the shoulder: it waves STOP one way and FASTER the other. */
export function paddleShape(): Geometry {
  return weld([
    coat(0x3f6db5, pipe([[0, 0, 0], [0.12, -0.1, 0.12], [0.16, 0.02, 0.28]], 0.05, 7)),
    coat(SKIN, put(egg(0.05), [0.16, 0.03, 0.3]), { smooth: true }),
    coat(0xb57c42, pipe([[0.16, -0.2, 0.31], [0.16, 0.62, 0.31]], 0.016, 5)),
    ...both((s) => [
      coat(WHITE, put(drum(0.25, 0.012, 8), [0.16, 0.8, 0.31 + s * 0.008], [Math.PI / 2, Math.PI / 8, 0]), { shade: 0 }),
      coat(s > 0 ? WHITE : ORANGE, put(octagonLabel(s > 0 ? 'stop' : 'slow', 0.46), [0.16, 0.8, 0.31 + s * 0.016], [0, s > 0 ? 0 : Math.PI, 0])),
    ]),
  ]);
}

/** A panel of orange safety netting on two stakes, `length` along z. */
export function nettingShape(length: number): Geometry {
  const parts: Geometry[] = both((s) => coat(0x8a5a2b, put(block(0.05, 1.15, 0.05, 0.012), [0, 0.56, (s * length) / 2])));
  const sag = (t: number): number => -0.05 * 4 * t * (1 - t);
  const across = 6;
  for (let i = 0; i < 6; i++) {
    const y = 0.18 + i * 0.16;
    const points: Triple[] = [];
    for (let k = 0; k <= across; k++) points.push([0, y + sag(k / across), (k / across - 0.5) * length]);
    parts.push(coat(ORANGE, pipe(points, i === 0 || i === 5 ? 0.02 : 0.012, 4), { shade: 0 }));
  }
  for (let k = 1; k < across * 2; k++) {
    const t = k / (across * 2);
    parts.push(coat(ORANGE, pipe([[0, 0.18 + sag(t), (t - 0.5) * length], [0, 0.98 + sag(t), (t - 0.5) * length]], 0.012, 4), { shade: 0 }));
  }
  return weld(parts);
}
