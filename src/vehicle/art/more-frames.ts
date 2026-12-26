/**
 * The second batch of frames (December 2026): wardrobe, office desk, dog
 * kennel, washing machine, church pew, wheelie bin, grandfather clock and a
 * mattress. Same rules as frames.ts: drawn at real size around their own
 * centre, +Y up, +Z the front, filling the half extents of their physics box.
 */
import type { PartId } from '../../core/contracts';
import { FACE_UP, HALF_PI, TAU, Sketch, brass, card, cloth, glaze, matte, metal, paint, plastic, polished, roundedRect, rubber, shade, steel, wood } from './sketch';
import type { Look, V2, V3 } from './sketch';

type Draw = (k: Sketch, hx: number, hy: number, hz: number) => void;

const SIDES = [-1, 1] as const;
const INK = matte(0x3a2c22);
const CREAM = 0xfff3da;

const spread = (count: number, from: number, to: number): number[] => Array.from({ length: count }, (_, i) => from + ((to - from) * i) / Math.max(1, count - 1));

/** A disc lying face up at height `y`. */
const disc = (k: Sketch, look: Look, radius: number, thick: number, at: V3, sides = 24): void => void k.cyl(look, radius, radius, thick, at, undefined, sides);

const wardrobe: Draw = (k, hx, hy, hz) => {
  // On its back, doors to the sky, the cornice at the front.
  const oak = wood(0x9a5f32);
  const door = wood(0xb3743f, 0.5);
  const top = hy - 0.025;
  k.box(oak, [hx * 2, hy + top, hz * 2 - 0.08], [0, (top - hy) / 2, -0.04], undefined, 0.01);
  // Cornice and plinth across the ends.
  k.box(polished(0x7d4724), [hx * 2, hy * 2, 0.08], [0, 0, hz - 0.04], undefined, 0.012);
  k.box(polished(0x7d4724), [hx * 2 - 0.02, hy * 2 - 0.03, 0.05], [0, -0.015, -hz + 0.025], undefined, 0.01);
  // Two doors, one with a long mirror, one sitting ajar with a sleeve hanging out.
  for (const x of SIDES) {
    const ajar = x > 0 ? 0.05 : 0;
    k.at([x * (hx - 0.01), top, 0], [0, 0, x * -ajar], () => {
      k.box(door, [hx - 0.03, 0.03, hz * 2 - 0.2], [-x * (hx / 2 - 0.005), 0.012, -0.04], undefined, 0.008);
      if (x < 0) {
        k.box(polished(0x6a3b1d), [hx - 0.14, 0.012, hz * 2 - 0.42], [-x * (hx / 2 - 0.005), 0.03, -0.04], undefined, 0.004);
        k.box(glaze(0xcfe8f2), [hx - 0.17, 0.016, hz * 2 - 0.45], [-x * (hx / 2 - 0.005), 0.031, -0.04], undefined, 0);
        k.box(glaze(0xffffff), [0.03, 0.018, 0.5], [-x * (hx / 2 - 0.1), 0.032, 0.2], [0, 0.5, 0], 0);
      } else {
        for (const z of spread(3, -0.55, 0.35)) k.box(shade(door, 0.85), [hx - 0.14, 0.01, 0.22], [-x * (hx / 2 - 0.005), 0.03, z], undefined, 0.003);
      }
      k.cyl(brass(), 0.018, 0.022, 0.03, [-x * (hx - 0.06), 0.035, 0.05], undefined, 10);
    });
  }
  // A striped sleeve escaping the right-hand door, and a coat hanger hook.
  k.tube(cloth(0xe4573d), [[0.02, top + 0.01, -0.1], [-0.05, top + 0.05, -0.2], [-0.12, top + 0.03, -0.34], [-0.18, top + 0.02, -0.4]], 0.035, { segments: 14, sides: 7 });
  k.ball(cloth(0xffd166), 0.03, [-0.19, top + 0.02, -0.42]);
  k.text(INK, 'SEND IT', 0.05, 0.005, [0, hy - 0.04, hz], undefined);
};

