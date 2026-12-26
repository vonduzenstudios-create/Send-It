/**
 * The second batch of wheels (December 2026). Same rules as wheels.ts: real
 * size, spinning around X, `r` in radius and `w` wide, +X the outer face, and
 * the edge of the tyre exactly at `r`.
 */
import type { PartId } from '../../core/contracts';
import { HALF_PI, TAU, Sketch, brass, cloth, glaze, matte, metal, paint, plastic, rubber, shade, steel, wood } from './sketch';
import type { Look, V3 } from './sketch';

type Draw = (k: Sketch, r: number, w: number) => void;

const around = (count: number, start = 0): number[] => Array.from({ length: count }, (_, i) => start + (i / count) * TAU);
/** Something drawn at the top of the wheel, then turned to `angle`. */
const atAngle = (k: Sketch, angle: number, draw: () => void): void => void k.at([0, 0, 0], [angle, 0, 0], draw);
/** Text on the outer face, reading the right way up at the top. */
const faceText = (k: Sketch, look: Look, words: string, size: number, x: number, angle: number, radius: number): void =>
  atAngle(k, angle, () => void k.text(look, words, size, 0.004, [x, radius, 0], [0, HALF_PI, 0], 0.2));

function hub(k: Sketch, radius: number, length: number, look: Look = metal()): void {
  k.cylX(look, radius, radius * 1.15, length, undefined, 12);
  k.cylX(shade(look, 0.8), radius * 0.55, radius * 0.6, length + radius * 0.5, undefined, 6);
}

/** A pneumatic tyre: a fat ring with chevron lugs round the tread. */
function knobbly(k: Sketch, r: number, w: number, look: Look, lugs: number, lugDepth: number, wall = 0.42): void {
  const tube = Math.min(w / 2, r * wall);
  const body = r - lugDepth;
  k.ringX(look, body - tube, tube, undefined, { around: 36, section: 10, flat: w / 2 / tube });
  for (const a of around(lugs)) {
    atAngle(k, a, () => {
      for (const side of [-1, 1]) k.box(look, [w * 0.42, lugDepth * 2, w * 0.22], [side * w * 0.24, body, side * w * 0.05], [0, side * 0.55, 0], lugDepth * 0.4);
    });
  }
}

const wheelbarrowTyre: Draw = (k, r, w) => {
  knobbly(k, r, w, rubber(0x2b2c33), 18, 0.012);
  // A red pressed-steel rim with a ring of dimples, and a fat greasy bearing.
  const red = paint(0xd93434);
  const rim = r * 0.55;
  k.turnX(red, [[0, -w * 0.3], [rim, -w * 0.4], [rim * 1.05, -w * 0.45], [rim * 1.05, w * 0.45], [rim, w * 0.4], [rim * 0.3, w * 0.3], [0, w * 0.3]], undefined, 24);
  for (const a of around(6, 0.3)) atAngle(k, a, () => void k.cylX(shade(red, 0.7), 0.018, 0.018, 0.006, [w * 0.31, rim * 0.6, 0], 8));
  hub(k, 0.028, w * 1.4, steel());
  atAngle(k, 1.2, () => void k.cyl(brass(), 0.004, 0.005, 0.02, [w * 0.25, rim * 1.02, 0], undefined, 6));
};

