/**
 * The frames, drawn at real size around their own centre: +Y is up, +Z the
 * front. Each fills the half extents its physics box has (`hx`, `hy`, `hz`);
 * only small trims (a door knob, a vent pipe, the table-tennis net) stick out.
 */
import type { PartId } from '../../core/contracts';
import {
  FACE_UP, HALF_PI, TAU, Sketch, brass, card, cloth, glaze, matte, metal, paint, plastic, polished, roundedRect, rubber, shade, steel, straw, wood,
} from './sketch';
import type { Look, V2, V3 } from './sketch';
import { MORE_FRAME_ART } from './more-frames';

type Draw = (k: Sketch, hx: number, hy: number, hz: number) => void;

const SIDES = [-1, 1] as const;
const INK = matte(0x3a2c22);
const CREAM = 0xfff3da;

/** `count` numbers spread evenly from `from` to `to`. */
const spread = (count: number, from: number, to: number): number[] => Array.from({ length: count }, (_, i) => from + ((to - from) * i) / Math.max(1, count - 1));

const cardboardBox: Draw = (k, hx, hy, hz) => {
  const side = card(0xd9a566);
  const inside = card(0x8a5f35);
  const lid = hy - 0.045;
  k.box(side, [hx * 2, hy + lid, hz * 2], [0, (lid - hy) / 2, 0], undefined, 0.012);
  k.box(inside, [hx * 2 - 0.05, 0.02, hz * 2 - 0.05], [0, lid, 0], undefined, 0);
  // Two long flaps that will not quite shut, over the ends of the short ones.
  for (const z of SIDES) k.box(shade(side, 0.88), [hx * 2 - 0.04, 0.012, 0.3], [0, lid + 0.012, z * (hz - 0.17)], undefined, 0);
  for (const x of SIDES) {
    k.at([x * hx, lid + 0.008, 0], [0, 0, x * -0.075], () => {
      k.box(shade(side, 1.07), [hx - 0.025, 0.016, hz * 2 - 0.01], [(-x * (hx - 0.025)) / 2, 0.008, 0], undefined, 0.004);
      // Torn parcel tape on each flap.
      for (const z of SIDES) k.box(plastic(0xf3dfae), [0.13, 0.006, 0.13], [-x * (hx - 0.09), 0.018, z * hz * 0.55], [0, z * 0.12, 0], 0);
    });
  }
  // Tape down the ends.
  for (const z of SIDES) k.box(plastic(0xf3dfae), [0.13, 0.2, 0.006], [0, lid - 0.1, z * hz], undefined, 0);
  for (const x of SIDES) {
    k.text(matte(0xc8402c), 'FRAGILE', 0.12, 0.006, [x * hx, 0.02, 0.1 * x], [0, x * HALF_PI, 0]);
    // This way up. It is not.
    for (const z of [-0.44, -0.33]) {
      k.at([x * hx, 0.02, x * z], [0, x * HALF_PI, 0], () => {
        k.box(INK, [0.022, 0.1, 0.006], [0, 0.015, 0], undefined, 0);
        k.slab(INK, [[-0.04, -0.035], [0.04, -0.035], [0, -0.08]], 0.006, [0, 0, 0], undefined, 0);
      });
    }
    k.box(INK, [0.006, 0.014, 0.21], [x * hx, -0.085, x * -0.385], undefined, 0);
  }
  // Address label and stamps on the front.
  k.box(matte(CREAM), [0.3, 0.17, 0.006], [-0.2, -0.08, hz], [0, 0, 0.04], 0);
  for (const y of [-0.045, -0.075, -0.105]) k.box(INK, [y === -0.105 ? 0.1 : 0.17, 0.01, 0.009], [-0.235, y, hz], [0, 0, 0.04], 0);
  k.box(paint(0x3f8fd0), [0.05, 0.06, 0.01], [-0.1, -0.05, hz], [0, 0, 0.04], 0);
  k.text(matte(0xc8402c), '13', 0.1, 0.006, [0.24, -0.08, hz]);
};

const fridge: Draw = (k, hx, hy, hz) => {
  // A rounded fifties fridge on its back, doors to the sky and the freezer at the front.
  const body = glaze(0x8fd6cf);
  const door = glaze(0xa9e6de);
  const split = hz * 0.42;
  const seam = hy * 0.42;
  k.cushion(body, [hx * 2, hy + seam, hz * 2], [0, (seam - hy) / 2, 0], undefined, { round: 0.07, puff: 0.004, segments: 6 });
  k.box(rubber(0x4b5a62), [hx * 1.9, 0.05, hz * 1.92], [0, seam, 0], undefined, 0);
  const doorHeight = hy - seam;
  k.cushion(door, [hx * 2, doorHeight + 0.01, hz + split - 0.012], [0, seam + doorHeight / 2 + 0.005, (split - hz) / 2 - 0.006], undefined, { round: 0.075, puff: 0.03, segments: 8 });
  k.cushion(door, [hx * 2, doorHeight + 0.01, hz - split - 0.012], [0, seam + doorHeight / 2 + 0.005, (split + hz) / 2 + 0.006], undefined, { round: 0.075, puff: 0.03, segments: 8 });
  const chrome = metal();
  // Lever handles, badge and trim.
  for (const [z, length] of [[split + 0.2, 0.22], [split - 0.28, 0.32]] as const) {
    k.box(chrome, [0.05, 0.022, length], [hx * 0.7, hy + 0.012, z], undefined, 0.01);
    for (const end of SIDES) k.box(chrome, [0.06, 0.05, 0.05], [hx * 0.7, hy - 0.012, z + end * (length / 2 - 0.02)], undefined, 0.012);
  }
  k.box(chrome, [0.3, 0.014, 0.05], [-0.12, hy - 0.002, hz - 0.17]);
  k.box(paint(0xe8503a), [0.1, 0.016, 0.055], [-0.12, hy, hz - 0.17]);
  // Somebody's fridge: a masterpiece, a shopping list and magnets.
  k.box(matte(0xffffff), [0.25, 0.006, 0.2], [-0.15, hy + 0.007, -0.1], [0, 0.12, 0], 0);
  k.box(matte(0x7ac74f), [0.23, 0.008, 0.04], [-0.142, hy + 0.007, -0.172], [0, 0.12, 0], 0);
  k.box(matte(0xe8503a), [0.07, 0.008, 0.06], [-0.18, hy + 0.007, -0.128], [0, 0.12, 0], 0);
  k.cyl(matte(0xffc93c), 0.024, 0.024, 0.008, [-0.09, hy + 0.007, -0.045], undefined, 8);
  k.box(matte(0xffe66b), [0.13, 0.006, 0.14], [0.05, hy + 0.007, -0.42], [0, -0.2, 0], 0);
  for (const z of [-0.45, -0.42, -0.39]) k.box(INK, [0.08, 0.008, 0.008], [0.05, hy + 0.008, z], [0, -0.2, 0], 0);
  const magnets: [number, number, number][] = [[-0.15, -0.015, 0xe8503a], [0.05, -0.36, 0x3f8fd0], [-0.26, -0.5, 0xffc93c], [-0.18, -0.62, 0xff7eb6], [0.2, -0.7, 0x3f8fd0]];
  for (const [x, z, color] of magnets) k.cyl(plastic(color), 0.017, 0.02, 0.018, [x, hy + 0.012, z], undefined, 8);
  // The works, underneath and behind.
  for (const x of spread(5, -hx * 0.7, hx * 0.7)) k.box(steel(0x4a4f5a), [0.018, 0.02, hz * 1.5], [x, -hy + 0.002, 0.05], undefined, 0);
  for (const x of SIDES) k.cyl(rubber(), 0.03, 0.035, 0.03, [x * hx * 0.7, -hy * 0.6, -hz + 0.005], [HALF_PI, 0, 0], 10);
};