const officeDesk: Draw = (k, hx, hy, hz) => {
  const laminate = paint(0xd9c4a0);
  const grey = paint(0x6f7480);
  const deck = hy - 0.02;
  k.box(laminate, [hx * 2, 0.04, hz * 2], [0, deck, 0], undefined, 0.008);
  k.box(rubber(0x3b3d45), [hx * 2 + 0.004, 0.012, hz * 2 + 0.004], [0, deck - 0.006, 0], undefined, 0);
  // Drawer tower on the right, two legs and a modesty panel on the left.
  const tower = hx * 0.9;
  k.box(grey, [tower, hy * 2 - 0.04, hz * 0.9], [hx - tower / 2, -0.02, -hz * 0.1], undefined, 0.01);
  for (const [i, y] of spread(3, deck - 0.14, -hy + 0.14).entries()) {
    k.box(shade(grey, 1.15), [0.012, 0.2, hz * 0.8], [hx + 0.002, y, -hz * 0.1], undefined, 0.004);
    k.box(metal(), [0.02, 0.025, 0.14], [hx + 0.01, y + 0.05, -hz * 0.1], undefined, 0.006);
    if (i === 1) k.box(card(0xfff3c4), [0.012, 0.04, 0.08], [hx + 0.01, y - 0.02, -hz * 0.1], undefined, 0);
  }
  for (const z of SIDES) k.box(steel(0x4c525e), [0.05, hy * 2 - 0.04, 0.05], [-hx + 0.04, -0.02, z * (hz - 0.04)], undefined, 0.01);
  k.box(grey, [0.025, hy, hz * 1.8], [-hx + 0.04, hy * 0.25, 0], undefined, 0.006);
  for (const z of SIDES) k.box(rubber(), [0.07, 0.02, 0.07], [-hx + 0.04, -hy + 0.01, z * (hz - 0.04)], undefined, 0.004);
  // Office life on top: a keyboard, a mug, sticky notes and a tiny cactus.
  const on = deck + 0.02;
  k.box(plastic(0x2e3038), [0.42, 0.025, 0.14], [-0.05, on + 0.012, -0.15], [0, 0.08, 0], 0.006);
  for (const row of [0, 1, 2]) for (const col of spread(10, -0.22, 0.12)) k.box(plastic(0xe8e8ea), [0.026, 0.008, 0.026], [col, on + 0.028, -0.19 + row * 0.035], [0, 0.08, 0], 0);
  k.turn(glaze(0xe4573d), [[0, 0], [0.04, 0], [0.042, 0.1], [0.036, 0.1], [0.034, 0.012], [0, 0.012]], [0.22, on, 0.3], undefined, 14);
  k.ringX(glaze(0xe4573d), 0.025, 0.008, [0.27, on + 0.05, 0.3], { around: 12, section: 4 });
  for (const [x, z, c, a] of [[0.12, -0.45, 0xffe66b, 0.2], [0.18, -0.4, 0x9ad1ff, -0.1], [-0.25, 0.4, 0xff7eb6, 0.4]] as const) k.box(card(c), [0.08, 0.004, 0.08], [x, on + 0.002, z], [0, a, 0], 0);
  k.turn(glaze(0xe07a3f), [[0, 0], [0.035, 0], [0.04, 0.05], [0, 0.05]], [-0.25, on, 0.15], undefined, 10);
  k.ball(matte(0x4f9a45), 0.03, [-0.25, on + 0.08, 0.15], [0.8, 1.3, 0.8]);
  k.text(INK, 'IN', 0.035, 0.004, [0.12, on + 0.002, 0.05], FACE_UP);
};

