/**
 * The wheels, drawn at real size, spinning around X: `r` in radius and `w`
 * wide. +X is the outer face (left-hand wheels are turned round to match).
 * The tyre's edge must stay at `r`, or the wheel would float or sink.
 */
import type { PartId } from '../../core/contracts';
import { HALF_PI, TAU, Sketch, brass, cloth, glaze, matte, metal, paint, plastic, rubber, shade, steel, wood } from './sketch';
import type { Look, V2, V3 } from './sketch';
import { MORE_WHEEL_ART } from './more-wheels';

const CREAM = 0xfff3da;

type Draw = (k: Sketch, r: number, w: number) => void;

/** `count` angles round the wheel. */
const around = (count: number, start = 0): number[] => Array.from({ length: count }, (_, i) => start + (i / count) * TAU);
/** A point at `radius` and `angle`, `x` out from the middle. */
const polar = (radius: number, angle: number, x = 0): V3 => [x, Math.cos(angle) * radius, Math.sin(angle) * radius];

/** Hub nut and cap, for wheels that would otherwise have nothing in the middle. */
function hub(k: Sketch, radius: number, length: number, look: Look = metal()): void {
  k.cylX(look, radius, radius * 1.15, length, undefined, 12);
  k.cylX(shade(look, 0.8), radius * 0.55, radius * 0.6, length + radius * 0.5, undefined, 6);
}

/** A turn of rope round an inflated tube's cross-section, `y` out from the middle. */
function lash(k: Sketch, y: number, z: number, tube: number, w: number): void {
  const loop = around(12).map((a): V3 => [Math.cos(a) * (w / 2 + 0.004), y + Math.sin(a) * (tube + 0.002), z]);
  k.tube(cloth(0xe9d6a6), loop, 0.007, { closed: true, segments: 16, sides: 5 });
}

const bikeTire: Draw = (k, r, w) => {
  const tyre = w / 2;
  k.ringX(rubber(0x26272d), r - tyre, tyre * 0.97, undefined, { around: 36, section: 8 });
  for (const x of [-1, 1]) k.ringX(rubber(0xc99a63), r - tyre * 1.35, tyre * 0.42, [x * tyre * 0.62, 0, 0], { around: 36, section: 5 });
  for (const a of around(36)) k.at([0, 0, 0], [a, 0, 0], () => void k.box(rubber(0x1b1c21), [w * 0.5, 0.008, 0.022], [0, r - 0.004, 0], undefined, 0));
  const rim = r - w * 1.12;
  k.ringX(metal(), rim, w * 0.24, undefined, { around: 36, section: 6, flat: 1.5 });
  // Laced spokes, crossing, to a flanged hub.
  around(20).forEach((a, i) => {
    const flange = i % 2 ? 1 : -1;
    const lean = i % 4 < 2 ? 0.75 : -0.75;
    k.rod(metal(0xe6ebf2), polar(0.03, a + lean, flange * w * 0.62), polar(rim, a, 0), 0.0045);
  });
  for (const x of [-1, 1]) k.cylX(metal(), 0.036, 0.036, 0.007, [x * w * 0.62, 0, 0], 14);
  k.cylX(metal(), 0.018, 0.018, w * 1.7, undefined, 10);
  k.cylX(steel(), 0.012, 0.012, w * 2, undefined, 6);
  for (const a of [0.7, 0.7 + Math.PI]) k.at([0, 0, 0], [a, 0, 0], () => void k.box(plastic(0xff8a1f), [0.014, 0.075, 0.03], [0, r * 0.58, 0]));
  k.at([0, 0, 0], [-0.4, 0, 0], () => void k.cyl(rubber(), 0.005, 0.006, 0.035, [0, rim - 0.022, 0], undefined, 6));
};