const tractorTyre: Draw = (k, r, w) => {
  const black = rubber(0x24252b);
  const body = r - 0.045;
  const tube = w / 2;
  k.ringX(black, body - tube * 0.9, tube * 0.9, undefined, { around: 40, section: 10, flat: 1.1 });
  // Huge chevron bars, the kind that throw mud at whoever is behind.
  for (const a of around(16)) {
    atAngle(k, a, () => {
      for (const side of [-1, 1]) k.box(black, [w * 0.55, 0.09, 0.07], [side * w * 0.22, body + 0.0, side * 0.05], [0, side * 0.75, 0], 0.012);
    });
  }
  // Yellow dished rim, wheel nuts and a mud cake.
  const yellow = paint(0xf2b705);
  const rim = r * 0.5;
  k.turnX(yellow, [[0, -w * 0.35], [rim, -w * 0.45], [rim * 1.04, -w * 0.48], [rim * 1.04, w * 0.48], [rim, w * 0.42], [rim * 0.5, w * 0.2], [0, w * 0.2]], undefined, 28);
  for (const a of around(8)) atAngle(k, a, () => void k.cylX(steel(0x6c6f78), 0.016, 0.016, 0.03, [w * 0.22, rim * 0.35, 0], 6));
  k.cylX(shade(yellow, 0.75), rim * 0.22, rim * 0.22, w * 0.5, undefined, 14);
  for (const [a, s] of [[0.4, 0.09], [2.3, 0.06], [4.1, 0.08]] as const) atAngle(k, a, () => void k.ball(matte(0x6b4a2b), s, [w * 0.38, body - tube * 0.6, 0], [0.25, 1, 1.3]));
  faceText(k, paint(0xf2f2f2), 'BIG', 0.06, w * 0.5, Math.PI, body - tube * 0.9);
};

const spareTyre: Draw = (k, r, w) => {
  const black = rubber(0x2a2b31);
  const tube = w * 0.42;
  k.ringX(black, r - tube, tube, undefined, { around: 36, section: 10, flat: w / 2 / tube });
  for (const x of [-0.25, 0, 0.25]) k.ringX(rubber(0x1a1b20), r - 0.002, 0.004, [x * w, 0, 0], { around: 36, section: 4 });
  // A plain steel wheel, painted the colour of a spare.
  const rim = r - tube * 1.6;
  const steelRim = paint(0xc7cbd1);
  k.turnX(steelRim, [[0, -w * 0.2], [rim, -w * 0.42], [rim * 1.06, -w * 0.45], [rim * 1.06, w * 0.45], [rim, w * 0.42], [rim * 0.75, w * 0.1], [rim * 0.4, w * 0.3], [0, w * 0.3]], undefined, 30);
  for (const a of around(6)) atAngle(k, a, () => void k.cylX(matte(0x40444c), rim * 0.16, rim * 0.16, 0.006, [w * 0.2, rim * 0.62, 0], 10));
  for (const a of around(5, 0.6)) atAngle(k, a, () => void k.cylX(steel(), 0.01, 0.012, 0.03, [w * 0.3, rim * 0.25, 0], 6));
  faceText(k, paint(0xffd23f), 'SPARE', 0.04, w * 0.5, 0, r - tube);
  faceText(k, paint(0xffd23f), 'MAX 50', 0.03, w * 0.5, Math.PI, r - tube);
};

const manholeCover: Draw = (k, r, w) => {
  const iron = steel(0x4e4b48);
  k.cylX(iron, r, r, w * 0.8, undefined, 36);
  // A raised diamond grid on both faces, a ring of rust and the name of a town.
  for (const side of [-1, 1]) {
    const x = side * w * 0.42;
    k.ringX(shade(iron, 1.2), r * 0.95, 0.012, [x, 0, 0], { around: 36, section: 4, flat: 0.8 });
    for (const t of [-0.6, -0.3, 0, 0.3, 0.6]) {
      for (const turn of [0.78, -0.78]) {
        k.at([x, 0, 0], [turn, 0, 0], () => void k.box(shade(iron, 1.15), [0.016, 0.014, Math.sqrt(1 - t * t) * r * 1.7], [0, t * r, 0], undefined, 0.003));
      }
    }
    k.cylX(matte(0x9a5a2e), r * 0.25, r * 0.25, w * 0.82, [0, r * 0.45, r * 0.2], 10);
    for (const y of [-0.55, 0.55]) k.cylX(matte(0x1a1a1a), 0.02, 0.02, w * 0.85, [0, y * r * 0.0, y * r], 8);
  }
  faceText(k, paint(0xbfb8ad), 'SEWER', 0.05, w * 0.45, 0, r * 0.75);
  hub(k, 0.03, w * 1.3);
};