const dogKennel: Draw = (k, hx, hy, hz) => {
  const boards = wood(0xc9373b, 0.5);
  const trim = paint(0xfff3da);
  const eave = -hy + (hy * 2) * 0.55;
  // Walls, then a pitched roof with the ridge running front to back.
  k.box(boards, [hx * 2 - 0.06, eave + hy, hz * 2 - 0.04], [0, (eave - hy) / 2, 0], undefined, 0.01);
  for (const y of spread(6, -hy + 0.06, eave - 0.06)) for (const x of SIDES) k.box(shade(boards, 0.82), [0.006, 0.012, hz * 2 - 0.06], [x * (hx - 0.03), y, 0], undefined, 0);
  const rise = hy - eave;
  const slope = Math.atan2(rise, hx);
  const length = Math.hypot(hx, rise);
  for (const x of SIDES) {
    k.box(wood(0x5a4232, 0.4), [length, 0.035, hz * 2], [(x * hx) / 2, eave + rise / 2 - 0.012, 0], [0, 0, -x * slope], 0.008);
    // Shingle rows.
    for (const t of spread(4, 0.15, 0.85)) k.box(wood(0x6c5040, 0.4), [0.03, 0.012, hz * 2 - 0.01], [x * hx * (1 - t), eave + rise * t + 0.006, 0], [0, 0, -x * slope], 0);
  }
  for (const z of SIDES) k.slab(trim, [[-hx + 0.03, 0], [hx - 0.03, 0], [0, rise - 0.02]], 0.03, [0, eave, z * (hz - 0.03)]);
  // The doorway, a name board and a well-chewed bone.
  const arch: V2[] = [[-0.16, -hy + 0.02], [0.16, -hy + 0.02], [0.16, eave - 0.18], ...Array.from({ length: 8 }, (_, i): V2 => {
    const a = ((i + 1) / 8) * Math.PI;
    return [Math.cos(a) * 0.16, eave - 0.18 + Math.sin(a) * 0.16];
  })];
  k.slab(matte(0x1e1a18), arch, 0.02, [0, 0, hz - 0.01], undefined, 0);
  k.box(trim, [0.3, 0.09, 0.02], [0, eave + 0.07, hz - 0.012], undefined, 0.006);
  k.text(paint(0xc9373b), 'REX', 0.055, 0.006, [0, eave + 0.07, hz - 0.002]);
  k.at([0.22, hy - 0.06, -0.1], [0, 0.6, -slope], () => {
    k.cylX(matte(CREAM), 0.018, 0.018, 0.16, undefined, 8);
    for (const x of SIDES) for (const y of SIDES) k.ball(matte(CREAM), 0.026, [x * 0.08, 0, y * 0.018]);
  });
};