const bed: Draw = (k, hx, hy, hz) => {
  const oak = wood(0xb06f3a);
  const dark = wood(0x8c5228);
  // Turned posts with ball tops; the tall end is the front.
  for (const x of SIDES) {
    for (const [z, top] of [[hz - 0.04, hy], [-hz + 0.04, hy * 0.45]] as const) {
      const knob = 0.036;
      k.turn(oak, [[0, -hy], [0.026, -hy], [0.032, -hy + 0.05], [0.026, -hy + 0.09], [0.036, -hy + 0.12], [0.036, top - 0.085], [0.024, top - 0.07], [0.024, top - 0.06], [0, top - 0.06]], [x * (hx - 0.04), 0, z], undefined, 10);
      k.ball(polished(0xc78445), knob, [x * (hx - 0.04), top - knob, z], undefined, 2);
    }
    k.box(oak, [0.045, 0.1, hz * 2 - 0.1], [x * (hx - 0.035), -hy + 0.13, 0]);
  }
  k.slab(oak, [[-hx + 0.05, -0.09], [hx - 0.05, -0.09], [hx - 0.05, hy - 0.08], [hx * 0.55, hy - 0.045], [hx * 0.25, hy - 0.005], [-hx * 0.25, hy - 0.005], [-hx * 0.55, hy - 0.045], [-hx + 0.05, hy - 0.08]], 0.045, [0, 0, hz - 0.04]);
  // A heart cut in the headboard, or near enough.
  k.slab(dark, [[0, -0.045], [0.045, 0.005], [0.04, 0.03], [0.018, 0.035], [0, 0.018], [-0.018, 0.035], [-0.04, 0.03], [-0.045, 0.005]], 0.052, [0, hy * 0.45, hz - 0.04]);
  k.box(oak, [hx * 2 - 0.1, 0.17, 0.04], [0, -0.04, -hz + 0.04]);
  for (const z of spread(7, -hz + 0.2, hz - 0.2)) k.box(dark, [hx * 2 - 0.08, 0.02, 0.08], [0, -hy + 0.12, z], undefined, 0);
  // Mattress, patchwork quilt, turned-down sheet and a dented pillow.
  k.cushion(cloth(0xf4efe2), [hx * 2 - 0.1, 0.2, hz * 2 - 0.16], [0, -0.005, 0], undefined, { round: 0.05, puff: 0.01 });
  const patches = [0xe4573d, 0xffc857, 0x3fa7a0, 0xf4efe2, 0x3d6fb6, 0xf08a5d];
  const [columns, rows] = [5, 7];
  const [wide, long] = [(hx * 2 - 0.05) / columns, (hz * 1.42) / rows];
  k.box(cloth(0x35558c), [hx * 2 - 0.045, 0.17, hz * 1.42], [0, 0.015, -hz * 0.21], undefined, 0.03);
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const at: V3 = [(i - (columns - 1) / 2) * wide * 0.96, 0.1, -hz * 0.92 + (j + 0.5) * long];
      k.cushion(cloth(patches[(i * 2 + j * 5 + ((i * j) % 3)) % patches.length]!), [wide * 0.95, 0.034, long * 0.97], at, undefined, { round: 0.012, puff: 0.006, segments: 2 });
    }
  }
  k.cushion(cloth(0xffffff), [hx * 2 - 0.05, 0.05, 0.13], [0, 0.1, hz * 0.55], undefined, { round: 0.022, puff: 0.004, segments: 3 });
  k.cushion(cloth(0xffffff), [0.66, 0.12, 0.3], [0, 0.125, hz * 0.755], [0.12, 0.05, 0], { round: 0.03, puff: 0.035, segments: 6 });
};

const bathtub: Draw = (k, hx, hy, hz) => {
  const enamel = glaze(0xfbfaf5);
  const ring = (x: number, z: number, y: number): V3[] => roundedRect(x, z, x * 0.98, 6).map(([a, b]) => [a, y, b]);
  const lip = hy - 0.012;
  const foot = -hy + 0.09;
  // One skin: up the outside, over the rolled rim, down the inside.
  k.loft(enamel, [
    ring(hx * 0.5, hz * 0.7, foot), ring(hx * 0.68, hz * 0.8, foot + 0.02), ring(hx * 0.8, hz * 0.87, foot + 0.09), ring(hx * 0.87, hz * 0.91, foot + 0.22), ring(hx * 0.9, hz * 0.93, lip - 0.05),
    ring(hx * 0.985, hz * 0.99, lip - 0.034), ring(hx, hz, lip - 0.012), ring(hx * 0.985, hz * 0.99, lip + 0.008), ring(hx * 0.93, hz * 0.965, lip + 0.012), ring(hx * 0.86, hz * 0.93, lip),
    ring(hx * 0.8, hz * 0.88, lip - 0.06), ring(hx * 0.72, hz * 0.82, foot + 0.13), ring(hx * 0.58, hz * 0.74, foot + 0.06), ring(hx * 0.4, hz * 0.62, foot + 0.045),
  ]);
  // Painted outside, with a gold line.
  k.loft(glaze(0x3f9fc4), [ring(hx * 0.52, hz * 0.71, foot - 0.004), ring(hx * 0.7, hz * 0.812, foot + 0.018), ring(hx * 0.815, hz * 0.878, foot + 0.09), ring(hx * 0.885, hz * 0.918, foot + 0.22), ring(hx * 0.905, hz * 0.935, lip - 0.09), ring(hx * 0.88, hz * 0.92, lip - 0.09), ring(hx * 0.79, hz * 0.866, foot + 0.09), ring(hx * 0.49, hz * 0.69, foot + 0.01)], { loop: true });
  k.loft(brass(), [ring(hx * 0.87, hz * 0.91, lip - 0.092), ring(hx * 0.92, hz * 0.943, lip - 0.09), ring(hx * 0.92, hz * 0.943, lip - 0.074), ring(hx * 0.87, hz * 0.91, lip - 0.072)], { loop: true });
  // Claw feet, standing where the springs bolt on.
  for (const x of SIDES) {
    for (const z of SIDES) {
      k.at([x * (hx - 0.07), -hy, z * hz * 0.75], [0, Math.atan2(x, z * 0.6), 0], () => {
        k.ball(brass(), 0.034, [0, 0.03, 0.03], [1, 0.88, 1.1]);
        k.tube(brass(), [[0, 0.03, 0.025], [0, 0.09, 0.045], [0, 0.16, 0], [0, 0.2, -0.09]], 0.024, { segments: 8 });
        for (const toe of [-0.028, 0, 0.028]) k.ball(brass(), 0.015, [toe, 0.015, 0.062]);
      });
    }
  }
  // Taps at the front end, plug and chain.
  const chrome = metal();
  k.box(chrome, [0.2, 0.028, 0.05], [0, hy + 0.004, hz * 0.955]);
  k.tube(chrome, [[0, hy, hz * 0.955], [0, hy + 0.075, hz * 0.95], [0, hy + 0.085, hz * 0.89], [0, hy + 0.045, hz * 0.865]], 0.016, { segments: 9, sides: 8 });
  for (const [x, color] of [[-0.075, 0xe04a3a], [0.075, 0x3f7fd0]] as const) {
    k.cyl(chrome, 0.011, 0.014, 0.045, [x, hy + 0.03, hz * 0.955], undefined, 8);
    k.box(chrome, [0.062, 0.013, 0.013], [x, hy + 0.054, hz * 0.955], [0, 0.4, 0], 0.004);
    k.box(chrome, [0.062, 0.013, 0.013], [x, hy + 0.054, hz * 0.955], [0, 0.4 + HALF_PI, 0], 0.004);
    k.cyl(plastic(color), 0.011, 0.011, 0.01, [x, hy + 0.063, hz * 0.955], undefined, 8);
  }
  k.cyl(chrome, 0.035, 0.035, 0.012, [0, foot + 0.05, hz * 0.4], undefined, 12);
};

