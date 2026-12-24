/**
 * Everything built, parked or loitering beside the track: houses, barns, a
 * saloon, giant toys, cows, penguins, a crashed saucer. Each entry draws one
 * variant of a model standing on y = 0 with its front towards +x. Buildings
 * go on down below y = 0 on a plinth, so they can stand on a slope.
 */
import * as THREE from 'three';
import { glow, sculpt } from './sculpt';
import type { Paint, Sculpt } from './sculpt';

type Draw = (seed: number) => THREE.BufferGeometry;
const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const WHITE = 0xf7f4ea;
const DARK = 0x2a2c33;
const PANE = glow(0xffe3a0, 1.35);
const pick = <T>(list: readonly T[], seed: number): T => list[seed % list.length]!;

/** How far a building's footing reaches down into the hill. */
const PLINTH = 6;

/** A framed window on the +x face. */
function windowX(s: Sculpt, x: number, y: number, z: number, w = 0.8, h = 1, frame = WHITE): void {
  s.box([0.1, h + 0.24, w + 0.24], [x, y - 0.12, z], frame);
  s.box([0.14, h, w], [x, y, z], PANE);
  s.box([0.18, h, 0.07], [x, y, z], frame).box([0.18, 0.07, w], [x, y + h / 2, z], frame);
  s.box([0.3, 0.09, w + 0.4], [x + 0.06, y - 0.2, z], frame);
}
/** The same on the end facing up the hill (-z), or down it. */
function windowZ(s: Sculpt, x: number, y: number, z: number, w = 0.8, h = 1, frame = WHITE): void {
  s.box([w + 0.24, h + 0.24, 0.1], [x, y - 0.12, z], frame);
  s.box([w, h, 0.14], [x, y, z], PANE);
  s.box([0.07, h, 0.18], [x, y, z], frame).box([w, 0.07, 0.18], [x, y + h / 2, z], frame);
}
function door(s: Sculpt, x: number, z: number, color: number, w = 1, h = 2): void {
  s.box([0.1, h + 0.14, w + 0.28], [x, 0, z], WHITE);
  s.box([0.16, h, w], [x, 0, z], [color, color]);
  s.blob(0.07, [x + 0.12, h * 0.48, z + w * 0.34], 0xffd23f, { detail: 0, lump: 0 });
}
function chimney(s: Sculpt, x: number, z: number, y: number, tall: number, paint: Paint = [0x9c4a34, 0xc56a4b]): void {
  s.box([0.7, tall, 0.7], [x, y, z], paint).box([0.86, 0.2, 0.86], [x, y + tall, z], 0xd9cfc0);
}

function house(seed: number): THREE.BufferGeometry {
  const { s } = sculpt(seed);
  const wall = pick<Paint>([[0xe9b872, 0xffdf9f], [0x7fb8cf, 0xb8e3ee], [0xe58d86, 0xffc0b0], [0xb9cf93, 0xe2efb9], [0xc9b2dd, 0xecdcf6]], seed);
  const tiles = pick<Paint>([[0x9c3f35, 0xd2604c], [0x3d5a7a, 0x5f86ad], [0x5a4a45, 0x857069], [0x3f7a5b, 0x63a27c]], seed);
  const front = pick([0xd9342b, 0x2f6fbf, 0x3f8f5a, 0xf2a93b], seed);
  s.box([6, PLINTH + 0.3, 7.6], [0, -PLINTH, 0], [0x7d7a74, 0xb0aca3]);
  s.box([5.6, 3.1, 7.2], [0, 0.3, 0], wall);
  s.gable([5.6, 2.5, 7.2], [0, 3.4, 0], wall);
  s.roof([5.6, 2.5, 7.2], [0, 3.4, 0], tiles, 0.22, 0.55);
  // A wing with its own gable facing the road.
  s.box([2.6, 2.9, 3], [3.2, 0.3, 1.7], wall);
  s.gable([3, 1.5, 2.8], [3.2, 3.2, 1.7], wall, { rot: [0, HALF, 0] });
  for (const side of [-1, 1]) s.box([3.4, 0.2, 2.15], [3.35, 3.95, 1.7 + side * 0.93], tiles, { rot: [side * 0.78, 0, 0] });
  windowX(s, 4.52, 1.2, 1.7, 1.2, 1.1);
  door(s, 2.85, -1.1, front);
  s.box([1.5, 0.3, 2], [3.4, 0, -1.1], 0xcfc7b8).box([1.3, 0.14, 2.1], [3.3, 2.75, -1.1], tiles);
  for (const z of [-2, -0.2]) s.box([0.12, 2.5, 0.12], [3.85, 0.3, z], WHITE);
  windowX(s, 2.85, 1.2, -2.7);
  for (const x of [-1.5, 1.2]) windowZ(s, x, 1.3, -3.62);
  windowZ(s, 0, 3.7, -3.62, 0.8, 0.8);
  // Window boxes, because someone round here cares.
  for (let i = 0; i < 4; i++) s.blob(0.14, [4.72, 1.02, 1.25 + i * 0.3], pick([0xff5f8f, 0xffd23f, 0xffffff], i), { detail: 0 });
  chimney(s, -1.3, 2, 4, 2.1);
  s.tube(0.03, 0.03, 1.2, 4, [-0.4, 5.7, -2.6], 0x55585f).box([0.05, 0.05, 1], [-0.4, 6.7, -2.6], 0x55585f).box([0.05, 0.05, 0.7], [-0.4, 6.45, -2.6], 0x55585f);
  return s.done();
}

function barn(seed: number): THREE.BufferGeometry {
  const { s } = sculpt(seed);
  const wall: Paint = seed % 2 ? [0xa5281f, 0xdb4b36] : [0x9c2f24, 0xcf4f3a];
  const slate: Paint = [0x5a5f68, 0x8f97a3];
  s.box([8.3, PLINTH + 0.3, 11.3], [0, -PLINTH, 0], [0x7d7a74, 0xb0aca3]);
  s.box([8, 3.8, 11], [0, 0.3, 0], wall);
  // The gambrel: steep skirts, then a shallow cap.
  s.box([8, 2.1, 11], [0, 4.1, 0], wall, { taper: 0.999 });
  const profile: [number, number][] = [[-4, 4.1], [-2.7, 6.2], [0, 7.5], [2.7, 6.2], [4, 4.1]];
  for (let i = 0; i < 4; i++) {
    const [xa, ya] = profile[i]!;
    const [xb, yb] = profile[i + 1]!;
    const slab = new THREE.BoxGeometry(Math.hypot(xb - xa, yb - ya) + 0.35, 0.22, 12).rotateZ(Math.atan2(yb - ya, xb - xa));
    s.add(slab, slate, [(xa + xb) / 2, (ya + yb) / 2 + 0.1, 0]);
  }
  s.gable([5.4, 1.3, 11], [0, 6.2, 0], wall);
  // The doors, on the road side and the uphill end: white crosses.
  const cross = (at: (u: number, v: number) => [number, number, number], along: 'x' | 'z', w: number, h: number): void => {
    const plank = (len: number, u: number, v: number, turn: number): void => {
      const size = along === 'z' ? ([0.16, 0.2, len] as const) : ([len, 0.2, 0.16] as const);
      s.box(size, at(u, v), WHITE, { rot: along === 'z' ? [turn, 0, 0] : [0, 0, turn] });
    };
    s.box(along === 'z' ? [0.1, h, w] : [w, h, 0.1], at(0, 0), [0x8a1f18, 0xb8352a]);
    plank(w, 0, 0, 0);
    plank(w, 0, h - 0.2, 0);
    const diag = Math.hypot(w, h);
    const lean = Math.atan2(h, w);
    plank(diag, 0, h / 2, lean);
    plank(diag, 0, h / 2, -lean);
    for (const u of [-w / 2, w / 2]) s.box([0.18, h, 0.18], at(u, 0), WHITE);
  };
  for (const z of [-1.15, 1.15]) cross((u, v) => [4.05, 0.3 + v, z + u], 'z', 2.2, 3.1);
  cross((u, v) => [u, 0.3 + v, -5.56], 'x', 3.4, 3.3);
  s.box([1.7, 1.6, 0.12], [0, 4.6, -5.56], WHITE).box([1.3, 1.25, 0.18], [0, 4.77, -5.56], [0x3b2116, 0x5b3420]);
  s.box([0.16, 0.16, 1.3], [0, 6.75, -6], 0x5b3420);
  for (const z of [-3.9, 3.9]) windowX(s, 4.03, 1.6, z, 0.9, 0.9);
  // Cupola and weathercock.
  s.box([1.3, 1.2, 1.3], [0, 7.1, 0], WHITE).tube(0, 1.15, 0.9, 4, [0, 8.3, 0], slate, { rot: [0, Math.PI / 4, 0] });
  s.tube(0.03, 0.03, 0.9, 4, [0, 9, 0], DARK).box([0.05, 0.3, 0.75], [0, 9.6, 0], 0xf2a93b).tube(0, 0.16, 0.35, 4, [0, 9.75, -0.35], 0xf2a93b);
  return s.done();
}