const washingMachine: Draw = (k, hx, hy, hz) => {
  // On its back: the round door looks at the sky, the dials at the front.
  const enamel = glaze(0xf6f6f1);
  k.cushion(enamel, [hx * 2, hy * 2, hz * 2], undefined, undefined, { round: 0.04, puff: 0.006, segments: 6 });
  const face = hy;
  const panel = hz - 0.08;
  k.box(plastic(0xd5d9de), [hx * 2 - 0.04, 0.014, 0.12], [0, face, panel], undefined, 0.004);
  k.box(glaze(0x1c2a33), [0.12, 0.016, 0.05], [0.12, face + 0.002, panel], undefined, 0);
  k.text(paint(0x5cf28a), '0:42', 0.03, 0.004, [0.12, face + 0.008, panel], FACE_UP);
  for (const x of [-0.2, -0.06]) {
    k.cyl(plastic(0xffffff), 0.032, 0.034, 0.03, [x, face + 0.012, panel], undefined, 14);
    k.box(INK, [0.006, 0.006, 0.024], [x, face + 0.028, panel + 0.01], undefined, 0);
  }
  k.box(plastic(0xd5d9de), [0.16, 0.012, 0.04], [-0.12, face, -hz + 0.05], undefined, 0.004);
  // The porthole: a chrome ring, smoky glass, a drum full of washing.
  const door: V3 = [0, face, -0.04];
  k.at(door, [0, 0, HALF_PI], () => {
    k.ringX(metal(), 0.2, 0.03, [0, 0, 0], { around: 30, section: 8, flat: 0.6 });
    k.ringX(plastic(0x9aa1ab), 0.16, 0.015, [0.008, 0, 0], { around: 26, section: 5, flat: 0.6 });
  });
  disc(k, glaze(0x5a7f99), 0.165, 0.02, [0, face - 0.006, -0.04], 26);
  for (const [x, z, c] of [[-0.06, -0.08, 0xe4573d], [0.05, 0.0, 0x3d6fb6], [0.03, -0.12, 0xffd166], [-0.07, 0.02, 0xff7eb6]] as const) k.ball(cloth(c), 0.055, [x, face - 0.02, z], [1, 0.4, 1.2]);
  k.box(metal(), [0.05, 0.03, 0.1], [0.21, face + 0.012, -0.04], undefined, 0.01);
  // A sock that escaped, caught in the door, and the hoses at the back.
  k.tube(cloth(0xffffff), [[-0.12, face + 0.01, 0.1], [-0.2, face + 0.012, 0.18], [-0.24, face + 0.006, 0.26]], 0.022, { segments: 8, sides: 6 });
  for (const x of [-0.1, 0.1]) k.cyl(rubber(0x8a8f98), 0.018, 0.018, 0.05, [x, -hy + 0.1, -hz + 0.02], [HALF_PI, 0, 0], 8);
};

const churchPew: Draw = (k, hx, hy, hz) => {
  const oak = polished(0x7a4a26);
  const pale = wood(0x9c6436);
  const seat = -hy + 0.42;
  // Carved ends, a long seat, a tall back and the hymn book shelf behind.
  const end: V2[] = [[-hx, -hy], [hx, -hy], [hx, seat + 0.05], [hx - 0.06, seat + 0.09], [-hx + 0.16, seat + 0.12], [-hx + 0.14, hy - 0.12], ...Array.from({ length: 7 }, (_, i): V2 => {
    const a = (i / 6) * Math.PI;
    return [-hx + 0.07 + Math.cos(a) * 0.07, hy - 0.07 + Math.sin(a) * 0.07];
  }), [-hx, hy - 0.07]];
  for (const z of SIDES) {
    k.slab(oak, end, 0.05, [0, 0, z * (hz - 0.025)], undefined, 0.01);
    // A carved cross on each end.
    k.box(pale, [0.025, 0.12, 0.012], [-hx + 0.07, hy - 0.16, z * (hz + 0.001)], undefined, 0.003);
    k.box(pale, [0.08, 0.025, 0.012], [-hx + 0.07, hy - 0.14, z * (hz + 0.001)], undefined, 0.003);
  }
  k.box(pale, [hx * 2 - 0.02, 0.04, hz * 2 - 0.08], [0.0, seat, 0], undefined, 0.01);
  k.box(pale, [0.035, hy - seat, hz * 2 - 0.08], [-hx + 0.05, (hy + seat) / 2 - 0.02, 0], [0, 0, -0.08], 0.008);
  k.box(oak, [0.05, 0.04, hz * 2 - 0.08], [-hx + 0.04, hy - 0.04, 0], undefined, 0.01);
  k.box(oak, [hx * 2 - 0.08, 0.03, hz * 2 - 0.08], [0.02, -hy + 0.12, 0], undefined, 0.008);
  // Kneeler cushion, a hymn book left behind and a lost glove.
  k.cushion(cloth(0xa3262f), [0.12, 0.05, hz * 2 - 0.12], [hx - 0.08, -hy + 0.16, 0], undefined, { round: 0.02, puff: 0.006, segments: 3 });
  k.box(card(0x2c3e70), [0.12, 0.03, 0.17], [0.05, seat + 0.035, 0.5], [0, 0.3, 0], 0.004);
  k.text(brass(), 'HYMNS', 0.022, 0.004, [0.05, seat + 0.052, 0.5], FACE_UP);
  k.ball(cloth(0xffd166), 0.035, [0.1, seat + 0.03, -0.6], [1.4, 0.5, 1]);
  k.box(brass(), [0.012, 0.05, 0.12], [-hx + 0.03, hy - 0.2, -0.2], undefined, 0.003);
  k.text(INK, '7', 0.03, 0.004, [-hx + 0.022, hy - 0.2, -0.2], [0, -HALF_PI, 0]);
};