const frisbee: Draw = (k, r, w) => {
  const orange = plastic(0xff7a1a);
  k.turnX(orange, [[0, w * 0.5], [r * 0.85, w * 0.48], [r * 0.98, w * 0.3], [r, 0], [r * 0.98, -w * 0.4], [r * 0.93, -w * 0.5], [r * 0.9, -w * 0.15], [r * 0.82, w * 0.3], [0, w * 0.3]], undefined, 32);
  for (const t of [0.4, 0.6]) k.ringX(shade(orange, 1.25), r * t, 0.003, [w * 0.5, 0, 0], { around: 28, section: 4 });
  faceText(k, plastic(0xffffff), 'WHAM', 0.04, w * 0.52, 0, r * 0.15);
  hub(k, 0.016, w * 1.8, plastic(0xffffff));
};

const hoseReel: Draw = (k, r, w) => {
  const half = w / 2;
  const reel = plastic(0x3d6fb6);
  // Two flanges and a drum, with the hose wound round it in loose rows.
  for (const x of [-1, 1]) k.cylX(reel, r, r, 0.018, [x * (half - 0.009), 0, 0], 28);
  for (const x of [-1, 1]) for (const a of around(6)) atAngle(k, a, () => void k.box(shade(reel, 1.2), [0.01, r * 0.75, 0.03], [x * (half + 0.001), r * 0.45, 0], undefined, 0.003));
  k.cylX(shade(reel, 0.7), r * 0.35, r * 0.35, w - 0.03, undefined, 18);
  const hose = plastic(0x3fae4a);
  const rows = 5;
  const tube = Math.min((w - 0.04) / rows / 2, 0.014);
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < rows; i++) {
      const x = -half + 0.02 + tube + i * tube * 2;
      k.ringX(shade(hose, 1 - layer * 0.08), r * 0.35 + tube + layer * tube * 1.8, tube, [x, 0, 0], { around: 24, section: 5 });
    }
  }
  // The nozzle end flopping out, and the crank on the outer face.
  k.tube(hose, [[0, r * 0.47, 0], [half * 0.3, r * 0.6, 0.08], [half * 0.5, r * 0.85, 0.05]], tube, { segments: 8, sides: 5 });
  k.cyl(plastic(0xffc531), 0.016, 0.02, 0.06, [half * 0.5, r * 0.9, 0.05], undefined, 8);
  k.box(plastic(0xffc531), [0.02, r * 0.5, 0.03], [half + 0.012, r * 0.22, 0], undefined, 0.006);
  k.cylX(plastic(0xffc531), 0.016, 0.016, 0.02, [half + 0.022, r * 0.45, 0], 8);
  hub(k, 0.03, w + 0.02, plastic(0xffc531));
};

const steeringWheel: Draw = (k, r, w) => {
  const grip = { ...rubber(0x2a2522), rough: 0.6 };
  const tube = w / 2;
  k.ringX(grip, r - tube, tube, undefined, { around: 36, section: 10 });
  // Stitched leather, three spokes and a horn button.
  for (const a of around(24)) atAngle(k, a, () => void k.box(cloth(0xd9c08a), [0.004, 0.004, 0.01], [tube * 0.95, r - tube, 0], undefined, 0));
  for (const a of [0, TAU / 3, (2 * TAU) / 3]) atAngle(k, a + Math.PI, () => void k.box(steel(0x8b929d), [w * 0.6, r - tube - 0.04, 0.045], [0, (r - tube) / 2 + 0.02, 0], undefined, 0.01));
  k.cylX(rubber(0x1f1c1a), 0.07, 0.07, w * 0.9, undefined, 18);
  k.cylX(brass(), 0.035, 0.035, w, [0.003, 0, 0], 14);
  faceText(k, rubber(0x1f1c1a), 'HONK', 0.018, w * 0.52, 0, -0.008);
};