const pallet: Draw = (k, hx, hy, hz) => {
  const tones = [0xd6a763, 0xc8965a, 0xdcb274, 0xbf8a4c, 0xd09f62];
  const plank = (): Look => wood(tones[Math.floor(k.rand(0, 4.99))]!, 0.7);
  const board = 0.022;
  const nail = steel(0x6c6f78);
  const top = spread(7, -hz + 0.05, hz - 0.05);
  top.forEach((z, i) => {
    // One board has snapped short, and none of them is quite straight.
    const short = i === 4 ? 0.14 : 0;
    k.box(plank(), [hx * 2 - short, board, i === 0 || i === 6 ? 0.1 : 0.115], [-short / 2, hy - board / 2, z], [0, i === 2 ? 0.025 : k.rand(-0.008, 0.008), 0], 0.004);
    for (const x of [-hx + 0.05, 0, hx - 0.05]) for (const d of SIDES) if (!(short && x > 0.1)) k.cyl(nail, 0.006, 0.006, 0.004, [x, hy, z + d * 0.028], undefined, 6);
  });
  for (const x of [-hx + 0.05, 0, hx - 0.05]) {
    k.box(plank(), [0.1, 0.018, hz * 2], [x, hy - board - 0.009, 0], undefined, 0.003);
    for (const z of [-hz + 0.07, 0, hz - 0.07]) k.box(wood(0xa9743f, 0.8), [0.1, hy * 2 - 0.058, 0.14], [x, 0.001, z], undefined, 0.006);
    k.box(plank(), [0.1, 0.018, hz * 2], [x, -hy + 0.009, 0], undefined, 0.003);
  }
  // A shipper's stencil and a stripe of blue paint.
  for (const x of SIDES) k.box(paint(0x3d6fb6), [0.004, 0.05, 0.13], [x * (hx + 0.001), 0.001, -hz + 0.07], undefined, 0);
  k.text(INK, 'SEND IT', 0.045, 0.004, [0, hy, top[3]!], FACE_UP);
};

const shoppingCart: Draw = (k, hx, hy, hz) => {
  const wire = metal(0xc9d0da);
  const floor = -hy + 0.15;
  /** Half width and end positions of the basket, which narrows towards the bottom and the front. */
  const widthAt = (y: number, z: number): number => hx * (0.76 + 0.2 * ((y - floor) / (hy - floor)) + 0.04 * (-z / hz));
  const front = (y: number): number => hz * (0.82 + 0.18 * ((y - floor) / (hy - floor)));
  const back = -hz + 0.03;
  const top = hy - 0.012;
  const levels = spread(7, floor, top);
  levels.forEach((y, i) => {
    const thick = i === 6 ? 0.017 : i === 0 ? 0.012 : 0.006;
    const corners: V3[] = [[widthAt(y, back), y, back], [widthAt(y, front(y)), y, front(y)], [-widthAt(y, front(y)), y, front(y)], [-widthAt(y, back), y, back]];
    corners.forEach((from, j) => k.rod(wire, from, corners[(j + 1) % 4]!, thick));
  });
  for (const t of spread(13, 0, 1)) {
    const at = (y: number): number => back + (front(y) - back) * t;
    for (const x of SIDES) k.rod(wire, [x * widthAt(floor, at(floor)), floor, at(floor)], [x * widthAt(top, at(top)), top, at(top)], 0.006);
  }
  for (const t of spread(9, -0.9, 0.9)) {
    for (const end of [front, () => back]) k.rod(wire, [t * widthAt(floor, end(floor)), floor, end(floor)], [t * widthAt(top, end(top)), top, end(top)], 0.006);
  }
  // A sheet in the bottom, so small things do not look as if they should fall through.
  k.box(steel(0xa7afba), [widthAt(floor, 0) * 2, 0.008, front(floor) - back], [0, floor, (front(floor) + back) / 2], undefined, 0);
  // Child seat, with a red flap.
  k.box(plastic(0xe23d3d), [hx * 1.5, 0.14, 0.012], [0, top - 0.12, back + 0.13], [0.25, 0, 0]);
  k.box(plastic(0xe23d3d), [hx * 1.5, 0.012, 0.11], [0, top - 0.2, back + 0.07]);
  // Push bar in a fat red grip.
  for (const x of SIDES) k.tube(wire, [[x * hx * 0.94, top - 0.02, back + 0.05], [x * hx * 0.98, top, back - 0.01], [x * hx * 0.98, top + 0.006, -hz - 0.028]], 0.011, { segments: 5 });
  k.cylX(metal(), 0.013, 0.013, hx * 2, [0, top + 0.004, -hz - 0.028], 10);
  k.cylX(plastic(0xe23d3d), 0.021, 0.021, hx * 1.45, [0, top + 0.004, -hz - 0.028], 12);
  // Chassis.
  for (const x of SIDES) {
    k.tube(wire, [[x * hx * 0.85, floor + 0.02, back + 0.04], [x * hx * 0.86, -hy + 0.05, back + 0.05], [x * hx * 0.8, -hy + 0.02, back + 0.16], [x * hx * 0.66, -hy + 0.02, hz - 0.08]], 0.015, { segments: 12, sides: 7 });
    k.rod(wire, [x * hx * 0.68, -hy + 0.02, hz - 0.12], [x * hx * 0.76, floor, hz * 0.62], 0.02);
  }
  for (const z of [-hz * 0.6, 0, hz * 0.7]) k.rod(wire, [-hx * 0.76, -hy + 0.02, z], [hx * 0.76, -hy + 0.02, z], 0.014);
  // The shop's sign on the front.
  k.box(plastic(0xffcf3f), [0.27, 0.13, 0.012], [0, 0.07, front(0.07) + 0.012], [0.19, 0, 0]);
  k.text(plastic(0xd63333), 'SEND IT', 0.04, 0.008, [0, 0.07, front(0.07) + 0.02], [0.19, 0, 0], 0.2);
};

const oldDoor: Draw = (k, hx, hy, hz) => {
  // Lying down, face up; the top of the door is the front.
  const face = paint(0x2f8296);
  const trim = shade(face, 1.22);
  const bare = wood(0xb98a55);
  k.box(bare, [hx * 2, hy * 2, hz * 2], undefined, undefined, 0.005);
  k.box(face, [hx * 2 - 0.018, hy * 2 + 0.004, hz * 2 - 0.018], undefined, undefined, 0.006);
  const panel = (x: number, z: number, w: number, l: number): void => {
    k.box(shade(face, 0.72), [w, 0.006, l], [x, hy + 0.001, z], undefined, 0);
    for (const s of SIDES) {
      k.box(trim, [0.016, 0.012, l + 0.016], [x + (s * w) / 2, hy + 0.004, z], undefined, 0.004);
      k.box(trim, [w + 0.016, 0.012, 0.016], [x, hy + 0.004, z + (s * l) / 2], undefined, 0.004);
    }
    k.box(face, [w - 0.09, 0.018, l - 0.09], [x, hy + 0.004, z], undefined, 0.009);
  };
  for (const x of SIDES) {
    panel(x * 0.185, 0.74, 0.27, 0.28);
    panel(x * 0.185, 0.22, 0.27, 0.56);
    panel(x * 0.185, -0.62, 0.27, 0.5);
  }
  // Brassware.
  k.box(brass(), [0.055, 0.012, 0.2], [hx - 0.065, hy + 0.006, -0.17]);
  k.turn(brass(), [[0, 0], [0.017, 0], [0.013, 0.025], [0.033, 0.042], [0.036, 0.058], [0.022, 0.074], [0, 0.077]], [hx - 0.065, hy + 0.01, -0.14], undefined, 14);
  k.cyl(INK, 0.007, 0.007, 0.004, [hx - 0.065, hy + 0.013, -0.225], undefined, 8);
  k.box(brass(), [0.24, 0.012, 0.075], [0, hy + 0.006, -0.23]);
  k.box(INK, [0.18, 0.004, 0.024], [0, hy + 0.012, -0.23], undefined, 0);
  k.text(brass(), '13', 0.085, 0.014, [0, hy + 0.006, 0.535], FACE_UP, 0.2);
  for (const z of [-0.72, 0, 0.72]) k.box(steel(0x9a8f7a), [0.03, 0.05, 0.12], [-hx + 0.012, 0.014, z], undefined, 0.006);
  // Paint worn through to the wood along the kicked end.
  for (const [x, w] of [[-0.25, 0.16], [0.02, 0.24], [0.3, 0.1]] as const) k.box(bare, [w, 0.004, 0.03 + w * 0.12], [x, hy + 0.002, -hz + 0.032], [0, 0.03, 0], 0);
};