const wheelieBin: Draw = (k, hx, hy, hz) => {
  // On its back, lid to the front, its own little wheels at the back.
  const green = plastic(0x2f8a4a);
  const ring = (a: number, b: number, z: number): V3[] => roundedRect(a, b, Math.min(a, b) * 0.25, 4).map(([x, y]) => [x, y, z]);
  const back = -hz + 0.12;
  k.loft(green, [ring(hx * 0.82, hy * 0.82, back), ring(hx * 0.86, hy * 0.86, back + 0.04), ring(hx * 0.94, hy * 0.94, hz - 0.12), ring(hx * 0.97, hy * 0.97, hz - 0.08)]);
  k.box(shade(green, 0.85), [hx * 2, hy * 2, 0.06], [0, 0, hz - 0.03], undefined, 0.02);
  // Lid handle, hinge bar and the moulded number.
  k.box(shade(green, 0.7), [hx * 1.6, 0.04, 0.06], [0, -hy + 0.04, hz - 0.04], undefined, 0.01);
  k.box(shade(green, 0.7), [hx * 1.7, 0.05, 0.08], [0, hy - 0.03, hz - 0.12], undefined, 0.012);
  k.text(paint(0xffffff), '13', 0.12, 0.008, [0, hy * 0.96, 0.05], FACE_UP);
  for (const z of [0.25, 0.32]) k.box(paint(0xffffff), [0.3, 0.004, 0.012], [0, hy * 0.96, z], undefined, 0);
  // The axle and wheels it came with, tucked at the back.
  k.cylX(steel(0x59606d), 0.015, 0.015, hx * 2 - 0.02, [0, -hy + 0.1, -hz + 0.1], 8);
  for (const x of SIDES) k.cylX(rubber(), 0.09, 0.09, 0.05, [x * (hx - 0.035), -hy + 0.1, -hz + 0.1], 14);
  // Somebody left a pizza box on it, again.
  k.box(card(0xd9a566), [0.3, 0.025, 0.3], [0.06, hy + 0.012, -0.22], [0.04, 0.4, 0], 0.004);
};