const pizzaPan: Draw = (k, r, w) => {
  const half = w / 2;
  const tin = steel(0x9aa1ab);
  k.turnX(tin, [[0, -half], [r * 0.9, -half], [r * 0.99, half * 0.6], [r, half * 0.8], [r, half], [r * 0.965, half], [r * 0.89, -half * 0.3], [0, -half * 0.3]], undefined, 32);
  // Still has its pizza in, less a slice.
  const missing = 0.62;
  const sector = (radius: number, steps = 22): V2[] => [[0, 0], ...Array.from({ length: steps + 1 }, (_, i): V2 => {
    const a = missing + (i / steps) * (TAU - missing);
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  })];
  const face: V3 = [0, HALF_PI, 0];
  k.slab(matte(0xd99a4e), sector(r * 0.87), half * 1.4, [half * 0.35, 0, 0], face, 0.003);
  k.slab(matte(0xc93a22), sector(r * 0.77), half * 1.5, [half * 0.5, 0, 0], face, 0);
  k.slab(glaze(0xffcf4d), sector(r * 0.735), half * 1.6, [half * 0.65, 0, 0], face, 0.002);
  const x = half * 1.5;
  for (const [a, d] of [[1.0, 0.5], [1.7, 0.27], [2.0, 0.6], [2.9, 0.45], [3.6, 0.62], [4.0, 0.25], [4.5, 0.52], [5.3, 0.6], [5.75, 0.32]] as const) {
    k.cylX(glaze(0xc2321f), r * 0.095, r * 0.1, 0.005, [x, -Math.sin(a) * -d * r, -Math.cos(a) * d * r], 10);
  }
  for (const [a, d] of [[1.35, 0.42], [2.45, 0.3], [3.2, 0.64], [4.25, 0.66], [4.9, 0.33], [5.55, 0.5]] as const) k.box(matte(0x3f9a45), [0.005, r * 0.045, r * 0.13], [x, Math.sin(a) * d * r, -Math.cos(a) * d * r], [a * 3, 0, 0], 0);
  hub(k, 0.022, w * 1.9);
};

const toiletSeat: Draw = (k, r, w) => {
  const china = glaze(0xfdfcf7);
  // An egg-shaped ring: r tall and a little narrower across, which is what makes it lollop.
  const narrow = 0.88;
  const oval = (radius: number, x: number): V3[] => around(32).map((a) => {
    // The hole sits low, leaving the broad shelf the hinges bolt to.
    const drop = radius < r * 0.85 ? r * 0.11 : 0;
    return [x, Math.cos(a) * radius - drop, Math.sin(a) * radius * narrow];
  });
  const half = w / 2;
  k.loft(china, [oval(r * 0.93, -half), oval(r * 0.985, -half * 0.8), oval(r, -half * 0.1), oval(r * 0.97, half * 0.55), oval(r * 0.88, half * 0.95), oval(r * 0.74, half * 0.95), oval(r * 0.66, half * 0.6), oval(r * 0.62, half * 0.1), oval(r * 0.61, -half * 0.8), oval(r * 0.65, -half)], { loop: true });
  // Bumpers on the back, hinges at the top, and a plank to bolt it on by.
  for (const a of [0.9, 2.2, -0.9, -2.2]) k.box(rubber(0x8a8f98), [0.012, 0.03, 0.018], [-half, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8 * narrow]);
  k.box(wood(0xb98148), [half * 0.9, r * 1.42, r * 0.24], [-half * 0.35, 0, 0]);
  const chrome = metal();
  for (const z of [-0.3, 0.3]) {
    k.cyl(chrome, 0.013, 0.013, 0.045, [half * 0.95, r * 0.77, z * r], [HALF_PI, 0, 0], 10);
    k.box(chrome, [half * 0.5, r * 0.2, 0.024], [half * 0.85, r * 0.68, z * r], undefined, 0.005);
  }
  for (const y of [-0.5, 0.5]) k.cylX(steel(), 0.01, 0.01, 0.012, [half * 0.12, y * r, 0], 6);
  hub(k, 0.028, w * 1.15);
};