const couch: Draw = (k, hx, hy, hz) => {
  const velvet = cloth(0xa64a86);
  const plump = shade(velvet, 1.22);
  const deep = shade(velvet, 0.78);
  const seat = -hy + 0.07;
  for (const x of SIDES) for (const z of SIDES) k.cyl(polished(0x5a3520), 0.03, 0.018, 0.08, [x * (hx - 0.1), -hy + 0.04, z * (hz - 0.09)], undefined, 8);
  k.box(deep, [hx * 2 - 0.1, 0.2, hz * 2 - 0.08], [0, seat + 0.1, 0], undefined, 0.025);
  // Back: a padded roll.
  k.cushion(velvet, [hx * 2 - 0.12, hy * 2 - 0.08, 0.26], [0, 0.04, -hz + 0.135], undefined, { round: 0.1, puff: 0.02, segments: 8 });
  for (const x of SIDES) {
    k.at([x * (hx - 0.115), 0, 0.01], [0, 0, 0], () => {
      k.box(velvet, [0.18, hy + 0.02, hz * 2 - 0.06], [0, seat + (hy + 0.02) / 2, 0], undefined, 0.03);
      // Rolled arm with a piped front.
      k.cyl(velvet, 0.115, 0.115, hz * 2 - 0.05, [0, seat + hy + 0.035, 0], [HALF_PI, 0, 0], 16);
      k.cyl(plump, 0.09, 0.115, 0.022, [0, seat + hy + 0.035, hz - 0.018], [HALF_PI, 0, 0], 16);
      k.ball(brass(), 0.017, [0, seat + hy + 0.035, hz - 0.006]);
    });
    k.cushion(plump, [hx - 0.21, 0.17, hz * 1.42], [(x * (hx - 0.21)) / 2, seat + 0.265, 0.115], [0, x * 0.01, 0], { round: 0.05, puff: 0.025, segments: 6 });
    k.cushion(plump, [hx - 0.23, 0.36, 0.17], [(x * (hx - 0.21)) / 2, 0.135, -0.13], [-0.16, 0, 0], { round: 0.05, puff: 0.035, segments: 6 });
  }
  // One good cushion, and a patch where the spring came through.
  k.cushion(cloth(0xffc23c), [0.28, 0.28, 0.12], [-0.46, 0.155, 0.09], [-0.38, 0.3, 0.2], { round: 0.02, puff: 0.035, segments: 5 });
  k.box(cloth(0x3fa7a0), [0.16, 0.012, 0.15], [0.36, seat + 0.352, 0.2], [0, 0.25, 0], 0);
  for (const [x, z] of [[0.28, 0.15], [0.3, 0.27], [0.43, 0.25], [0.41, 0.13]] as const) k.box(matte(CREAM), [0.03, 0.014, 0.008], [x, seat + 0.353, z], [0, 0.8, 0], 0);
};

const picnicTable: Draw = (k, hx, hy, hz) => {
  const tones = [0xc98d4e, 0xbb7f43, 0xd39a5b, 0xc48747];
  const legs = wood(0x9a6233, 0.7);
  const board = (i: number): Look => wood(tones[i % tones.length]!, 0.7);
  const topY = hy - 0.02;
  spread(5, -0.33, 0.33).forEach((x, i) => k.box(board(i * 3), [0.155, 0.04, hz * 2 - (i % 2) * 0.02], [x, topY, 0], undefined, 0.008));
  const benchY = -0.01;
  for (const x of SIDES) [0, 1].forEach((i) => k.box(board(i + (x > 0 ? 1 : 2)), [0.13, 0.036, hz * 2 - i * 0.02], [x * (hx - 0.065 - i * 0.14), benchY, 0], undefined, 0.008));
  const bolt = steel(0xa0a4ac);
  for (const z of [-0.62, 0.62]) {
    k.box(legs, [hx * 2 - 0.08, 0.085, 0.04], [0, benchY - 0.06, z]);
    k.box(legs, [0.72, 0.075, 0.04], [0, topY - 0.057, z]);
    for (const x of SIDES) {
      k.at([x * 0.4, -0.02, z + 0.041], [0, 0, x * 0.44], () => k.box(legs, [0.09, (hy - 0.03) * 2.2, 0.04]));
      k.cyl(bolt, 0.013, 0.013, 0.02, [x * 0.425, benchY - 0.06, z + 0.064], [HALF_PI, 0, 0], 6);
      k.cyl(bolt, 0.013, 0.013, 0.02, [x * 0.26, topY - 0.06, z + 0.064], [HALF_PI, 0, 0], 6);
      for (const plank of [0.065, 0.205]) k.cyl(bolt, 0.008, 0.008, 0.006, [x * (hx - plank), benchY + 0.018, z], undefined, 6);
    }
    // Braces from the crossbeam up to the middle of the top.
    const inward = -Math.sign(z);
    k.rod(legs, [0, benchY - 0.06, z], [0, topY - 0.03, z + inward * 0.38], 0.045);
  }
  // A gingham runner, hanging over both sides.
  const cells = 8;
  const size = 0.82 / cells;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < 5; j++) {
      const tone = [0xfffaf0, 0xf08a80, 0xd9372f][(i % 2) + (j % 2)]!;
      k.box(cloth(tone), [size, 0.008, size], [(i - (cells - 1) / 2) * size, hy, (j - 2) * size], undefined, 0);
    }
  }
  for (const x of SIDES) for (let j = 0; j < 5; j++) k.box(cloth(j % 2 ? 0xd9372f : 0xf08a80), [0.008, 0.09, size], [x * 0.414, hy - 0.044, (j - 2) * size], undefined, 0);
};