/** Someone who came to watch: a wooden peg person with their arms up. */
function peg(s: Sculpt, seed: number, x = 0, z = 0, lift = 0): void {
  const shirt = pick([0xe8493f, 0x2f8fd8, 0xffc23d, 0x57b85a, 0x9a6bea, 0xff7ab0, 0x26b3a6], seed);
  const skin = pick([0xf6cfa4, 0xd99a6c, 0x9c633d, 0xffe0bd, 0x74462a], seed * 3 + 1);
  const hair = pick([0x3a2417, 0xe2b04a, 0x1f1d22, 0xb5502c, 0xd9d9de], seed * 5 + 2);
  s.tube(0.2, 0.3, 0.55, 8, [x, lift, z], 0x3b4660);
  s.tube(0.17, 0.3, 0.62, 8, [x, lift + 0.5, z], shirt);
  s.blob(0.25, [x, lift + 1.3, z], skin, { lump: 0 });
  if (seed % 3 === 0) s.tube(0.2, 0.27, 0.16, 8, [x, lift + 1.45, z], shirt).box([0.3, 0.05, 0.3], [x + 0.2, lift + 1.45, z], shirt);
  else s.blob([0.27, 0.17, 0.27], [x - 0.04, lift + 1.43, z], hair, { lump: 0.15 });
  for (const side of [-1, 1]) {
    s.box([0.04, 0.07, 0.05], [x + 0.23, lift + 1.29, z + side * 0.09], DARK);
    s.tube(0.055, 0.07, 0.62, 5, [x, lift + 0.95, z + side * 0.2], shirt, { rot: [side * 0.55, 0, 0] });
    s.blob(0.08, [x, lift + 1.5, z + side * 0.52], skin, { detail: 0, lump: 0 });
  }
}