/** A chunky moulded toy wheel: fat grooved tyre, dished bright rim. The three sizes differ in rim and tread. */
const toyWheel = (rim: Look, hubcap: Look, spokes: number, lugs: number): Draw => (k, r, w) => {
  const half = w / 2;
  const black = rubber(0x2e3038);
  const body = r - (lugs ? r * 0.055 : 0);
  k.turnX(black, [[r * 0.5, -half * 0.86], [r * 0.7, -half], [body * 0.93, -half * 0.94], [body, -half * 0.68], [body, half * 0.68], [body * 0.93, half * 0.94], [r * 0.7, half], [r * 0.6, half * 0.9], [r * 0.58, half * 0.3], [r * 0.5, half * 0.3], [r * 0.5, -half * 0.86]], undefined, 30);
  if (lugs) {
    // Mud tread: two staggered rows of blocks that wrap over the shoulder.
    for (const side of [-1, 1]) {
      for (const a of around(lugs, side > 0 ? Math.PI / lugs : 0)) {
        k.at([0, 0, 0], [a, 0, 0], () => {
          k.box(black, [half * 0.84, r * 0.09, r * 0.2], [side * half * 0.44, r * 0.953, 0], [0, side * 0.3, 0], r * 0.018);
          k.box(black, [half * 0.12, r * 0.16, r * 0.17], [side * half * 0.9, r * 0.84, side * r * 0.05], [0, 0, side * 0.12], 0);
        });
      }
    }
  } else {
    for (const x of [-0.36, 0, 0.36]) k.ringX(rubber(0x1a1b20), body - 0.0015, 0.0035, [x * w, 0, 0], { around: 30, section: 4 });
  }
  k.ringX(matte(0xf3f1ea), r * 0.755, r * 0.022, [half * 0.975, 0, 0], { around: 30, section: 5, flat: 0.6 });
  // Dished rim, a ring of spokes or bolts, and a shiny cap.
  k.turnX(rim, [[0, -half * 0.8], [r * 0.52, -half * 0.8], [r * 0.56, half * 0.3], [r * 0.6, half * 0.92], [r * 0.555, half * 0.98], [r * 0.5, half * 0.45], [r * 0.3, half * 0.3], [0, half * 0.3]], undefined, 26);
  for (const a of around(spokes)) {
    k.at([0, 0, 0], [a, 0, 0], () => {
      k.box(rim, [half * 0.3, r * 0.38, r * 0.13], [half * 0.42, r * 0.35, 0], [0, 0, 0], r * 0.03);
      k.cylX(shade(rim, 0.62), r * 0.028, r * 0.028, half * 0.2, [half * 0.46, r * 0.34, (r * TAU * 0.33) / spokes / 2], 6);
    });
  }
  k.turnX(hubcap, [[0, half * 0.2], [r * 0.21, half * 0.2], [r * 0.21, half * 0.68], [r * 0.18, half * 0.85], [r * 0.12, half * 0.96], [r * 0.05, half * 1.01], [0, half * 1.02]], undefined, 18);
};

const stopSign: Draw = (k, r, w) => {
  // Corners at the top, bottom and sides, where the physics has its lumps.
  const eight = (radius: number): V2[] => around(8).map((a) => [Math.cos(a) * radius, Math.sin(a) * radius]);
  const face: V3 = [0, HALF_PI, 0];
  k.slab(steel(0xa9b0ba), eight(r), w * 0.7, [-w * 0.15, 0, 0], face, 0.002);
  k.slab(paint(0xffffff), eight(r * 0.985), w * 0.4, [w * 0.27, 0, 0], face, 0.002);
  k.slab(paint(0xd22730), eight(r * 0.915), w * 0.4, [w * 0.36, 0, 0], face, 0.002);
  k.text(paint(0xffffff), 'STOP', r * 0.44, w * 0.3, [w * 0.6, 0, 0], [Math.PI / 8, HALF_PI, 0], 0.18);
  for (const y of [-0.72, 0.72]) k.at([0, 0, 0], [Math.PI / 8, 0, 0], () => void k.cylX(metal(), 0.014, 0.014, w * 1.2, [w * 0.2, y * r, 0], 6));
  // The post bracket on the back, and somebody's dent.
  k.at([0, 0, 0], [Math.PI / 8, 0, 0], () => void k.box(steel(0x7e858f), [0.014, r * 1.6, 0.05], [-w * 0.7, 0, 0]));
  hub(k, 0.024, w * 2.4);
};