const pingPongTable: Draw = (k, hx, hy, hz) => {
  const blue = paint(0x1f6fb2);
  const line = paint(0xffffff);
  const iron = steel(0x4c525e);
  for (const z of SIDES) k.box(blue, [hx * 2, 0.036, hz - 0.006], [0, hy - 0.018, (z * hz) / 2], undefined, 0.005);
  for (const x of SIDES) k.box(line, [0.024, 0.004, hz * 2 - 0.01], [x * (hx - 0.014), hy + 0.001, 0], undefined, 0);
  for (const z of SIDES) k.box(line, [hx * 2 - 0.01, 0.004, 0.024], [0, hy + 0.001, z * (hz - 0.014)], undefined, 0);
  k.box(line, [0.012, 0.004, hz * 2 - 0.03], [0, hy + 0.001, 0], undefined, 0);
  // Folded steel legs underneath.
  for (const x of SIDES) k.box(iron, [0.035, 0.035, hz * 1.8], [x * (hx - 0.1), -hy + 0.02, 0], undefined, 0.006);
  for (const z of spread(4, -hz * 0.85, hz * 0.85)) k.box(iron, [hx * 1.75, 0.03, 0.035], [0, -hy + 0.018, z], undefined, 0.006);
  // Net: real mesh, a white tape along the top, clamps and posts.
  const netTop = hy + 0.17;
  for (const x of spread(27, -hx + 0.02, hx - 0.02)) k.box(matte(0x33404f), [0.005, 0.15, 0.004], [x, hy + 0.085, 0], undefined, 0);
  for (const y of spread(4, hy + 0.02, hy + 0.13)) k.box(matte(0x33404f), [hx * 2, 0.005, 0.004], [0, y, 0], undefined, 0);
  k.box(cloth(0xffffff), [hx * 2 + 0.02, 0.022, 0.012], [0, netTop - 0.011, 0], undefined, 0.004);
  for (const x of SIDES) {
    k.cyl(iron, 0.011, 0.011, 0.22, [x * (hx + 0.014), hy + 0.065, 0], undefined, 8);
    k.box(iron, [0.05, 0.07, 0.05], [x * (hx + 0.002), hy - 0.02, 0], undefined, 0.008);
    k.ball(plastic(0xe23d3d), 0.016, [x * (hx + 0.014), netTop + 0.006, 0]);
  }
  // Somebody left mid-game.
  k.at([0.36, hy + 0.008, 0.82], [0, 0.7, 0], () => {
    k.cyl(plastic(0xd9372f), 0.082, 0.082, 0.014, undefined, undefined, 18);
    k.cyl(wood(0xd0a060), 0.084, 0.084, 0.006, undefined, undefined, 18);
    k.box(wood(0xd0a060), [0.03, 0.02, 0.11], [0, 0, 0.125]);
  });
  k.ball(plastic(0xffa62b), 0.02, [-0.3, hy + 0.02, -0.7], undefined, 2);
};

const vendingMachine: Draw = (k, hx, hy, hz) => {
  // On its back, window to the sky; the top of the machine is the front.
  const red = glaze(0xd93434);
  const dark = matte(0x20242e);
  const deck = hy - 0.012;
  const well = hy - 0.12;
  // The window is a real recess, so the body is built round it.
  const win = { x0: -hx + 0.07, x1: hx - 0.27, z0: -0.38, z1: hz - 0.3 };
  k.box(red, [hx * 2 - 0.04, hy + well, hz * 2 - 0.04], [0, (well - hy) / 2 + 0.004, 0], undefined, 0);
  const wall = (x0: number, x1: number, z0: number, z1: number, of = red): void => void k.box(of, [x1 - x0, deck + hy, z1 - z0], [(x0 + x1) / 2, (deck - hy) / 2, (z0 + z1) / 2], undefined, 0.012);
  wall(-hx, win.x0, -hz, hz);
  wall(win.x1, hx, -hz, hz);
  wall(win.x0 - 0.02, win.x1 + 0.02, win.z1, hz - 0.004);
  wall(win.x0 - 0.02, win.x1 + 0.02, -hz + 0.004, win.z0);
  k.box(dark, [win.x1 - win.x0, 0.01, win.z1 - win.z0], [(win.x0 + win.x1) / 2, well + 0.004, (win.z0 + win.z1) / 2], undefined, 0);
  const chrome = metal();
  for (const x of [win.x0, win.x1]) k.box(chrome, [0.016, 0.02, win.z1 - win.z0 + 0.016], [x, deck, (win.z0 + win.z1) / 2], undefined, 0.005);
  for (const z of [win.z0, win.z1]) k.box(chrome, [win.x1 - win.x0 + 0.016, 0.02, 0.016], [(win.x0 + win.x1) / 2, deck, z], undefined, 0.005);
  // Four shelves of pop.
  const flavours = [0xffc531, 0x46c46b, 0xff7a2f, 0x4aa3ff, 0xff6fae, 0xb06bff];
  const shelves = spread(4, win.z0 + 0.02, win.z1 - 0.235);
  shelves.forEach((z, row) => {
    k.box(steel(0xb9c0ca), [win.x1 - win.x0, 0.07, 0.014], [(win.x0 + win.x1) / 2, well + 0.04, z], undefined, 0);
    k.box(plastic(0xffffff), [win.x1 - win.x0, 0.02, 0.026], [(win.x0 + win.x1) / 2, well + 0.08, z], undefined, 0);
    spread(5, win.x0 + 0.06, win.x1 - 0.06).forEach((x, i) => {
      if (row === 2 && i === 3) return; // sold out
      const can = glaze(flavours[(row * 2 + (i >> 1)) % flavours.length]!);
      k.cyl(can, 0.041, 0.041, 0.125, [x, well + 0.048, z + 0.078], [HALF_PI, 0, 0], 10);
      k.cyl(chrome, 0.03, 0.041, 0.014, [x, well + 0.048, z + 0.147], [HALF_PI, 0, 0], 10);
      k.cyl(plastic(0xffffff), 0.042, 0.042, 0.03, [x, well + 0.048, z + 0.07], [HALF_PI, 0, 0], 10);
    });
  });
  // Coins, buttons and the drawer the cans never quite reach.
  const px = hx - 0.135;
  k.box(steel(0x59606d), [0.19, 0.016, 0.52], [px, deck + 0.003, 0.22]);
  k.box(plastic(0x7dffb0), [0.13, 0.012, 0.055], [px, deck + 0.01, 0.42], undefined, 0);
  for (const row of [0, 1, 2, 3]) for (const col of [-1, 0, 1]) k.box(plastic(row === 3 && col === 1 ? 0xff5a4a : 0xf4f4f0), [0.034, 0.016, 0.034], [px + col * 0.046, deck + 0.014, 0.33 - row * 0.046], undefined, 0.006);
  k.box(dark, [0.012, 0.01, 0.06], [px, deck + 0.011, 0.11], undefined, 0);
  k.cyl(chrome, 0.018, 0.018, 0.022, [px, deck + 0.012, 0.03], undefined, 10);
  k.box(dark, [win.x1 - win.x0 - 0.06, 0.012, 0.19], [(win.x0 + win.x1) / 2, deck + 0.002, -0.66], undefined, 0.004);
  k.box(chrome, [win.x1 - win.x0 - 0.1, 0.018, 0.1], [(win.x0 + win.x1) / 2, deck + 0.006, -0.62], [0.05, 0, 0]);
  // White swoosh down both sides, and the lit header.
  for (const x of SIDES) {
    const wave: V2[] = spread(9, -hz + 0.03, hz - 0.03).map((z) => [z, 0.05 + 0.07 * Math.sin(z * 3.2)]);
    k.slab(paint(0xffffff), [...wave, ...[...wave].reverse().map(([z, y]): V2 => [z, y - 0.09 - 0.05 * Math.cos(z * 1.4)])], 0.008, [x * hx, 0, 0], [0, -HALF_PI, 0], 0);
    k.text(paint(0xffffff), 'SODA', 0.17, 0.008, [x * hx, -0.23, 0], [0, x * HALF_PI, 0], 0.2);
  }
  k.box(plastic(0xfff0c2), [hx * 2 - 0.1, 0.014, 0.2], [0, deck + 0.004, hz - 0.15]);
  k.text(paint(0xd93434), 'SODA', 0.13, 0.01, [0, deck + 0.012, hz - 0.15], FACE_UP, 0.22);
  for (const x of SIDES) for (const z of SIDES) k.cyl(rubber(), 0.03, 0.03, 0.02, [x * (hx - 0.08), z * 0.27, -hz - 0.002], [HALF_PI, 0, 0], 8);
};