export const LANDMARKS = {
  // ------------------------------------------------------------ town
  house,
  mailbox(seed) {
    const { s } = sculpt(seed);
    s.box([0.12, 1.1, 0.12], [0, 0, 0], [0x7a5233, 0xa9774a], { rot: [0.05, 0, 0.12] });
    s.box([0.62, 0.3, 0.34], [0, 1.08, 0], pick([0x2f6fbf, 0xd9342b, 0x3f8f5a], seed)).add(new THREE.CylinderGeometry(0.17, 0.17, 0.62, 8).rotateZ(HALF), pick([0x2f6fbf, 0xd9342b, 0x3f8f5a], seed), [0, 1.38, 0]);
    s.box([0.05, 0.36, 0.05], [0.1, 1.3, 0.2], 0xffc23d).box([0.2, 0.13, 0.05], [0.16, 1.58, 0.2], 0xffc23d);
    return s.done();
  },
  flamingo(seed) {
    const { s } = sculpt(seed);
    for (const z of [-0.09, 0.09]) s.tube(0.02, 0.02, 0.8, 4, [0, 0, z], 0x555a63);
    s.blob([0.4, 0.24, 0.22], [0, 0.95, 0], [0xf24a86, 0xff9ac0], { lump: 0.08 });
    s.tube(0, 0.14, 0.4, 5, [-0.3, 0.98, 0], 0xff9ac0, { rot: [0, 0, 1.1] });
    s.tube(0.05, 0.07, 0.6, 6, [0.28, 1, 0], 0xff7fae, { rot: [0, 0, -0.2] });
    s.blob([0.13, 0.1, 0.1], [0.44, 1.62, 0], 0xff9ac0, { lump: 0 }).tube(0, 0.06, 0.24, 5, [0.52, 1.6, 0], DARK, { rot: [0, 0, -2] });
    return s.done({ ground: 0.05 });
  },
  hedge(seed) {
    const { s, rng } = sculpt(seed);
    for (let i = 0; i < 4; i++) s.blob([0.5, rng.range(0.62, 0.74), 0.62], [0, 0.55, i - 1.5], [0x2f7a3f, 0x8bcf5c], { lump: 0.16 });
    return s.done({ ground: 0.4 });
  },
  picket() {
    const { s } = sculpt(1);
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * 0.4;
      s.box([0.06, 0.8, 0.22], [0, 0, z], [0xe6e2d6, 0xffffff]).tube(0, 0.155, 0.16, 4, [0, 0.8, z], WHITE, { rot: [0, Math.PI / 4, 0] });
    }
    for (const y of [0.22, 0.58]) s.box([0.05, 0.1, 2.4], [-0.05, y, 0], WHITE);
    return s.done({ ground: 0.12 });
  },
  parkedCar(seed) {
    const { s } = sculpt(seed);
    const body = pick<Paint>([[0xb83a30, 0xf2685a], [0x2a7f9f, 0x6cc6df], [0xd99a26, 0xffd566], [0x5b9a58, 0x9fd68e]], seed);
    s.box([1.8, 0.62, 3.9], [0, 0.35, 0], body, { taper: 0.96 });
    s.box([1.6, 0.62, 2], [0, 0.95, 0.25], [0xbfe3f0, 0xe8f8ff], { taper: 0.82 }).box([1.36, 0.1, 1.7], [0, 1.55, 0.25], body);
    for (const x of [-0.85, 0.85]) for (const z of [-1.2, 1.2]) s.add(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10).rotateZ(HALF), DARK, [x, 0.36, z]).add(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 8).rotateZ(HALF), 0xd9dde3, [x, 0.36, z]);
    for (const x of [-0.6, 0.6]) s.box([0.34, 0.2, 0.08], [x, 0.62, -1.95], glow(0xfff1c4)).box([0.34, 0.16, 0.08], [x, 0.62, 1.95], 0xd9342b);
    s.box([1.7, 0.12, 0.12], [0, 0.42, -1.98], 0xd9dde3);
    // Wheel clamp and ticket. It has been here a while.
    if (seed % 2) s.box([0.5, 0.03, 0.34], [0.2, 1.02, -0.9], WHITE, { rot: [-0.6, 0.2, 0] });
    return s.done();
  },
  lamp() {
    const { s } = sculpt(3);
    s.tube(0.22, 0.3, 0.5, 8, [0, 0, 0], [0x33373f, 0x4f5561]).tube(0.07, 0.12, 6.6, 8, [0, 0.4, 0], [0x3d434f, 0x6d7685]);
    s.torus(1.1, 0.07, [1.1, 7, 0], 0x6d7685, { arc: HALF, rot: [0, 0, HALF], around: 6 });
    s.box([1, 0.18, 0.42], [1.55, 8, 0], 0x4f5561, { taper: 0.75 }).box([0.8, 0.08, 0.32], [1.55, 7.92, 0], glow(0xfff0c0, 2));
    // A flower basket, council issue.
    s.box([0.7, 0.05, 0.05], [0.35, 3.9, 0], 0x4f5561).tube(0.34, 0.16, 0.26, 7, [0.62, 3.35, 0], 0x7a5233);
    for (let i = 0; i < 6; i++) s.blob(0.17, [0.62 + Math.cos(i) * 0.24, 3.68, Math.sin(i) * 0.24], pick([0xff5f8f, 0x6fbf4e, 0xffd23f], i), { detail: 0 });
    return s.done();
  },
  powerPole() {
    const { s } = sculpt(4);
    s.tube(0.13, 0.2, 9.5, 7, [0, -1, 0], [0x5c4430, 0x8d6b4b]);
    for (const y of [7.2, 8]) s.box([2.6, 0.16, 0.18], [0, y, 0], 0x7a5a3d);
    for (const x of [-1.15, 0, 1.15]) s.tube(0.07, 0.1, 0.26, 6, [x, 8.16, 0], 0x8fd0c8);
    s.tube(0.3, 0.3, 0.9, 8, [0.42, 5.9, 0], [0x7d858f, 0xb5bcc6]);
    // Shoes over the line, of course.
    s.box([0.34, 0.14, 0.14], [-0.85, 6.4, 0], 0xf4f4f0).box([0.34, 0.14, 0.14], [-0.7, 6.25, 0.1], 0xf4f4f0).box([0.02, 0.8, 0.02], [-0.8, 6.45, 0], WHITE);
    return s.done({ ground: 0.1 });
  },
  waterTower(seed) {
    const { s } = sculpt(seed);
    const steel: Paint = seed % 2 ? [0x6f7b87, 0xa9b6c2] : [0x7a5a3d, 0xa98256];
    for (const a of [-1, 1]) for (const b of [-1, 1]) s.box([0.28, 13, 0.28], [a * 2.3, -4, b * 2.3], steel, { rot: [-b * 0.07, 0, a * 0.07] });
    for (const y of [1.5, 4.6]) for (const k of [-1, 1]) s.box([4, 0.16, 0.16], [0, y, k * (2 - y * 0.06)], steel).box([0.16, 0.16, 4], [k * (2 - y * 0.06), y, 0], steel);
    s.tube(2.4, 2.4, 0.25, 12, [0, 8.6, 0], 0x5a5f68);
    if (seed % 2) s.blob([2.7, 2.1, 2.7], [0, 10.7, 0], [0xdfe8ee, 0xffffff], { lump: 0, detail: 2 }).torus(2.68, 0.16, [0, 10.7, 0], 0xe8493f, { rot: [HALF, 0, 0], sides: 4, around: 20 });
    else {
      s.tube(2.1, 2.2, 3.2, 12, [0, 8.8, 0], [0x8d6238, 0xc9965c]).tube(0, 2.5, 1.5, 12, [0, 12, 0], [0x5a4a45, 0x857069]);
      for (const y of [9.3, 11.3]) s.torus(2.18, 0.07, [0, y, 0], 0x4c4f57, { rot: [HALF, 0, 0], sides: 4, around: 12 });
    }
    return s.done({ ground: 0.05 });
  },
  gasStation(seed) {
    const { s } = sculpt(seed);
    s.box([11, PLINTH + 0.12, 13], [2, -PLINTH, 0], [0x7d7a74, 0xc4c0b6]);
    s.box([4.4, 3.4, 8], [-1, 0.1, 0], [0xe7e2d3, 0xfffaf0]).box([4.7, 0.7, 8.3], [-1, 3.3, 0], [0xd9342b, 0xf2554a]);
    s.box([0.14, 1.7, 3.6], [1.22, 1, -1.8], PANE).box([0.2, 0.1, 3.7], [1.22, 1.8, -1.8], WHITE);
    door(s, 1.22, 1.3, 0x2f6fbf, 1.1, 2.3);
    // The canopy and its pumps.
    s.box([4.8, 0.5, 9], [5, 4.3, 0], [0xf7f4ea, 0xffffff]).box([4.9, 0.18, 9.1], [5, 4.4, 0], 0xe8493f).box([3.8, 0.06, 7.6], [5, 4.26, 0], glow(0xfff6dc));
    for (const z of [-3, 3]) {
      s.box([0.34, 4.2, 0.34], [5, 0.1, z], 0xd9dde3);
      for (const x of [4, 6]) {
        s.box([0.6, 1.5, 0.8], [x, 0.1, z], [0xc92f26, 0xf2685a], { taper: 0.92 }).box([0.64, 0.4, 0.55], [x, 0.95, z], 0xeaf6ff);
        s.blob(0.32, [x, 1.95, z], glow(0xffffff, 1.2), { lump: 0 });
      }
    }
    return s.done();
  },
  donutShop(seed) {
    const { s } = sculpt(seed);
    s.box([6.4, PLINTH + 0.2, 7.4], [0, -PLINTH, 0], [0x7d7a74, 0xb0aca3]);
    s.box([5, 3.2, 6.4], [0, 0.2, 0], [0x7fd0c8, 0xc9f2ea]).box([5.3, 0.4, 6.7], [0, 3.4, 0], 0xff7fae);
    for (let i = 0; i < 8; i++) s.box([1.3, 0.12, 0.8], [2.95, 2.6, i * 0.8 - 2.8], i % 2 ? WHITE : 0xff7fae, { rot: [0, 0, -0.45] });
    s.box([0.12, 1.4, 3.2], [2.52, 1, 1.2], PANE);
    door(s, 2.55, -1.9, 0xff5f8f);
    // The donut. You cannot miss it. People have tried.
    s.torus(1.6, 0.78, [0, 6, 0], [0xc98a45, 0xeab676], { rot: [0, HALF * 0.6, 0], sides: 8, around: 16 }).torus(1.6, 0.8, [0.1, 6.06, -0.05], [0xff5f9f, 0xff9fcb], { rot: [0, HALF * 0.6, 0], sides: 8, around: 16 });
    for (let i = 0; i < 18; i++) {
      const a = i * 0.9;
      for (const side of [-1, 1]) s.box([0.1, 0.3, 0.1], [Math.cos(a) * 1.6 * 0.59 + side * 0.66, 5.9 + Math.sin(a) * 1.6, -Math.cos(a) * 1.6 * 0.81 + side * 0.48], pick([0xffd23f, 0x4db8ff, 0xffffff, 0x6be36b], i), { rot: [i, 0, i * 2] });
    }
    return s.done();
  },
  /** A blank hoarding on legs; the slogan is stuck on by signs.ts. */
  billboard() {
    const { s } = sculpt(13);
    for (const z of [-2.4, 2.4]) s.box([0.24, 7, 0.24], [-0.12, -3.4, z], [0x5c4430, 0x9a7146]).box([0.16, 4, 0.16], [-0.9, -1.4, z], 0x7a5a3d, { rot: [0, 0, -0.36] });
    s.box([0.16, 3.7, 7.2], [0, 2.1, 0], [0xd8d2c2, 0xf7f4ea]);
    for (const y of [2.02, 5.72]) s.box([0.3, 0.16, 7.5], [0.02, y, 0], 0x7a5233);
    for (const z of [-3.68, 3.68]) s.box([0.3, 3.8, 0.16], [0.02, 2.02, z], 0x7a5233);
    s.box([0.8, 0.1, 7.2], [0.5, 1.9, 0], [0x8d6b4b, 0xb98a5a]);
    for (const z of [-2.2, 0, 2.2]) s.box([0.7, 0.06, 0.06], [0.4, 5.95, z], 0x3d434f).box([0.24, 0.14, 0.5], [0.78, 5.86, z], glow(0xfff0c0, 1.6));
    return s.done({ ground: 0.05 });
  },
  peg(seed) {
    const { s } = sculpt(seed);
    peg(s, seed);
    return s.done({ ground: 0.1 });
  },
  grandstand(seed) {
    const { s } = sculpt(seed);
    for (let row = 0; row < 4; row++) s.box([1.3, PLINTH + 0.7 * (row + 1), 12], [-row * 1.3, -PLINTH, 0], [0x5f6b7a, row % 2 ? 0xdfe5ea : 0xb9c4cf]);
    for (const z of [-6, -2, 2, 6]) s.box([0.18, 4.4, 0.18], [-4.4, 2, z], 0x5f6b7a);
    for (let i = 0; i < 12; i++) s.box([6, 0.12, 1.02], [-2.1, 6.2, i * 1.02 - 5.6], i % 2 ? 0xffffff : 0xe8493f, { rot: [0, 0, -0.16] });
    for (let i = 0; i < 13; i++) s.tube(0, 0.36, 0.7, 3, [0.9, 5.8, i * 0.95 - 5.7], pick([0xffd23f, 0x4db8ff, 0xff7ad9, 0x6be36b], i), { rot: [Math.PI, 0, 0] });
    return s.done();
  },

  // ------------------------------------------------------------ farm
  barn,
  silo(seed) {
    const { s } = sculpt(seed);
    s.tube(1.9, 1.9, 9 + PLINTH, 14, [0, -PLINTH, 0], [0x8f99a5, 0xdfe6ec]);
    for (let i = 0; i < 5; i++) s.torus(1.92, 0.06, [0, 1.2 + i * 1.7, 0], 0x7d8793, { rot: [HALF, 0, 0], sides: 4, around: 14 });
    s.blob([1.98, 1.5, 1.98], [0, 9, 0], [0xa5281f, 0xef6a55], { lump: 0, detail: 2 });
    for (let i = 0; i < 12; i++) s.box([0.08, 0.08, 0.6], [1.98, 0.6 + i * 0.7, 0], DARK);
    for (const z of [-0.3, 0.3]) s.box([0.08, 8.4, 0.08], [1.98, 0.3, z], DARK);
    return s.done();
  },
  windmill(seed) {
    const { s } = sculpt(seed);
    s.tube(1.5, 2.6, 8.5, 8, [0, 0, 0], [0xd9cdb6, 0xfff7e6]).tube(2.7, 3, PLINTH + 0.8, 8, [0, -PLINTH, 0], [0x7d7a74, 0xb0aca3]);
    s.tube(0, 1.9, 1.9, 8, [0, 8.5, 0], [0x7a3b2b, 0xb8583e]);
    s.box([0.18, 2.1, 1.1], [2.4, 0.8, 0], 0x5b3420, { rot: [0, 0, 0.12] });
    for (const y of [3.4, 5.8]) windowX(s, 2.35 - y * 0.115, y, 0, 0.6, 0.8);
    // A balcony, for shouting from.
    s.torus(2.35, 0.1, [0, 3.2, 0], 0x7a5233, { rot: [HALF, 0, 0], sides: 4, around: 8 }).tube(2.4, 2.3, 0.14, 8, [0, 2.6, 0], 0xa9774a);
    s.tube(0.2, 0.2, 1.4, 7, [1, 8.9, 0], 0x5b3420, { rot: [0, 0, -HALF] });
    return s.done();
  },
  /** The windmill's sails, turning about x, centred on the origin. */
  sails() {
    const { s } = sculpt(8);
    s.blob([0.3, 0.42, 0.42], [0, 0, 0], 0xe8493f, { lump: 0 });
    for (let i = 0; i < 4; i++) {
      const arm = (w: number, tall: number, deep: number, up: number, out: number, color: number): void => {
        s.add(new THREE.BoxGeometry(w, tall, deep).translate(0, up, out).rotateX(i * HALF), color);
      };
      arm(0.14, 5, 0.16, 2.5, 0, 0x7a5233);
      arm(0.06, 3.8, 1.15, 3.05, 0.6, i % 2 ? 0xfff7e6 : 0xf08a6a);
      for (let k = 0; k < 4; k++) arm(0.1, 0.09, 1.2, 1.3 + k * 1.15, 0.6, 0x7a5233);
    }
    return s.done({ ground: 0 });
  },
  cow(seed) {
    const { s, rng } = sculpt(seed);
    const hide = pick<Paint>([[0xe9e6df, 0xffffff], [0xb8683a, 0xd9894f], [0xe9e6df, 0xffffff]], seed);
    const patch = seed % 3 === 1 ? WHITE : 0x2a2622;
    s.box([1.9, 0.95, 0.95], [0, 0.75, 0], hide, { taper: 0.88 });
    for (let i = 0; i < 4; i++) s.blob([rng.range(0.24, 0.4), rng.range(0.2, 0.32), 0.06], [rng.range(-0.7, 0.6), rng.range(1.1, 1.45), i % 2 ? 0.46 : -0.46], patch, { lump: 0.3 });
    for (const x of [-0.72, 0.72]) for (const z of [-0.3, 0.3]) s.box([0.22, 0.8, 0.22], [x, 0, z], hide).box([0.24, 0.16, 0.24], [x, 0, z], 0x3a2a22);
    s.box([0.62, 0.55, 0.5], [1.25, 1.35, 0], hide).box([0.3, 0.32, 0.54], [1.6, 1.36, 0], [0xf0a5a0, 0xffc7c2]);
    for (const z of [-1, 1]) {
      s.box([0.12, 0.14, 0.34], [1.1, 1.72, z * 0.4], patch).tube(0, 0.06, 0.26, 5, [1.2, 1.88, z * 0.16], 0xf2e6c8);
      s.box([0.05, 0.13, 0.1], [1.56, 1.66, z * 0.15], DARK);
    }
    s.box([0.06, 0.8, 0.06], [-0.98, 0.85, 0], hide, { rot: [0, 0, 0.12] }).blob(0.1, [-1.02, 0.82, 0], patch, { detail: 0 });
    s.blob([0.22, 0.14, 0.2], [-0.45, 0.74, 0], 0xffb8b2, { lump: 0 });
    if (seed % 4 === 3) s.tube(0.03, 0.02, 0.4, 3, [1.75, 1.42, 0.12], 0x6fbf4e, { rot: [0.3, 0, -1.5] });
    return s.done();
  },
  sheep(seed) {
    const { s, rng } = sculpt(seed);
    const black = seed % 5 === 4;
    const wool: Paint = black ? [0x33303a, 0x55515f] : [0xd9d4c8, 0xffffff];
    for (let i = 0; i < 7; i++) s.blob(rng.range(0.3, 0.4), [Math.cos(i * 0.9) * 0.38, 0.82 + (i % 2) * 0.18, Math.sin(i * 0.9) * 0.24], wool, { lump: 0.2, detail: i % 2 });
    for (const x of [-0.32, 0.32]) for (const z of [-0.18, 0.18]) s.box([0.11, 0.55, 0.11], [x, 0, z], 0x2f2b30);
    s.blob([0.26, 0.22, 0.2], [0.78, 1.05, 0], 0x3a353b, { lump: 0 }).blob([0.2, 0.14, 0.22], [0.66, 1.26, 0], wool);
    for (const z of [-1, 1]) s.box([0.08, 0.08, 0.24], [0.68, 1.08, z * 0.27], 0x3a353b, { rot: [z * 0.4, 0, 0] }).blob(0.045, [0.98, 1.12, z * 0.1], WHITE, { detail: 0, lump: 0 });
    return s.done();
  },
  chicken(seed) {
    const { s } = sculpt(seed);
    const down = pick<Paint>([[0xe9e2d2, 0xffffff], [0xa5552b, 0xd98a4a]], seed);
    s.blob([0.27, 0.22, 0.19], [0, 0.42, 0], down).blob([0.13, 0.15, 0.12], [0.24, 0.66, 0], down, { lump: 0 }).tube(0, 0.15, 0.3, 5, [-0.2, 0.46, 0], down, { rot: [0, 0, 0.8] });
    s.box([0.16, 0.1, 0.04], [0.24, 0.79, 0], 0xe8332b).tube(0, 0.05, 0.14, 4, [0.35, 0.66, 0], 0xffa92b, { rot: [0, 0, -HALF] });
    for (const z of [-0.07, 0.07]) s.box([0.03, 0.24, 0.03], [0, 0, z], 0xffa92b);
    return s.done();
  },
  tractor(seed) {
    const { s } = sculpt(seed);
    const body: Paint = seed % 2 ? [0x2f7f3a, 0x5fbf58] : [0xb8302a, 0xef5a4a];
    s.box([2, 0.8, 0.9], [0.75, 0.8, 0], body, { taper: 0.94 }).box([1.3, 0.7, 1.3], [-0.75, 0.75, 0], body);
    s.box([1.1, 1.2, 1.2], [-0.75, 1.45, 0], [0xbfe3f0, 0xe8f8ff], { taper: 0.9 }).box([1.4, 0.14, 1.5], [-0.75, 2.65, 0], body);
    s.tube(0.07, 0.07, 1.1, 6, [1.2, 1.55, 0.2], 0x3a3d45).tube(0.1, 0.07, 0.2, 6, [1.2, 2.6, 0.2], 0x3a3d45);
    const wheel = (x: number, z: number, r: number): void => {
      s.add(new THREE.CylinderGeometry(r, r, 0.42, 12).rotateX(HALF), [0x1f2024, 0x3b3d44], [x, r, z]).add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.46, 8).rotateX(HALF), 0xffc23d, [x, r, z]);
    };
    for (const z of [-1, 1]) {
      wheel(-0.85, z * 0.85, 0.95);
      wheel(1.35, z * 0.6, 0.5);
    }
    s.box([0.1, 0.45, 0.7], [1.76, 1, 0], DARK);
    for (const z of [-0.28, 0.28]) s.blob(0.12, [1.8, 1.45, z], glow(0xfff1c4), { detail: 0, lump: 0 });
    return s.done();
  },
  hayRoll(seed) {
    const { s } = sculpt(seed);
    const roll = new THREE.CylinderGeometry(1, 1, 1.5, 14).rotateX(HALF);
    s.add(roll, [0xb98a2b, 0xf6d877], [0, 0.95, 0]);
    for (const z of [-0.76, 0.76]) for (const r of [0.75, 0.4]) s.torus(r, 0.045, [0, 0.95, z], 0xb98a2b, { sides: 3, around: 10 });
    for (const z of [-0.4, 0.4]) s.torus(1.01, 0.03, [0, 0.95, z], 0xfff1c4, { sides: 3, around: 14 });
    return s.done();
  },
  railFence() {
    const { s } = sculpt(5);
    for (const z of [-1.5, 1.5]) s.box([0.18, 1.75, 0.18], [0, -0.5, z], [0x7a5a3d, 0xb08a5e], { rot: [0.04, 0, 0.03] });
    for (const y of [0.35, 0.8]) s.box([0.08, 0.15, 3.2], [0.08, y, 0], [0x9a7446, 0xc79c67], { rot: [y > 0.5 ? 0.02 : -0.02, 0, 0] });
    return s.done();
  },
  scarecrow(seed) {
    const { s } = sculpt(seed);
    s.box([0.12, 2.3, 0.12], [0, 0, 0], 0x7a5233).box([0.12, 0.12, 2.2], [0, 1.65, 0], 0x7a5233);
    s.box([0.42, 0.95, 0.75], [0, 1.05, 0], [0x2f5fa5, 0x4f8fd8]).box([0.3, 0.3, 1.9], [0, 1.6, 0], [0xb8302a, 0xe0524a]).box([0.14, 0.2, 0.2], [0.18, 1.2, 0.1], 0xffc23d);
    for (const z of [-1, 1]) for (let i = 0; i < 3; i++) s.tube(0, 0.05, 0.3, 3, [0, 1.75, z * 0.95], 0xf0cf6a, { rot: [z * (1.1 + i * 0.4), 0, (i - 1) * 0.4] });
    s.blob(0.3, [0, 2.3, 0], [0xd8b56e, 0xf6dfa6], { lump: 0.06 });
    s.tube(0.55, 0.6, 0.07, 9, [0, 2.45, 0], 0x7a4a2a).tube(0.08, 0.32, 0.55, 8, [-0.02, 2.5, 0], [0x7a4a2a, 0xa36b41], { rot: [0, 0, 0.2] });
    for (const z of [-0.1, 0.1]) s.blob(0.05, [0.27, 2.36, z], DARK, { detail: 0, lump: 0 });
    s.box([0.05, 0.05, 0.24], [0.28, 2.16, 0], DARK);
    // The crow is not impressed.
    s.blob([0.18, 0.14, 0.12], [0, 1.95, 0.8], 0x1f1f28, { lump: 0 }).blob(0.09, [0.14, 2.08, 0.8], 0x1f1f28, { lump: 0 }).tube(0, 0.04, 0.12, 4, [0.2, 2.08, 0.8], 0xffa92b, { rot: [0, 0, -HALF] });
    return s.done();
  },
  outhouse(seed) {
    const { s } = sculpt(seed);
    s.box([1.4, 2.4, 1.4], [0, -0.2, 0], [0x7a5233, 0xb98a5a], { rot: [0.04, 0, 0.06] }).box([1.9, 0.14, 1.8], [0.1, 2.25, 0], [0x5a4a45, 0x857069], { rot: [0, 0, -0.16] });
    s.box([0.08, 1.8, 0.95], [0.72, 0, 0], [0x9a7446, 0xd0a56c], { rot: [0, -0.35, 0.06] });
    s.torus(0.13, 0.05, [0.82, 1.5, 0.16], DARK, { rot: [0, HALF, 0], arc: Math.PI, sides: 4, around: 6 });
    return s.done();
  },

  // ------------------------------------------------------------ desert
  saloon(seed) {
    const { s } = sculpt(seed);
    const wood: Paint = seed % 2 ? [0x8a5a35, 0xc98f5c] : [0x7a4f3a, 0xb97f5e];
    s.box([7.4, PLINTH + 0.4, 8.6], [0.8, -PLINTH, 0], [0x6b4a30, 0x9a7146]);
    s.box([5, 4.2, 8], [-0.4, 0.4, 0], wood);
    // The false front, much grander than the shed behind it.
    s.box([0.4, 6, 8.4], [2.2, 0.4, 0], wood).box([0.5, 1.2, 5], [2.2, 6.3, 0], wood).box([0.6, 0.25, 8.8], [2.2, 6.2, 0], WHITE).box([0.6, 0.25, 5.4], [2.2, 7.4, 0], WHITE);
    s.box([0.16, 1.2, 5.6], [2.46, 4.75, 0], [0xa5281f, 0xd0432f]);
    for (let i = 0; i < 6; i++) s.box([0.12, 0.6, 0.42], [2.56, 5.05, i * 0.82 - 2.05], 0xffd98a);
    s.box([2.2, 0.16, 8.6], [3.4, 3.7, 0], [0x7a3b2b, 0xa8553c], { rot: [0, 0, -0.12] });
    for (const z of [-4, -1.4, 1.4, 4]) s.box([0.18, 3.3, 0.18], [4.2, 0.4, z], WHITE);
    for (const z of [-0.45, 0.45]) s.box([0.1, 1.1, 0.8], [2.46, 0.95, z], [0xc9723a, 0xf0a05e], { rot: [0, z * 0.7, 0] });
    s.box([0.06, 2.3, 1.8], [2.42, 0.4, 0], 0x2a1a12);
    for (const z of [-2.7, 2.7]) windowX(s, 2.44, 1.4, z, 1.1, 1.3);
    s.tube(0.42, 0.42, 0.9, 9, [3.6, 0.4, 3.2], [0x7a5233, 0xb98a5a]).torus(0.43, 0.04, [3.6, 0.85, 3.2], DARK, { rot: [HALF, 0, 0], sides: 3 });
    return s.done();
  },
  shack(seed) {
    const { s } = sculpt(seed);
    s.box([3.8, 2.6 + PLINTH, 4.4], [0, -PLINTH, 0], [0x7a5a3d, 0xc09a6c]).box([4.6, 0.16, 5.2], [0, 2.75, 0], [0x8f4b36, 0xc26b4c], { rot: [0.03, 0, 0.12] });
    door(s, 1.92, 0.8, 0x4f8f8a);
    windowX(s, 1.92, 1, -1.1, 0.8, 0.8);
    s.box([0.1, 0.18, 1.6], [1.98, 1.2, -1.1], 0x7a5233, { rot: [0.5, 0, 0] });
    s.tube(0.12, 0.12, 1.6, 6, [-1, 2.6, 1], 0x4c4f57, { rot: [0.1, 0, 0] }).tube(0, 0.28, 0.2, 6, [-1, 4.2, 1.15], 0x4c4f57);
    return s.done();
  },
  windPump(seed) {
    const { s } = sculpt(seed);
    for (const a of [-1, 1]) for (const b of [-1, 1]) s.box([0.12, 8.6, 0.12], [a * 1, -1, b * 1], [0x6f6a62, 0xb5ada0], { rot: [-b * 0.12, 0, a * 0.12] });
    for (const y of [1.6, 3.6, 5.4]) s.box([2 - y * 0.24, 0.08, 2 - y * 0.24], [0, y, 0], 0x8a8276);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      s.box([0.04, 1.3, 0.42], [0.4, 7.7 + Math.cos(a) * 0.3, Math.sin(a) * 0.3], i % 3 ? 0xd9dde3 : 0xe8493f, { rot: [a, 0, 0], taper: 1.3 });
    }
    s.blob(0.2, [0.45, 7.7, 0], 0x4c4f57, { lump: 0 }).box([1.6, 0.08, 0.08], [-0.6, 7.7, 0], 0x4c4f57).box([0.9, 0.8, 0.05], [-1.5, 7.35, 0], 0xe8493f);
    return s.done({ ground: 0.1 });
  },
  /** The still half of a nodding donkey. */
  pumpBase() {
    const { s } = sculpt(9);
    s.box([4.6, PLINTH + 0.3, 1.8], [0, -PLINTH, 0], [0x7d7a74, 0xb0aca3]);
    for (const x of [-1, 1]) for (const z of [-0.5, 0.5]) s.box([0.18, 3.4, 0.18], [x * 0.75, 0.2, z], [0x2f5f8f, 0x4f8fc8], { rot: [-z * 0.25, 0, x * 0.2] });
    s.box([1.3, 1, 1], [-1.7, 0.3, 0], [0x2f5f8f, 0x4f8fc8]).box([0.16, 1.2, 0.5], [2, 0.3, 0], 0x4c4f57);
    return s.done();
  },
  /** Its head: turns about z at the pivot, which is the origin. Nose towards +x. */
  pumpHead() {
    const { s } = sculpt(10);
    s.box([4.2, 0.36, 0.34], [0, -0.1, 0], [0xd98a1f, 0xffc23d]);
    s.box([0.6, 1.5, 0.5], [2.2, -0.75, 0], [0xd98a1f, 0xffc23d], { rot: [0, 0, -0.1] });
    for (const z of [-1, 1]) s.blob([0.1, 0.16, 0.08], [2.4, 0.35, z * 0.26], WHITE, { lump: 0 }).blob([0.06, 0.08, 0.06], [2.46, 0.34, z * 0.31], DARK, { lump: 0, detail: 0 });
    s.box([0.7, 0.8, 0.7], [-2.1, -0.5, 0], [0x3a3d45, 0x5a5f68]);
    return s.done({ ground: 0 });
  },
  saucer(seed) {
    const { s } = sculpt(seed);
    const tip = { rot: [0.32, 0, -0.38] as const };
    s.tube(1.4, 3.4, 0.7, 14, [0, 0.9, 0], [0x8f9bb0, 0xdfe8f2], tip).tube(3.4, 1.8, 0.8, 14, [-0.3, 0.15, 0.25], [0x5f6b80, 0x8f9bb0], tip);
    s.blob([1.25, 1.15, 1.25], [0.25, 1.6, 0.2], glow(0x8cf5c8, 1.2), { lump: 0, detail: 2 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const p = new THREE.Vector3(Math.cos(a) * 3.1, 0.12, Math.sin(a) * 3.1).applyEuler(new THREE.Euler(...tip.rot));
      s.blob(0.2, [p.x, p.y + 0.95, p.z], glow(i % 2 ? 0xffe06b : 0xff6fb0, 1.8), { detail: 0, lump: 0 });
    }
    for (let i = 0; i < 9; i++) s.blob([0.8, 0.45, 0.7], [Math.cos(i * 0.7) * 3.2, 0, Math.sin(i * 0.7) * 3.2], [0xb58350, 0xe6c088], { lump: 0.3 });
    return s.done();
  },
  alien(seed) {
    const { s } = sculpt(seed);
    const skin: Paint = [0x4fae5a, 0xa5f08a];
    s.tube(0.12, 0.2, 0.8, 7, [0, 0, 0], skin).blob([0.34, 0.4, 0.38], [0, 1.1, 0], skin, { lump: 0, detail: 2 });
    for (const z of [-1, 1]) {
      s.blob([0.1, 0.16, 0.12], [0.27, 1.12, z * 0.16], 0x16161f, { lump: 0 });
      s.tube(0.03, 0.03, 0.4, 4, [0, 1.42, z * 0.12], 0x4fae5a, { rot: [z * 0.4, 0, 0] }).blob(0.07, [0, 1.8, z * 0.28], glow(0xffe06b, 1.6), { detail: 0, lump: 0 });
      s.tube(0.03, 0.05, 0.55, 5, [0, 0.62, z * 0.12], 0x4fae5a, { rot: [z * (seed % 2 ? 0.7 : 1.9), 0, 0] });
    }
    // One of them is thumbing a lift.
    if (seed % 2 === 0) s.box([0.05, 0.55, 0.9], [0.34, 0.28, 0], WHITE).box([0.07, 0.07, 0.6], [0.35, 0.6, 0], DARK).box([0.07, 0.07, 0.45], [0.35, 0.42, 0], DARK);
    return s.done();
  },
  bones(seed) {
    const { s } = sculpt(seed);
    const bone: Paint = [0xd8cbb0, 0xfff8e6];
    for (let i = 0; i < 5; i++) s.torus(0.75 - Math.abs(i - 1.5) * 0.09, 0.07, [i * -0.5, -0.05, 0], bone, { rot: [0, HALF, 0], arc: Math.PI, sides: 5, around: 8 });
    s.box([3, 0.12, 0.12], [-0.8, 0.64, 0], bone).box([0.8, 0.55, 0.55], [1.15, 0.2, 0], bone, { taper: 0.8 }).box([0.5, 0.3, 0.4], [1.65, 0.15, 0], bone);
    for (const z of [-1, 1]) s.tube(0, 0.1, 0.9, 5, [1, 0.65, z * 0.2], bone, { rot: [z * 1, 0, 0] }).blob(0.1, [1.42, 0.5, z * 0.2], DARK, { detail: 0, lump: 0 });
    return s.done();
  },
  wagonWheel() {
    const { s } = sculpt(11);
    s.torus(0.8, 0.08, [0, 0.75, 0], [0x6b4a30, 0xb98a5a], { rot: [0, HALF, -0.25], sides: 4, around: 14 });
    for (let i = 0; i < 5; i++) s.add(new THREE.BoxGeometry(0.07, 1.55, 0.07).rotateX((i / 5) * Math.PI), 0x9a7146, [0, 0.75, 0], { rot: [0, 0, -0.25] });
    return s.done();
  },

  // ------------------------------------------------------------ snow
  cabin(seed) {
    const { s } = sculpt(seed);
    const log: Paint = seed % 2 ? [0x7a4a2a, 0xb5794a] : [0x6b4430, 0xa06a48];
    const snow: Paint = [0xdfeaf5, 0xffffff];
    s.box([5.4, PLINTH + 0.3, 6.6], [0, -PLINTH, 0], [0x66758a, 0x9fb0c4]);
    for (let i = 0; i < 7; i++) {
      for (const x of [-2.5, 2.5]) s.add(new THREE.CylinderGeometry(0.24, 0.24, 6.6, 7).rotateX(HALF), log, [x, 0.5 + i * 0.42, 0]);
      for (const z of [-3, 3]) s.add(new THREE.CylinderGeometry(0.24, 0.24, 5.6, 7).rotateZ(HALF), log, [0, 0.6 + i * 0.42, z]);
    }
    s.box([4.8, 3, 5.8], [0, 0.3, 0], log).gable([5.2, 2.3, 6], [0, 3.3, 0], log);
    s.roof([5.2, 2.3, 6], [0, 3.3, 0], [0x4c3221, 0x7a5233], 0.2, 0.7);
    s.roof([5, 2.3, 5.9], [0, 3.52, 0], snow, 0.42, 0.6);
    door(s, 2.75, 1, 0xb8302a);
    windowX(s, 2.76, 1.3, -1.3, 1, 1);
    for (const x of [-1.2, 1.2]) windowZ(s, x, 1.3, -3.26);
    for (let i = 0; i < 9; i++) s.tube(0, 0.08, 0.3 + (i % 3) * 0.16, 4, [3.05, 2.95, i * 0.75 - 3], 0xc9f0ff, { rot: [Math.PI, 0, 0] });
    for (let i = 0; i < 12; i++) s.blob(0.1, [3.1, 3.02, i * 0.58 - 3.2], glow(pick([0xff4d4d, 0xffd23f, 0x4db8ff, 0x6be36b], i)), { detail: 0, lump: 0 });
    chimney(s, -1.2, 1.4, 4, 2.2, [0x66758a, 0xa9b9cb]);
    s.blob([0.5, 0.22, 0.5], [-1.2, 6.4, 1.4], snow);
    s.torus(0.34, 0.1, [2.9, 1.7, 1], 0x3f8f57, { rot: [0, HALF, 0], sides: 5 }).blob(0.1, [3, 1.38, 1], 0xe8332b, { detail: 0 });
    return s.done();
  },
  igloo(seed) {
    const { s } = sculpt(seed);
    s.blob([2.3, 2, 2.3], [0, 0, 0], [0xb9d6ea, 0xffffff], { lump: 0.02, detail: 2 }).add(new THREE.CylinderGeometry(0.95, 0.95, 1.7, 10).rotateZ(HALF), [0xb9d6ea, 0xf2faff], [2.3, 0.15, 0]);
    s.add(new THREE.CylinderGeometry(0.66, 0.66, 0.1, 10).rotateZ(HALF), glow(0xffb84d, 1.3), [3.16, 0.2, 0]);
    s.box([0.05, 1.3, 0.05], [-0.4, 1.9, 0], 0x7a5233).box([0.04, 0.4, 0.7], [-0.4, 2.8, 0.35], 0xe8493f);
    return s.done({ grain: 0.09 });
  },
  penguin(seed) {
    const { s } = sculpt(seed);
    s.blob([0.34, 0.52, 0.36], [0, 0.55, 0], [0x1f2430, 0x39415a], { lump: 0.03 }).blob([0.26, 0.42, 0.28], [0.12, 0.5, 0], WHITE, { lump: 0 }).blob([0.25, 0.24, 0.25], [0.02, 1.15, 0], 0x2a3042, { lump: 0 });
    s.tube(0, 0.07, 0.22, 5, [0.24, 1.12, 0], 0xffa92b, { rot: [0, 0, -HALF] });
    for (const z of [-1, 1]) {
      s.blob([0.16, 0.05, 0.12], [0.12, 0.05, z * 0.15], 0xffa92b, { detail: 0, lump: 0 }).blob(0.04, [0.24, 1.22, z * 0.1], WHITE, { detail: 0, lump: 0 });
      s.box([0.2, 0.55, 0.07], [0, 0.5, z * 0.36], 0x1f2430, { rot: [z * (seed % 2 ? -0.9 : -2.4), 0, 0], taper: 0.5 });
    }
    if (seed % 3 === 0) s.torus(0.22, 0.08, [0, 0.93, 0], 0xe8493f, { rot: [HALF, 0, 0], sides: 5 }).box([0.08, 0.45, 0.14], [0.26, 0.5, 0.14], 0xe8493f);
    if (seed % 3 === 1) s.tube(0.2, 0.26, 0.16, 8, [0, 1.3, 0], 0x4db8ff).tube(0.04, 0.2, 0.26, 8, [0, 1.44, 0], 0x4db8ff).blob(0.08, [0, 1.72, 0], WHITE, { detail: 0 });
    return s.done({ ground: 0.1 });
  },
  snowman(seed) {
    const { s } = sculpt(seed);
    const snow: Paint = [0xcfe0ef, 0xffffff];
    s.blob([0.85, 0.75, 0.85], [0, 0.6, 0], snow, { lump: 0.04, detail: 2 }).blob(0.6, [0, 1.65, 0], snow, { lump: 0.04, detail: 2 });
    // Headless ones keep theirs in their hands.
    const lost = seed % 4 === 3;
    const head: [number, number, number] = lost ? [0.7, 1.55, 0] : [0, 2.5, 0];
    s.blob(0.42, head, snow, { lump: 0.03, detail: 2 }).tube(0, 0.08, 0.5, 6, [head[0] + 0.38, head[1], head[2]], 0xff7a1a, { rot: [0, 0, -HALF] });
    for (const z of [-1, 1]) {
      s.blob(0.06, [head[0] + 0.37, head[1] + 0.14, z * 0.15], DARK, { detail: 0, lump: 0 });
      s.tube(0.02, 0.05, lost ? 0.95 : 1.1, 4, [0, 1.75, z * 0.5], 0x6b4a2b, { rot: [z * (lost ? 1.2 : 0.8), lost ? 0 : 0, lost ? -0.9 : 0] });
    }
    for (let i = 0; i < 3; i++) s.blob(0.06, [0.59, 1.35 + i * 0.25, 0], DARK, { detail: 0, lump: 0 });
    if (!lost) {
      s.torus(0.42, 0.11, [0, 2.12, 0], seed % 2 ? 0xe8493f : 0x2f8fd8, { rot: [HALF, 0, 0], sides: 5 });
      if (seed % 2) s.tube(0.48, 0.48, 0.06, 10, [0, 2.78, 0], DARK).tube(0.3, 0.32, 0.55, 10, [0, 2.8, 0], DARK).tube(0.325, 0.33, 0.12, 10, [0, 2.86, 0], 0xe8493f);
      else s.tube(0.33, 0.4, 0.4, 10, [0, 2.68, 0], [0x9aa3ad, 0xdfe5ea]);
    }
    return s.done({ ground: 0.12, grain: 0.03 });
  },
  sled(seed) {
    const { s } = sculpt(seed);
    for (const z of [-0.3, 0.3]) s.box([1.6, 0.07, 0.08], [0, 0, z], 0xd9342b).torus(0.22, 0.04, [0.8, 0.25, z], 0xd9342b, { rot: [0, 0, -HALF], arc: Math.PI, sides: 4, around: 6 }).box([0.06, 0.28, 0.06], [-0.4, 0, z], 0xd9342b).box([0.06, 0.28, 0.06], [0.4, 0, z], 0xd9342b);
    for (const z of [-0.26, 0, 0.26]) s.box([1.5, 0.06, 0.22], [0, 0.28, z], [0xb98a5a, 0xe0b27c]);
    return s.done();
  },
  logPile(seed) {
    const { s } = sculpt(seed);
    [[-0.5, 0.25], [0, 0.25], [0.5, 0.25], [-0.25, 0.68], [0.25, 0.68], [0, 1.1]].forEach(([x, y]) => {
      s.add(new THREE.CylinderGeometry(0.25, 0.25, 2, 8).rotateX(HALF), [0x6b4430, 0xa06a48], [x!, y!, 0]).add(new THREE.CylinderGeometry(0.19, 0.19, 2.04, 8).rotateX(HALF), 0xe5bd86, [x!, y!, 0]);
    });
    s.blob([0.5, 0.14, 1], [0, 1.36, 0], WHITE).blob([0.3, 0.1, 0.8], [0.55, 0.62, 0], WHITE);
    return s.done();
  },
  skiGate(seed) {
    const { s } = sculpt(seed);
    const flag = seed % 2 ? 0xe8493f : 0x2f8fd8;
    for (const z of [-0.7, 0.7]) s.tube(0.04, 0.04, 2.2, 6, [0, -0.2, z], flag);
    s.box([0.04, 0.65, 1.4], [0, 1.2, 0], flag).box([0.05, 0.16, 1.4], [0, 1.45, 0], WHITE);
    return s.done({ ground: 0 });
  },
  icePond() {
    const { s } = sculpt(12);
    s.tube(4.2, 4.3, 0.3, 16, [0, -0.12, 0], [0x7fc4e6, 0xb9e8fb]);
    for (let i = 0; i < 15; i++) s.blob([1, 0.45, 0.8], [Math.cos((i / 15) * TAU) * 4.4, 0.05, Math.sin((i / 15) * TAU) * 4.4], [0xcfe0ef, 0xffffff], { lump: 0.2 });
    for (let i = 0; i < 4; i++) s.box([2.6 - i * 0.4, 0.02, 0.05], [i * 0.3 - 0.4, 0.18, i * 0.9 - 1.4], WHITE, { rot: [0, i * 0.8, 0] });
    s.tube(0.5, 0.5, 0.03, 10, [1.6, 0.17, 1.6], 0x2f6f9f);
    return s.done({ ground: 0 });
  },

  // ------------------------------------------------------------ toys, giant
  blocks(seed) {
    const { s, rng } = sculpt(seed);
    const colors = [0xe8493f, 0x2f8fd8, 0xffc23d, 0x57b85a, 0x9a6bea];
    const cube = (x: number, y: number, z: number, i: number): void => {
      const size = 2;
      const color = pick(colors, i + seed);
      const yaw = rng.range(-0.25, 0.25);
      s.box([size, size, size], [x, y, z], [0xe2b983, 0xf6dcae], { rot: [0, yaw, 0] });
      // Raised coloured panels with a chunky mark on each side.
      for (let k = 0; k < 4; k++) {
        const face = new THREE.BoxGeometry(0.1, size * 0.8, size * 0.8).translate(size / 2 + 0.02, size / 2, 0).rotateY(k * HALF + yaw);
        s.add(face, color, [x, y, z]);
        for (const bar of (i + k) % 3 === 0 ? [[0.9, 0, 0], [0.9, 0, 0.9]] : (i + k) % 3 === 1 ? [[1, -0.3, 0], [1, 0.3, 0], [0.7, 0, HALF]] : [[1, 0, HALF], [0.8, -0.38, 0]]) {
          const mark = new THREE.BoxGeometry(0.1, bar[0]!, 0.24).rotateX(bar[2]!).translate(size / 2 + 0.07, size / 2, bar[1]!).rotateY(k * HALF + yaw);
          s.add(mark, WHITE, [x, y, z]);
        }
      }
    };
    cube(0, -0.4, 0, 0);
    cube(0.2, -0.4, 2.3, 1);
    cube(-0.1, 1.6, 1.1, 2);
    if (seed % 2) cube(0.1, 3.6, 0.8, 3);
    return s.done({ grain: 0.03 });
  },
  crayon(seed) {
    const { s } = sculpt(seed);
    const c = pick<Paint>([[0xc92f3a, 0xf0525a], [0x2478c4, 0x4fa8ee], [0xe59a12, 0xffc93f], [0x3f9a48, 0x6fd06c], [0x7f4fd0, 0xab82f5], [0xff6fa5, 0xffa5c8]], seed);
    s.tube(0.62, 0.62, 5.8, 12, [0, -0.6, 0], c).tube(0.52, 0.56, 0.25, 12, [0, 5.2, 0], c).tube(0.16, 0.5, 0.95, 12, [0, 5.4, 0], c);
    for (const y of [0.7, 4.3]) s.tube(0.64, 0.64, 0.22, 12, [0, y, 0], 0x23232c);
    s.tube(0.645, 0.645, 1.3, 12, [0, 2, 0], WHITE);
    return s.done({ grain: 0.02 });
  },
  rubberDuck(seed) {
    const { s } = sculpt(seed);
    const y: Paint = [0xf0a81a, 0xffe05a];
    s.blob([2.1, 1.35, 1.6], [0, 1.1, 0], y, { lump: 0.02, detail: 2 }).blob([0.9, 0.8, 0.8], [-1.8, 1.75, 0], y, { lump: 0.02, detail: 2 }).blob(1.15, [1.1, 2.95, 0], y, { lump: 0.01, detail: 2 });
    s.blob([0.6, 0.2, 0.55], [2.2, 2.75, 0], [0xe85d1a, 0xff8f3d], { lump: 0, detail: 2 });
    for (const z of [-1, 1]) s.blob(0.24, [1.95, 3.3, z * 0.5], WHITE, { lump: 0 }).blob(0.14, [2.12, 3.32, z * 0.54], DARK, { lump: 0 }).blob([1, 0.6, 0.25], [-0.2, 1.4, z * 1.5], y, { lump: 0.02 });
    if (seed % 2) s.tube(1.2, 1.3, 0.1, 12, [1, 3.85, 0], DARK).tube(0.75, 0.8, 1.2, 12, [1, 3.9, 0], DARK).tube(0.82, 0.83, 0.25, 12, [1, 4, 0], 0xe8493f);
    return s.done({ grain: 0.02 });
  },
  ringStack(seed) {
    const { s } = sculpt(seed);
    s.tube(2.1, 2.3, 0.6, 16, [0, -0.2, 0], [0xd9a866, 0xf2cf94]).tube(0.35, 0.5, 6.2, 10, [0, 0, 0], [0xd9a866, 0xf2cf94]);
    [0xe8493f, 0xff8c2b, 0xffd23f, 0x57b85a, 0x2f8fd8, 0x9a6bea].forEach((color, i) => s.torus(1.6 - i * 0.18, 0.52 - i * 0.03, [0, 0.95 + i * 0.86, 0], color, { rot: [HALF + (i === 5 ? 0.12 : 0), 0, 0], sides: 8, around: 16 }));
    s.blob(0.5, [0, 6.3, 0], 0xe8493f, { lump: 0, detail: 2 });
    return s.done({ grain: 0.02 });
  },
  spinningTop(seed) {
    const { s } = sculpt(seed);
    const rot = [0.12, 0, -0.3] as const;
    const layers: [number, number, number, number][] = [[0.1, 0, 0.5, 0xd9dde3], [1.7, 0.1, 1.3, 0xe8493f], [2.1, 1.7, 0.35, 0xffd23f], [1.7, 2.1, 0.45, 0x2f8fd8], [0.5, 1.7, 0.8, 0xe8493f], [0.18, 0.18, 1.1, 0xf2cf94], [0.35, 0.35, 0.3, 0xffd23f]];
    let y = 0;
    for (const [top, foot, tall, color] of layers) {
      s.add(new THREE.CylinderGeometry(top, foot, tall, 16).translate(0, y + tall / 2, 0), color, [0, 0, 0], { rot });
      y += tall;
    }
    return s.done({ grain: 0.02 });
  },
  dino(seed) {
    const { s } = sculpt(seed);
    const skin = pick<Paint>([[0x3f9a5a, 0x8fe07a], [0x7f5fd0, 0xbfa0ff], [0xe0702f, 0xffb066]], seed);
    s.blob([1.8, 1.25, 1.15], [0, 2, 0], skin, { lump: 0.04, detail: 2 });
    for (let i = 0; i < 5; i++) s.blob([0.62 - i * 0.06, 0.62 - i * 0.06, 0.55 - i * 0.05], [1.5 + i * 0.32, 2.6 + i * 0.62, 0], skin, { lump: 0.03 });
    s.blob([0.8, 0.45, 0.5], [3.3, 5.6, 0], skin, { lump: 0.03, detail: 2 });
    for (let i = 0; i < 5; i++) s.blob([0.6 - i * 0.1, 0.55 - i * 0.1, 0.5 - i * 0.09], [-1.6 - i * 0.55, 1.8 - i * 0.22, 0], skin, { lump: 0.03 });
    for (const x of [-0.9, 0.95]) for (const z of [-0.65, 0.65]) s.tube(0.38, 0.45, 1.9, 8, [x, -0.4, z], skin);
    for (const z of [-1, 1]) s.blob(0.15, [3.5, 5.85, z * 0.38], WHITE, { lump: 0 }).blob(0.08, [3.58, 5.87, z * 0.46], DARK, { lump: 0, detail: 0 });
    for (let i = 0; i < 7; i++) s.tube(0, 0.24, 0.5, 4, [-1.6 + i * 0.5, 2.95 - Math.abs(i - 3) * 0.13, 0], 0xffd23f);
    s.box([0.04, 0.05, 0.5], [3.98, 5.5, 0], DARK);
    return s.done({ grain: 0.02 });
  },
  castle(seed) {
    const { s } = sculpt(seed);
    const stone: Paint = [0xe7a3b8, 0xffdbe4];
    s.box([6.6, PLINTH + 0.3, 8.6], [0, -PLINTH, 0], 0xf2cf94);
    s.box([5, 4.2, 7], [0, 0, 0], stone);
    for (let i = 0; i < 6; i++) for (const x of [-2.3, 2.3]) s.box([0.5, 0.6, 0.7], [x, 4.2, i * 1.25 - 3.1], stone);
    for (const x of [-2.6, 2.6]) for (const z of [-3.6, 3.6]) {
      s.tube(1.05, 1.15, 6, 10, [x, 0, z], stone).tube(0, 1.45, 2.4, 10, [x, 6, z], pick<Paint>([[0x2f6fbf, 0x6fb5f5], [0x7f4fd0, 0xb99af8]], seed));
      s.box([0.05, 1, 0.05], [x, 8.3, z], DARK).box([0.04, 0.4, 0.7], [x, 8.9, z + 0.35], 0xffd23f);
    }
    s.box([0.2, 2.6, 1.9], [2.5, 0, 0], 0x7a5233).box([0.26, 0.2, 1.9], [2.52, 0.9, 0], DARK).box([0.26, 0.2, 1.9], [2.52, 1.9, 0], DARK);
    for (const z of [-2, 2]) windowX(s, 2.5, 2.2, z, 0.6, 1);
    return s.done({ grain: 0.03 });
  },
  jack(seed) {
    const { s } = sculpt(seed);
    const c = pick([0xe8493f, 0x2f8fd8, 0xffc23d, 0x57b85a], seed);
    for (const rot of [[0, 0, 0.6], [HALF, 0.6, 0], [0.4, 0, HALF + 0.6]] as const) {
      s.add(new THREE.CylinderGeometry(0.13, 0.13, 1.9, 7), c, [0, 0.75, 0], { rot });
      for (const end of [-0.95, 0.95]) {
        const p = new THREE.Vector3(0, end, 0).applyEuler(new THREE.Euler(...rot));
        s.blob(0.25, [p.x, p.y + 0.75, p.z], c, { lump: 0 });
      }
    }
    return s.done({ grain: 0.02 });
  },
  marble(seed) {
    const { s } = sculpt(seed);
    const c = pick<Paint>([[0x1f7fc0, 0x8fe0ff], [0xc92f6f, 0xffa5cf], [0x2f9a5a, 0xa5f5b0]], seed);
    s.blob(1, [0, 0.9, 0], c, { lump: 0, detail: 3 });
    s.torus(0.98, 0.09, [0, 0.9, 0], WHITE, { rot: [0.6, 0.5, 0], sides: 4, around: 20 });
    return s.done({ grain: 0.01 });
  },
} satisfies Record<string, Draw>;