const innerTube: Draw = (k, r, w) => {
  const tube = r * 0.32;
  const ring = r - tube;
  const flat = w / 2 / tube;
  const black = { ...rubber(0x32343d), rough: 0.5, gloss: 0.22 };
  k.ringX(black, ring, tube, undefined, { around: 32, section: 14, flat });
  // Moulding seams, a valve and two puncture patches.
  k.ringX(shade(black, 0.7), r - 0.002, 0.004, undefined, { around: 32, section: 4 });
  for (const a of around(16)) k.at([0, 0, 0], [a, 0, 0], () => void k.box(shade(black, 1.35), [0.004, tube * 0.9, 0.006], [w * 0.485, ring, 0], undefined, 0));
  k.at([0, 0, 0], [1.1, 0, 0], () => void k.box(rubber(0xe0503a), [0.008, 0.075, 0.06], [w * 0.49, ring, 0], [0.4, 0, 0]));
  k.at([0, 0, 0], [3.9, 0, 0], () => void k.box(rubber(0xf0b43c), [0.008, 0.05, 0.05], [w * 0.49, ring, 0], [-0.3, 0, 0]));
  k.at([0, 0, 0], [2.4, 0, 0], () => void k.cyl(brass(), 0.006, 0.008, 0.05, [0, ring - tube - 0.018, 0], undefined, 8));
  // Two sticks lashed across with rope.
  for (const [turn, x] of [[0, -0.012], [HALF_PI, 0.012]] as const) {
    k.at([0, 0, 0], [turn + 0.4, 0, 0], () => {
      k.box(wood(0xb27a42), [0.024, ring * 2 + 0.03, 0.044], [x, 0, 0]);
      for (const end of [-1, 1]) for (const step of [-0.013, 0.004, 0.021]) lash(k, end * ring, step, tube, w);
    });
  }
  hub(k, 0.026, w * 0.7);
};

const poolDonut: Draw = (k, r, w) => {
  const tube = w / 2;
  const ring = r - tube;
  const dough = plastic(0xe9ae6b);
  k.ringX(dough, ring, tube, undefined, { around: 36, section: 16 });
  // Icing: hugs the outer face, with drips of different lengths round both edges.
  const steps = 48;
  const icing: V3[][] = around(steps).map((a) => {
    const drip = 0.16 * Math.sin(a * 5) + 0.12 * Math.sin(a * 8 + 1) + 0.05 * Math.sin(a * 13);
    const from = -0.12 - drip;
    const to = Math.PI + 0.12 + 0.6 * drip;
    const arc = (radius: number, b: number): V3 => polar(ring + Math.cos(b) * radius, a, Math.sin(b) * radius);
    const outer = Array.from({ length: 11 }, (_, i) => arc(tube * (i === 0 || i === 10 ? 1.0 : 1.035), from + ((to - from) * i) / 10));
    return [...outer, arc(tube * 0.94, to), arc(tube * 0.94, from)];
  });
  k.loft(glaze(0xff6fae), icing, { loop: true });
  // Sprinkles, scattered but never touching.
  const colours = [0xffffff, 0x38c8f5, 0xffd84a, 0x4fdc8c, 0x9a6bff, 0xff4d4d];
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * TAU + k.rand(-0.05, 0.05);
    const b = [0.45, 1.05, 1.6, 2.15, 2.7][(i * 2) % 5]! + k.rand(-0.12, 0.12);
    k.at([0, 0, 0], [a, 0, 0], () =>
      void k.at([0, ring, 0], [0, 0, b - HALF_PI], () => void k.box(plastic(colours[i % colours.length]!), [0.016, 0.012, 0.052], [0, tube * 1.04, 0], [0, k.rand(0, Math.PI), 0], 0)));
  }
  // Welded seam and valve on the back, and webbing to hang a hub from.
  k.ringX(shade(dough, 0.85), ring, 0.006, [-tube, 0, 0], { around: 36, section: 4 });
  k.at([-tube, ring * 0.93, 0], [0, 0, HALF_PI], () => void k.cyl(plastic(0xffffff), 0.013, 0.016, 0.03, [0, 0.008, 0], undefined, 8));
  const hole = ring - tube;
  for (const a of around(3, 0.3)) k.at([0, 0, 0], [a, 0, 0], () => void k.box(cloth(0xffffff), [0.012, (hole + 0.03) * 2, 0.05], undefined, undefined, 0));
  k.cylX(plastic(0x38c8f5), 0.055, 0.055, 0.05, undefined, 16);
  hub(k, 0.028, w * 0.6);
};