const wheelieBinWheel: Draw = (k, r, w) => {
  const tyre = rubber(0x26272d);
  k.turnX(tyre, [[r * 0.7, -w / 2], [r * 0.95, -w / 2], [r, -w * 0.35], [r, w * 0.35], [r * 0.95, w / 2], [r * 0.7, w / 2]], undefined, 24);
  const grey = plastic(0x8a8f98);
  k.turnX(grey, [[0, -w * 0.4], [r * 0.72, -w * 0.45], [r * 0.72, w * 0.45], [r * 0.3, w * 0.2], [0, w * 0.2]], undefined, 20);
  for (const a of around(5)) atAngle(k, a, () => void k.box(shade(grey, 0.75), [w * 0.15, r * 0.35, 0.012], [w * 0.28, r * 0.45, 0], undefined, 0.002));
  hub(k, 0.016, w * 1.2, steel());
};

const cableDrum: Draw = (k, r, w) => {
  const half = w / 2;
  const ply = wood(0xc99a5e, 0.6);
  for (const x of [-1, 1]) {
    k.cylX(ply, r, r, 0.03, [x * (half - 0.015), 0, 0], 26);
    // Boards across each flange, and a stencil.
    for (const y of [-0.5, 0, 0.5]) k.box(wood(0xb5864d, 0.6), [0.008, 0.006, r * 1.6], [x * (half + 0.001), y * r, 0], undefined, 0);
    for (const a of around(8, 0.2)) atAngle(k, a, () => void k.cylX(steel(0x6c6f78), 0.008, 0.008, 0.035, [x * (half - 0.015), r * 0.8, 0], 6));
  }
  faceText(k, matte(0x2d2a28), 'CABLE CO', 0.04, half + 0.002, 0, r * 0.55);
  // Black cable wound on the drum, with a loose end.
  k.cylX(wood(0x9d6f3e), r * 0.4, r * 0.4, w - 0.06, undefined, 18);
  const coil = matte(0x222327);
  for (let i = 0; i < 6; i++) k.ringX(shade(coil, 1 + (i % 2) * 0.15), r * 0.58, r * 0.17, [-half + 0.06 + i * ((w - 0.12) / 5), 0, 0], { around: 24, section: 6, flat: (w - 0.06) / 6 / 2 / (r * 0.17) });
  k.tube(coil, [[0, r * 0.75, 0], [half * 0.3, r * 0.82, 0.1], [half * 0.6, r * 0.9, 0.12]], 0.015, { segments: 8, sides: 5 });
  hub(k, 0.035, w + 0.02, steel());
};

const hulaHoop: Draw = (k, r, w) => {
  const tube = w / 2;
  const ring = r - tube;
  const colours = [0xff4d9d, 0xffd84a, 0x38c8f5, 0x4fdc8c];
  // Stripes: short arcs of ring in turn.
  around(16).forEach((a, i) => {
    const arc: V3[] = Array.from({ length: 5 }, (_, j) => {
      const b = a + (j / 4) * (TAU / 16);
      return [0, Math.cos(b) * ring, Math.sin(b) * ring];
    });
    k.tube(plastic(colours[i % colours.length]!), arc, tube, { segments: 6, sides: 8 });
  });
  // Tape and string to hang it on an axle: it was never meant for this.
  for (const a of around(4, 0.4)) atAngle(k, a, () => void k.box(cloth(0xe9d6a6), [0.006, ring, 0.006], [0, ring / 2, 0], undefined, 0));
  for (const a of around(4, 0.4)) atAngle(k, a, () => void k.box(plastic(0xc0c4ca), [w * 1.05, 0.03, 0.03], [0, ring, 0], undefined, 0.004));
  k.cylX(glaze(0xffffff), 0.03, 0.03, 0.03, undefined, 12);
  hub(k, 0.018, 0.04);
};

export const MORE_WHEEL_ART: Record<PartId, Draw> = {
  'wheelbarrow-tyre': wheelbarrowTyre,
  'tractor-tyre': tractorTyre,
  'spare-tyre': spareTyre,
  'manhole-cover': manholeCover,
  frisbee,
  'hose-reel': hoseReel,
  'steering-wheel': steeringWheel,
  'wheelie-bin-wheel': wheelieBinWheel,
  'cable-drum': cableDrum,
  'hula-hoop': hulaHoop,
};