const uprightPiano: Draw = (k, hx, hy, hz) => {
  const walnut = polished(0x6e3a20);
  const light = polished(0x8d5230);
  const gold = brass();
  const back = -hz + 0.13;
  k.box(walnut, [hx * 2 - 0.06, hy * 2 - 0.09, 0.26], [0, -0.005, back], undefined, 0.012);
  k.box(walnut, [hx * 2, 0.045, 0.33], [0, hy - 0.022, back + 0.035], undefined, 0.012);
  k.box(walnut, [hx * 2, 0.07, 0.34], [0, -hy + 0.05, back + 0.04], undefined, 0.012);
  // Cheeks either side, down to turned legs.
  for (const x of SIDES) {
    k.box(walnut, [0.07, hy * 2 - 0.06, 0.28], [x * (hx - 0.035), 0, back + 0.01], undefined, 0.012);
    k.box(walnut, [0.075, 0.12, hz * 2 - 0.27], [x * (hx - 0.038), 0.04, 0.12], undefined, 0.02);
    k.turn(light, [[0, -hy + 0.02], [0.036, -hy + 0.02], [0.03, -hy + 0.07], [0.022, -hy + 0.1], [0.036, -hy + 0.25], [0.024, -hy + 0.42], [0.04, -hy + 0.48], [0.04, -0.02], [0, -0.02]], [x * (hx - 0.05), 0, hz - 0.055], undefined, 12);
  }
  // Keyboard.
  k.box(walnut, [hx * 2 - 0.1, 0.05, 0.31], [0, 0, hz - 0.16], undefined, 0.01);
  k.box(cloth(0xc0392b), [hx * 2 - 0.15, 0.012, 0.012], [0, 0.055, hz - 0.215], undefined, 0);
  const whites = 22;
  const wide = (hx * 2 - 0.17) / whites;
  for (let i = 0; i < whites; i++) {
    const x = (i - (whites - 1) / 2) * wide;
    // One key is stuck down for good.
    const stuck = i === 14 ? 0.012 : 0;
    k.box(glaze(0xfffaf0), [wide - 0.004, 0.03, 0.18], [x, 0.036 - stuck, hz - 0.12], [stuck * 4, 0, 0], 0.004);
    if (i < whites - 1 && ![2, 6].includes(i % 7)) k.box(glaze(0x1d1b20), [wide * 0.5, 0.03, 0.11], [x + wide / 2, 0.06, hz - 0.155], undefined, 0.005);
  }
  k.box(light, [hx * 2 - 0.15, 0.11, 0.022], [0, 0.115, hz - 0.225], [-0.22, 0, 0]);
  k.text(gold, 'SEND IT', 0.045, 0.006, [0, 0.117, hz - 0.211], [-0.22, 0, 0]);
  // Carved panels above and below, and sheet music on its desk.
  const front = back + 0.13;
  for (const [y, h] of [[0.36, 0.28], [-0.3, 0.36]] as const) {
    for (const x of [-0.46, 0, 0.46]) {
      k.box(shade(walnut, 0.7), [0.42, h, 0.012], [x, y, front], undefined, 0);
      k.box(light, [0.35, h - 0.07, 0.022], [x, y, front + 0.002], undefined, 0.01);
    }
  }
  k.box(light, [0.5, 0.02, 0.05], [0, 0.235, front + 0.035]);
  for (const x of SIDES) {
    k.at([x * 0.108, 0.355, front + 0.034], [-0.1, x * -0.14, 0], () => {
      k.box(matte(0xfffdf3), [0.21, 0.24, 0.006], undefined, undefined, 0);
      for (const y of [0.07, 0, -0.07]) {
        for (const line of [-0.012, 0, 0.012]) k.box(INK, [0.17, 0.003, 0.008], [0, y + line, 0], undefined, 0);
        for (const n of [-0.055, 0.0, 0.05]) k.box(INK, [0.013, 0.013, 0.01], [n + y * 0.1, y + n * 0.2, 0.001], undefined, 0);
      }
    });
    // Brass candle holders.
    k.tube(gold, [[x * 0.6, 0.33, front], [x * 0.6, 0.31, front + 0.06], [x * 0.6, 0.35, front + 0.08]], 0.008, { segments: 6 });
    k.cyl(gold, 0.028, 0.012, 0.018, [x * 0.6, 0.355, front + 0.08], undefined, 10);
    k.cyl(matte(CREAM), 0.013, 0.015, 0.09, [x * 0.6, 0.405, front + 0.08], undefined, 8);
    k.ball(plastic(0xffb02e), 0.012, [x * 0.6, 0.463, front + 0.08], [0.8, 1.7, 0.8]);
  }
  for (const x of [-0.08, 0, 0.08]) k.box(gold, [0.042, 0.016, 0.11], [x, -hy + 0.07, front + 0.12], [0.12, 0, 0], 0.007);
};

const portaPotty: Draw = (k, hx, hy, hz) => {
  // On its back: the door faces up, the roof is the front.
  const blue = plastic(0x2c8fd1);
  const pale = shade(blue, 1.25);
  const dark = shade(blue, 0.66);
  const roof = plastic(0xf4f7f2);
  const roofZ = hz - 0.2;
  k.box(blue, [hx * 2 - 0.05, hy * 2 - 0.07, hz + roofZ - 0.05], [0, 0, (roofZ - hz) / 2 + 0.025], undefined, 0.02);
  // Moulded ribs along both sides and the back.
  for (const y of spread(6, -hy + 0.14, hy - 0.14)) for (const x of SIDES) k.box(pale, [0.03, 0.07, hz + roofZ - 0.3], [x * (hx - 0.02), y, (roofZ - hz) / 2], undefined, 0.012);
  for (const x of spread(6, -hx + 0.14, hx - 0.14)) k.box(dark, [0.07, 0.03, hz + roofZ - 0.3], [x, -hy + 0.028, (roofZ - hz) / 2], undefined, 0.012);
  // Corner posts and skid base.
  for (const x of SIDES) for (const y of SIDES) k.box(dark, [0.09, 0.09, hz + roofZ - 0.02], [x * (hx - 0.045), y * (hy - 0.045), (roofZ - hz) / 2], undefined, 0.02);
  k.box(rubber(0x3b4048), [hx * 2, hy * 2, 0.09], [0, 0, -hz + 0.045], undefined, 0.018);
  // Domed roof.
  const ring = (w: number, z: number): V3[] => roundedRect(hx * w, hy * w, 0.09, 3).map(([x, y]) => [x, y, z]);
  k.loft(roof, [ring(0.96, roofZ - 0.03), ring(1, roofZ - 0.02), ring(1, roofZ + 0.04), ring(0.9, roofZ + 0.12), ring(0.62, hz - 0.02), ring(0.35, hz)]);
  // Vent pipe.
  k.cyl(dark, 0.05, 0.05, 0.42, [-hx * 0.55, -hy * 0.5, hz - 0.06], [HALF_PI, 0, 0], 12);
  k.cyl(shade(dark, 0.7), 0.075, 0.062, 0.05, [-hx * 0.55, -hy * 0.5, hz + 0.16], [HALF_PI, 0, 0], 12);
  // Door.
  const doorZ = -0.1;
  const deck = hy - 0.035;
  k.box(dark, [hx * 1.52, 0.03, hz * 1.62], [0, deck, doorZ], undefined, 0.01);
  k.box(pale, [hx * 1.4, 0.034, hz * 1.55], [0, deck + 0.014, doorZ], undefined, 0.012);
  for (const z of [-0.62, -0.3]) k.box(blue, [hx * 1.1, 0.016, 0.24], [0, deck + 0.03, z], undefined, 0.008);
  for (const z of spread(5, 0.55, 0.7)) k.box(dark, [0.42, 0.014, 0.016], [0, deck + 0.032, z], undefined, 0);
  // Who it is for, whether it is free, and the handle.
  k.box(roof, [0.34, 0.012, 0.3], [0, deck + 0.034, 0.3], undefined, 0.005);
  for (const [x, skirt] of [[-0.075, false], [0.075, true]] as const) {
    k.at([x, deck + 0.042, 0.3], FACE_UP, () => {
      k.cyl(blue, 0.026, 0.026, 0.008, [0, 0.085, 0], [HALF_PI, 0, 0], 10);
      k.slab(blue, skirt ? [[-0.018, 0.05], [0.018, 0.05], [0.055, -0.04], [-0.055, -0.04]] : [[-0.036, 0.05], [0.036, 0.05], [0.03, -0.04], [-0.03, -0.04]], 0.008, undefined, undefined, 0);
      for (const leg of SIDES) k.box(blue, [0.018, 0.06, 0.008], [leg * 0.015, -0.068, 0], undefined, 0);
    });
  }
  k.box(roof, [0.12, 0.014, 0.12], [hx * 0.5, deck + 0.036, 0.0], undefined, 0.02);
  k.box(plastic(0xe23d3d), [0.08, 0.016, 0.035], [hx * 0.5, deck + 0.038, 0.02], undefined, 0);
  k.box(rubber(), [0.03, 0.035, 0.16], [hx * 0.5, deck + 0.05, -0.16]);
  for (const z of [-0.75, -0.1, 0.55]) k.box(rubber(), [0.05, 0.03, 0.1], [-hx * 0.73, deck + 0.02, z], undefined, 0.008);
};