const grandfatherClock: Draw = (k, hx, hy, hz) => {
  // On its back: hood and dial at the front, the long trunk, a plinth.
  const mahogany = polished(0x6e2f1c);
  const dark = polished(0x4f1f12);
  const hood = hz - 0.42;
  const plinth = -hz + 0.22;
  k.box(mahogany, [hx * 1.5, hy * 1.7, hood - plinth], [0, -hy * 0.15, (hood + plinth) / 2], undefined, 0.012);
  k.box(dark, [hx * 2, hy * 2, hz - hood], [0, 0, (hz + hood) / 2], undefined, 0.016);
  k.box(dark, [hx * 2, hy * 1.9, plinth + hz], [0, -hy * 0.05, (plinth - hz) / 2], undefined, 0.016);
  // The dial.
  const dial: V3 = [0, hy, hz - 0.21];
  disc(k, brass(), 0.17, 0.012, [dial[0], dial[1] - 0.004, dial[2]], 28);
  disc(k, matte(CREAM), 0.15, 0.014, [dial[0], dial[1] - 0.002, dial[2]], 28);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    k.box(INK, [0.008, 0.006, i % 3 ? 0.018 : 0.03], [Math.sin(a) * 0.125, dial[1] + 0.006, dial[2] + Math.cos(a) * 0.125], [0, a, 0], 0);
  }
  k.box(INK, [0.01, 0.006, 0.08], [0.02, dial[1] + 0.01, dial[2] + 0.035], [0, 0.5, 0], 0);
  k.box(INK, [0.008, 0.006, 0.12], [-0.03, dial[1] + 0.012, dial[2] + 0.03], [0, -0.9, 0], 0);
  disc(k, brass(), 0.012, 0.016, [dial[0], dial[1] + 0.01, dial[2]], 8);
  // The pendulum window in the trunk.
  k.box(brass(), [hx * 0.9, 0.012, 0.7], [0, hy * 0.7, 0.0], undefined, 0.004);
  k.box(glaze(0x3b2a22), [hx * 0.75, 0.014, 0.62], [0, hy * 0.71, 0.0], undefined, 0);
  k.box(brass(), [0.012, 0.008, 0.5], [0, hy * 0.72, 0.08], undefined, 0);
  disc(k, brass(), 0.05, 0.012, [0, hy * 0.72, -0.18], 16);
  // Finials on the hood.
  for (const x of SIDES) k.ball(brass(), 0.025, [x * (hx - 0.03), hy - 0.02, hz - 0.03]);
};

const mattress: Draw = (k, hx, hy, hz) => {
  const ticking = cloth(0xf2f0ea);
  k.cushion(ticking, [hx * 2, hy * 2, hz * 2], undefined, undefined, { round: 0.06, puff: 0.025, segments: 8 });
  // Blue stripes, the piped edge and tufted buttons.
  for (const x of spread(9, -hx + 0.08, hx - 0.08)) k.box(cloth(0x6f8fc4), [0.025, 0.006, hz * 2 - 0.1], [x, hy - 0.002, 0], undefined, 0);
  for (const y of SIDES) k.tube(cloth(0x6f8fc4), roundedRect(hx - 0.02, hz - 0.02, 0.06, 3).map(([x, z]): V3 => [x, y * (hy - 0.03), z]), 0.012, { closed: true, segments: 40, sides: 5, tension: 0.1 });
  for (const x of spread(3, -hx * 0.6, hx * 0.6)) for (const z of spread(5, -hz * 0.75, hz * 0.75)) k.ball(cloth(0xdad6cc), 0.018, [x, hy + 0.002, z], [1, 0.4, 1]);
  // A mystery stain, a spring that has had enough, and the tag nobody removes.
  k.cyl(matte(0xd8c290), 0.13, 0.13, 0.006, [0.18, hy + 0.003, -0.3], undefined, 12);
  k.cyl(matte(0xcbb27c), 0.07, 0.07, 0.008, [0.12, hy + 0.004, -0.42], undefined, 10);
  const coil = Array.from({ length: 25 }, (_, i): V3 => {
    const a = (i / 24) * 3 * TAU;
    return [-0.25 + Math.cos(a) * 0.025, hy - 0.02 + (i / 24) * 0.08, 0.55 + Math.sin(a) * 0.025];
  });
  k.tube(metal(), coil, 0.004, { segments: 48, sides: 4 });
  k.box(card(0xffffff), [0.1, 0.006, 0.14], [hx * 0.3, -hy * 0.3, hz + 0.02], [HALF_PI, 0, 0.2], 0);
  k.text(INK, 'DO NOT', 0.016, 0.003, [hx * 0.3, -hy * 0.3 + 0.02, hz + 0.025], [0, 0, 0.2]);
};

export const MORE_FRAME_ART: Record<PartId, Draw> = {
  wardrobe,
  'office-desk': officeDesk,
  'dog-kennel': dogKennel,
  'washing-machine': washingMachine,
  'church-pew': churchPew,
  'wheelie-bin': wheelieBin,
  'grandfather-clock': grandfatherClock,
  mattress,
};