const vinylRecord: Draw = (k, r, w) => {
  const half = w / 2;
  const black = { ...glaze(0x1c1c22), gloss: 0.3 };
  k.cylX(black, r, r, w * 0.8, undefined, 40);
  // Bands of grooves on both faces: raised rings that catch the light in turn.
  for (const side of [-1, 1]) {
    for (const [at, size] of [[0.92, 0.055], [0.78, 0.07], [0.62, 0.07], [0.47, 0.055]] as const) k.ringX({ ...glaze(0x43434f), gloss: 0.5 }, r * at, r * size, [side * half * 0.8, 0, 0], { around: 32, section: 4, flat: 0.07 });
    k.cylX(paint(0xffc531), r * 0.37, r * 0.37, 0.003, [side * half, 0, 0], 24);
    k.cylX(paint(0xe8453c), r * 0.32, r * 0.32, 0.005, [side * half, 0, 0], 24);
    k.box(paint(CREAM), [0.007, r * 0.05, r * 0.34], [side * half, r * 0.17, 0], undefined, 0);
    k.box(paint(CREAM), [0.007, r * 0.035, r * 0.22], [side * half, -r * 0.18, 0], undefined, 0);
  }
  hub(k, r * 0.07, w * 2.2);
};

const cheeseWheel: Draw = (k, r, w) => {
  const half = w / 2;
  const rind = { ...plastic(0xd8382c), rough: 0.35 };
  const cheese = paint(0xffc93f);
  const pale = paint(0xffdf7e);
  // Red wax all round, peeled back from the outer face.
  k.turnX(rind, [[0, -half], [r * 0.92, -half], [r * 0.985, -half * 0.86], [r, -half * 0.6], [r, half * 0.6], [r * 0.985, half * 0.86], [r * 0.93, half], [r * 0.87, half * 0.96], [r * 0.87, 0], [0, 0]], undefined, 30);
  k.turnX(cheese, [[0, -half * 0.2], [r * 0.885, -half * 0.2], [r * 0.885, half * 0.84], [r * 0.86, half * 0.93], [0, half * 0.93]], undefined, 30);
  // Holes: a darker dish with a pale lip.
  for (const [a, d, s] of [[0.3, 0.62, 0.11], [1.2, 0.42, 0.075], [1.75, 0.7, 0.085], [2.7, 0.55, 0.13], [3.5, 0.72, 0.06], [4.0, 0.4, 0.085], [4.7, 0.66, 0.115], [5.6, 0.45, 0.07], [5.9, 0.76, 0.05]] as const) {
    const at = polar(d * r, a, half * 0.93);
    k.ringX(pale, r * s, r * 0.014, at, { around: 12, section: 4, flat: 0.7 });
    k.cylX(shade(cheese, 0.62), r * s, r * s, 0.005, at, 12);
  }
  // Maker's stamp on the back, and wax nicks on the tread.
  k.cylX(paint(CREAM), r * 0.45, r * 0.45, 0.006, [-half, 0, 0], 20);
  for (const a of around(9)) k.at([0, 0, 0], [a, 0, 0], () => void k.box(shade(rind, 0.8), [w * 0.62, 0.003, 0.012], [0, r, 0], undefined, 0));
  hub(k, 0.028, w * 1.12);
};

export const WHEEL_ART: Record<PartId, Draw> = {
  'bike-tire': bikeTire,
  'pizza-pan': pizzaPan,
  'toilet-seat': toiletSeat,
  'toy-wheel-small': toyWheel(plastic(0xffc531), plastic(0xe8453c), 5, 0),
  'toy-wheel-medium': toyWheel(plastic(0xe8453c), metal(), 6, 14),
  'toy-wheel-large': toyWheel(plastic(0x2f86d6), brass(), 8, 16),
  'stop-sign': stopSign,
  'inner-tube': innerTube,
  'pool-donut': poolDonut,
  'vinyl-record': vinylRecord,
  'cheese-wheel': cheeseWheel,
  ...MORE_WHEEL_ART,
};

/** For a wheel nobody has drawn yet. */
export const plainWheel: Draw = toyWheel(plastic(0xffc531), metal(), 5, 0);