const filingCabinet: Draw = (k, hx, hy, hz) => {
  const body = paint(0x6f8f86);
  const drawer = paint(0x8fb0a5);
  const deck = hy - 0.03;
  k.box(body, [hx * 2, hy + deck, hz * 2], [0, (deck - hy) / 2, 0], undefined, 0.012);
  const drawers = 4;
  const long = (hz * 2 - 0.05) / drawers;
  for (let i = 0; i < drawers; i++) {
    const z = -hz + 0.025 + long * (i + 0.5);
    const open = i === 2 ? 0.03 : 0;
    k.box(matte(0x2d3a38), [hx * 2 - 0.04, 0.008, long - 0.006], [0, deck, z], undefined, 0);
    k.at([0, open, z], [open ? 0.03 : 0, 0, 0], () => {
      k.box(drawer, [hx * 2 - 0.05, 0.03 + open, long - 0.022], [0, deck + 0.012 - open / 2, 0], undefined, 0.008);
      // Label holder and a cupped pull.
      k.box(metal(), [0.13, 0.008, 0.065], [0, deck + 0.028, 0.06], undefined, 0);
      k.box(matte(CREAM), [0.11, 0.012, 0.045], [0, deck + 0.028, 0.06], undefined, 0);
      k.box(INK, [0.07, 0.014, 0.007], [0, deck + 0.028, 0.065], undefined, 0);
      k.tube(metal(), [[-0.065, deck + 0.02, -0.045], [-0.055, deck + 0.05, -0.045], [0.055, deck + 0.05, -0.045], [0.065, deck + 0.02, -0.045]], 0.008, { segments: 9 });
    });
    if (open) {
      // Overstuffed: folders and a sheet trying to leave.
      [0xffd166, 0xf08a5d, 0xfffaf0, 0x9ad1ff].forEach((color, j) => k.box(card(color), [0.3 - j * 0.03, 0.09, 0.006], [0.01 * (j - 1), deck + 0.02 + (j % 2) * 0.012, z + long / 2 - 0.008 + j * 0.004], [0.12, 0, 0.06 * (j - 1.5)], 0));
    }
  }
  k.cyl(brass(), 0.014, 0.014, 0.012, [hx - 0.045, deck + 0.004, hz - 0.03], undefined, 10);
  // Stickers from three owners back, and a dent-hiding patch of primer.
  k.cyl(plastic(0xffc531), 0.055, 0.055, 0.006, [hx, 0.04, 0.33], [0, 0, HALF_PI], 14);
  for (const z of [0.31, 0.35]) k.box(INK, [0.008, 0.016, 0.01], [hx, 0.055, z], undefined, 0);
  k.box(INK, [0.008, 0.01, 0.055], [hx, 0.02, 0.33], undefined, 0);
  k.box(plastic(0xe85a4f), [0.006, 0.075, 0.2], [hx, -0.05, -0.2], [0.12, 0, 0], 0);
  k.text(plastic(0xffffff), 'SEND IT', 0.036, 0.005, [hx + 0.002, -0.05, -0.2], [0.12, HALF_PI, 0]);
  k.box(matte(0x9c6b52), [0.005, 0.13, 0.17], [-hx, -0.08, 0.2], [0.2, 0, 0], 0);
  for (const z of SIDES) k.box(shade(body, 0.7), [hx * 2 - 0.05, 0.03, 0.05], [0, -hy + 0.012, z * (hz - 0.08)], undefined, 0);
};

const coffin: Draw = (k, hx, hy, hz) => {
  // Widest at the shoulders, a quarter of the way back from the head (the front).
  const outline = (grow: number): V2[] => {
    const right: V2[] = [[hx * 0.62, hz], [hx, hz * 0.42], [hx * 0.58, -hz]];
    const points: V2[] = [...right, ...[...right].reverse().map(([x, z]): V2 => [-x, z])];
    return points.map(([x, z]) => [x + Math.sign(x) * grow, z + Math.sign(z - 0.01) * (Math.abs(z) > hz * 0.9 ? grow : 0)]);
  };
  const box = polished(0x7a4526);
  const lid = polished(0x935832);
  const flat: V3 = [HALF_PI, 0, 0];
  /** Outlines are drawn on (x, z); this lays them flat without mirroring front and back. */
  const lay = (of: Look, grow: number, thickness: number, y: number, bevel?: number): void => void k.slab(of, outline(grow), thickness, [0, y, 0], flat, bevel, 1);
  const rim = hy * 0.42;
  lay(shade(box, 0.75), -0.004, 0.05, -hy + 0.025, 0.012);
  lay(box, -0.022, hy + rim, (rim - hy) / 2, 0.006);
  lay(shade(box, 0.8), -0.008, 0.028, rim - 0.02, 0.008);
  // Satin showing where the lid does not sit down properly.
  lay(cloth(0xd9365e), -0.03, 0.03, rim + 0.005, 0.01);
  k.at([0, 0, 0], [0, 0.028, 0.02], () => {
    lay(lid, -0.02, 0.032, rim + 0.032, 0.01);
    lay(shade(lid, 1.12), -0.065, 0.03, rim + 0.055, 0.014);
    lay(lid, -0.115, 0.026, rim + 0.074, 0.012);
    const top = rim + 0.09;
    k.box(brass(), [0.036, 0.012, 0.36], [0, top, 0.42], undefined, 0.005);
    k.box(brass(), [0.18, 0.012, 0.036], [0, top, 0.49], undefined, 0.005);
    k.box(brass(), [0.21, 0.01, 0.12], [0, top - 0.002, -0.05], undefined, 0.004);
    k.text(INK, 'RIP', 0.07, 0.006, [0, top + 0.004, -0.05], FACE_UP);
    // One flower.
    k.at([0.03, top + 0.004, -0.42], [0, 0.6, 0], () => {
      k.box(matte(0x4f9a4a), [0.01, 0.008, 0.2], [0, 0, -0.03], undefined, 0);
      k.ball(cloth(0xffffff), 0.026, [0, 0.006, 0.09], [1, 0.6, 1]);
      k.box(matte(0x4f9a4a), [0.045, 0.006, 0.02], [0.02, 0, -0.03], [0, 0.6, 0], 0);
    });
  });
  // Swing handles, square to the slanting sides.
  for (const x of SIDES) {
    for (const [z, wide, turn] of [[0.7, 0.8, 0.22], [0.12, 0.91, -0.1], [-0.38, 0.765, -0.1], [-0.8, 0.635, -0.1]] as const) {
      k.at([x * hx * wide, -0.02, z], [0, x * (HALF_PI - turn), 0], () => {
        for (const s of SIDES) k.cyl(brass(), 0.02, 0.022, 0.014, [s * 0.065, 0.03, 0], [HALF_PI, 0, 0], 10);
        k.tube(brass(), [[-0.065, 0.03, 0.008], [-0.062, -0.012, 0.024], [0.062, -0.012, 0.024], [0.065, 0.03, 0.008]], 0.009, { segments: 9 });
      });
    }
  }
};

const canoe: Draw = (k, hx, hy, hz) => {
  const stations = spread(15, -1, 1);
  const keel = (t: number): number => -hy + 0.02 + 0.1 * Math.abs(t) ** 5;
  const sheer = (t: number): number => hy * 0.42 + hy * 0.5 * Math.abs(t) ** 2.4;
  const beam = (t: number): number => Math.max(0.012, hx * (1 - Math.abs(t) ** 2.7) ** 0.8);
  /** A cross-section from one gunwale under the keel to the other, `share` of the way up. */
  const section = (t: number, inset: number, share = 1): V3[] => {
    const [low, high, half] = [keel(t) + inset * 1.1, keel(t) + (sheer(t) - keel(t)) * share, Math.max(0.004, beam(t) - inset)];
    return spread(13, 0, Math.PI).map((a): V3 => {
      const c = Math.cos(a);
      const depth = Math.sin(a) ** 0.72;
      return [Math.sign(c) * Math.abs(c) ** 0.7 * half, high - (high - low) * depth, t * (hz - 0.015 - inset * 0.8)];
    });
  };
  // One closed shell: each ring runs down the outside and back along the inside.
  const shell = (outer: number, inner: number, share = 1): V3[][] => stations.map((t) => [...section(t, outer, share), ...section(t, inner, share).reverse()]);
  k.loft(glaze(0xd8392b), shell(0.002, 0.014));
  k.loft(wood(0xc78f52, 0.6), shell(0.013, 0.022, 0.985));
  // Ash gunwales, following the sheer.
  const gunwale = polished(0xe0b070);
  for (const x of SIDES) k.tube(gunwale, stations.map((t): V3 => [x * beam(t), sheer(t), t * (hz - 0.015)]), 0.014, { segments: 30, sides: 6 });
  // A cream stripe along each side.
  for (const x of SIDES) {
    k.loft(paint(0xfff3da), stations.slice(1, -1).map((t): V3[] => {
      const span = sheer(t) - keel(t);
      const at = (share: number): number => {
        const depth = (1 - share) ** (1 / 0.72);
        return Math.sqrt(1 - Math.min(1, depth) ** 2) ** 0.7 * beam(t);
      };
      const point = (share: number, out: number): V3 => [x * (at(share) + out), keel(t) + span * share, t * (hz - 0.015)];
      return [point(0.86, 0.003), point(0.66, 0.003), point(0.66, -0.004), point(0.86, -0.004)];
    }));
  }
  // Ribs, two cane seats, a yoke and little end decks.
  for (const t of spread(9, -0.72, 0.72)) k.tube(wood(0xa8703a), section(t, 0.026, 0.95).filter((_, i) => i % 2 === 0), 0.009, { segments: 10, sides: 4 });
  for (const t of [-0.45, 0.42]) {
    const [y, half, z] = [sheer(t) - 0.055, beam(t) * 0.94, t * hz];
    for (const s of SIDES) k.box(gunwale, [half * 2, 0.024, 0.03], [0, y, z + s * 0.1]);
    k.box(straw(0xe8cd8c), [half * 1.7, 0.012, 0.18], [0, y + 0.004, z], undefined, 0);
    for (const s of SIDES) k.box(gunwale, [0.026, 0.024, 0.2], [s * half * 0.86, y + 0.002, z]);
  }
  k.box(gunwale, [beam(0) * 1.95, 0.022, 0.055], [0, sheer(0) - 0.02, 0]);
  for (const s of SIDES) {
    k.loft(gunwale, [0.84, 0.9, 0.95, 0.985].map((share): V3[] => {
      const t = s * share;
      const [half, y, z] = [beam(t), sheer(t), t * (hz - 0.015)];
      return [[half, y - 0.004, z], [0, y + 0.014, z], [-half, y - 0.004, z], [0, y - 0.012, z]];
    }));
  }
};

const hayBale: Draw = (k, hx, hy, hz) => {
  const gold = straw(0xe3b84d);
  k.cushion(gold, [hx * 2 - 0.02, hy * 2 - 0.02, hz * 2 - 0.02], undefined, undefined, { round: 0.045, puff: 0.012, segments: 8 });
  // Pressed flakes: shallow slabs that break up the block.
  spread(7, -hx + 0.08, hx - 0.08).forEach((x, i) => k.box(shade(gold, i % 2 ? 1.12 : 0.93), [0.13, hy * 2 - (i % 3) * 0.012, hz * 2 - ((i + 1) % 3) * 0.012], [x, 0, 0], [0, 0, k.rand(-0.02, 0.02)], 0.02, 0));
  // Stray stalks.
  for (let i = 0; i < 90; i++) {
    const [u, v] = [k.rand(-0.94, 0.94), k.rand(-0.92, 0.92)];
    const side = i % 5;
    const at: V3 = side < 2 ? [u * hx, hy - 0.006, v * hz] : side === 2 ? [Math.sign(v) * hx * 0.985, u * hy * 0.8, v * hz * 0.9] : [u * hx, v * hy * 0.9, (side === 3 ? 1 : -1) * (hz - 0.006)];
    // Lying in whichever face it sticks out of, a little loose.
    const lie: V3 = side < 2 ? [0, k.rand(-1.4, 1.4), k.rand(-0.12, 0.12)] : side === 2 ? [0, HALF_PI + k.rand(-0.12, 0.12), k.rand(-1, 1)] : [0, k.rand(-0.12, 0.12), k.rand(-1, 1)];
    k.box(straw(i % 3 ? 0xf3d67c : 0xc9992f), [k.rand(0.07, 0.14), 0.006, 0.008], at, lie, 0);
  }
  // Orange twine, biting in.
  for (const x of [-hx * 0.45, hx * 0.45]) {
    k.tube(cloth(0xe8622c), roundedRect(hy - 0.004, hz - 0.004, 0.04, 2).map(([y, z]): V3 => [x, y, z]), 0.009, { closed: true, segments: 30, sides: 5, tension: 0.1 });
    k.ball(cloth(0xe8622c), 0.02, [x, hy - 0.002, 0.12]);
    for (const turn of [0.5, -0.4]) k.box(cloth(0xe8622c), [0.09, 0.008, 0.01], [x + 0.045, hy, 0.12 + turn * 0.05], [0, -turn, 0.08], 0);
  }
  // A daisy or two that got baled.
  for (const [x, z] of [[0.05, -0.18], [-0.38, 0.22], [0.42, 0.05]] as const) {
    for (let i = 0; i < 6; i++) k.box(matte(0xffffff), [0.03, 0.006, 0.014], [x + Math.cos((i / 6) * TAU) * 0.02, hy + 0.004, z + Math.sin((i / 6) * TAU) * 0.02], [0, (-i / 6) * TAU, 0], 0);
    k.ball(matte(0xffb52e), 0.012, [x, hy + 0.007, z]);
  }
};

export const FRAME_ART: Record<PartId, Draw> = {
  'cardboard-box': cardboardBox,
  fridge,
  'twin-bed-frame': bed,
  bathtub,
  pallet,
  'shopping-cart': shoppingCart,
  'old-door': oldDoor,
  couch,
  'picnic-table': picnicTable,
  'ping-pong-table': pingPongTable,
  'vending-machine': vendingMachine,
  'upright-piano': uprightPiano,
  'porta-potty': portaPotty,
  'filing-cabinet': filingCabinet,
  coffin,
  canoe,
  'hay-bale': hayBale,
  ...MORE_FRAME_ART,
};
