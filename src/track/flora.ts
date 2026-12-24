/**
 * Everything that grows (or lies about) beside the track: trees, bushes,
 * cacti, crops, flowers, rocks. Each entry draws one variant of a model; the
 * scenery stamps thousands of copies of them. See `PropArt` in catalogue.ts.
 */
import * as THREE from 'three';
import { glow, sculpt } from './sculpt';
import type { Paint } from './sculpt';

type Draw = (seed: number) => THREE.BufferGeometry;
const TAU = Math.PI * 2;

/** A trunk with a crown of overlapping leaf clumps. */
function leafy(seed: number, leaves: readonly Paint[], bark: Paint, height: number, spread: number, fruit?: number): THREE.BufferGeometry {
  const { s, rng } = sculpt(seed);
  const crown = height * 0.62;
  s.tube(0.16, 0.3, height * 0.55, 6, [0, 0, 0], bark, { rot: [rng.range(-0.05, 0.05), 0, rng.range(-0.05, 0.05)] });
  for (const side of [-1, 1]) s.tube(0.07, 0.12, height * 0.28, 5, [0, height * 0.32, 0], bark, { rot: [rng.range(-0.4, 0.4), 0, side * 0.75] });
  s.blob([spread * 0.62, height * 0.3, spread * 0.62], [0, crown + height * 0.12, 0], leaves[0]!, { lump: 0.16 });
  const clumps = 5;
  for (let i = 0; i < clumps; i++) {
    const a = (i / clumps) * TAU + rng.range(-0.3, 0.3);
    const r = spread * rng.range(0.34, 0.46);
    const y = crown - height * 0.05 + rng.range(-0.06, 0.08) * height;
    s.blob([r, r * 0.82, r], [Math.cos(a) * spread * 0.52, y, Math.sin(a) * spread * 0.52], leaves[i % leaves.length]!, { lump: 0.18 });
    if (fruit !== undefined) for (let k = 0; k < 3; k++) s.blob(0.13, [Math.cos(a + k - 1) * (spread * 0.52 + r * 0.75), y - 0.25 + k * 0.35, Math.sin(a + k - 1) * (spread * 0.52 + r * 0.75)], fruit, { detail: 0, lump: 0 });
  }
  return s.done();
}

/** Tiers of ragged boughs. Snow lies on each as a smaller white tier on top. */
function fir(seed: number, needles: Paint, height: number, snowy: boolean, lights = false): THREE.BufferGeometry {
  const { s, rng } = sculpt(seed);
  s.tube(0.14, 0.26, height * 0.24, 6, [0, 0, 0], [0x4c3221, 0x7a5233]);
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const radius = height * (0.27 - 0.17 * t);
    const tall = height * (0.32 - 0.08 * t);
    const y = height * (0.14 + 0.62 * t);
    const turn = { jag: 0.34, rot: [rng.range(-0.04, 0.04), rng.range(0, TAU), rng.range(-0.04, 0.04)] as const };
    s.tube(0, radius, tall, 9, [0, y, 0], needles, turn);
    if (snowy) s.tube(0, radius * 0.74, tall * 0.78, 9, [0, y + tall * 0.27, 0], [0xdfeaf5, 0xffffff], turn);
    if (lights) {
      const colors = [0xff4d4d, 0xffd23f, 0x4db8ff, 0x6be36b, 0xff7ad9];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + i;
        s.blob(0.13, [Math.cos(a) * radius * 0.86, y + 0.12, Math.sin(a) * radius * 0.86], glow(colors[(k + i) % colors.length]!), { detail: 0, lump: 0 });
      }
    }
  }
  if (lights) {
    for (let k = 0; k < 5; k++) s.tube(0, 0.13, 0.55, 4, [0, height * 1.02, 0], glow(0xffd23f), { rot: [0, 0, (k / 5) * TAU] });
  }
  return s.done({ ground: 0.35 });
}

function rock(seed: number, paint: Paint, snow = 0): THREE.BufferGeometry {
  const { s, rng } = sculpt(seed);
  s.blob([1, rng.range(0.55, 0.85), rng.range(0.75, 1.1)], [0, 0.28, 0], paint, { lump: 0.3 });
  s.blob([0.5, 0.4, 0.45], [rng.range(0.6, 0.9), 0.12, rng.range(-0.5, 0.5)], paint, { lump: 0.35, detail: 0 });
  return s.done({ ground: 0.35, grain: 0.1, snow });
}

/** Blades fanning out of one spot. */
function blades(seed: number, count: number, tall: number, paint: Paint): THREE.BufferGeometry {
  const { s, rng } = sculpt(seed);
  for (let i = 0; i < count; i++) s.tube(0, 0.05, tall * rng.range(0.6, 1.1), 3, [rng.range(-0.12, 0.12), 0, rng.range(-0.12, 0.12)], paint, { rot: [rng.range(-0.5, 0.5), rng.range(0, 3), rng.range(-0.5, 0.5)] });
  return s.done({ ground: 0.3 });
}

function saguaro(seed: number, dressed: boolean): THREE.BufferGeometry {
  const { s, rng } = sculpt(seed);
  const green: Paint = [0x2f7a4b, 0x74c06a];
  const height = rng.range(3.4, 4.8);
  s.tube(0.34, 0.4, height, 9, [0, 0, 0], green);
  s.blob([0.35, 0.3, 0.35], [0, height, 0], 0x74c06a, { lump: 0 });
  // Pale ribs down the trunk.
  for (let i = 0; i < 6; i++) s.box([0.05, height * 0.94, 0.05], [Math.cos((i / 6) * TAU) * 0.38, 0.1, Math.sin((i / 6) * TAU) * 0.38], [0x4c9a59, 0xb7e08f]);
  for (const side of [-1, 1]) {
    const y = height * rng.range(0.34, 0.58);
    const up = height * rng.range(0.22, 0.36);
    s.tube(0.21, 0.23, 0.85, 7, [0, y, 0], green, { rot: [(side * Math.PI) / 2, 0, 0] });
    s.blob(0.24, [0, y, side * 0.85], 0x4c9a59, { lump: 0 });
    s.tube(0.19, 0.23, up, 7, [0, y, side * 0.85], green);
    s.blob([0.2, 0.2, 0.2], [0, y + up, side * 0.85], 0x74c06a, { lump: 0 });
    s.blob([0.16, 0.1, 0.16], [0, y + up + 0.2, side * 0.85], 0xff5fa2, { detail: 0 });
  }
  if (!dressed) {
    s.blob([0.2, 0.13, 0.2], [0.05, height + 0.32, 0], 0xff5fa2, { detail: 0 });
    return s.done();
  }
  // The other sort of cactus: sombrero, shades, moustache.
  s.tube(1.05, 1.1, 0.09, 12, [0, height + 0.12, 0], 0xe9b44c);
  s.torus(1.05, 0.07, [0, height + 0.2, 0], 0xd9342b, { rot: [Math.PI / 2, 0, 0], sides: 4 });
  s.tube(0.26, 0.45, 0.62, 9, [0, height + 0.18, 0], [0xe9b44c, 0xf6cf73]);
  s.tube(0.46, 0.47, 0.14, 9, [0, height + 0.2, 0], 0x2f8f6b);
  for (const side of [-1, 1]) {
    s.box([0.08, 0.2, 0.26], [0.36, height - 0.42, side * 0.17], 0x1d1e24);
    s.box([0.1, 0.1, 0.3], [0.38, height - 0.72, side * 0.14], 0x3a2417, { rot: [side * 0.45, 0, 0] });
  }
  return s.done();
}

const OAKS: Paint[][] = [
  [[0x3f8f3f, 0x9bd45a], [0x357f3b, 0x86c653], [0x4a9a42, 0xb1e067]],
  [[0x2f8a57, 0x7fd07a], [0x2a7a50, 0x6cc26e], [0x379660, 0x97dc86]],
  [[0x6a9a2f, 0xd3e05c], [0x5d8c2d, 0xbcd350], [0x78a836, 0xe3ea74]],
];
const CANDY: Paint[] = [[0xff5f8f, 0xffb1c8], [0x2fb7c9, 0x9aeaf0], [0xffb52e, 0xffe28a], [0x8f6bea, 0xcbb6ff], [0x55c15a, 0xb8ee8a]];

export const FLORA = {
  oak: (seed) => leafy(seed, OAKS[seed % 3]!, [0x5c3d26, 0x8a6240], 6.6 + (seed % 3) * 0.7, 2.7),
  appleTree: (seed) => leafy(seed, OAKS[0]!, [0x5c3d26, 0x8a6240], 4.4, 1.9, 0xe23b30),
  autumn: (seed) => leafy(seed, seed % 2 ? [[0xc2571e, 0xf6a53a], [0xb34a1c, 0xef8f2f]] : [[0xb98a1f, 0xf7d85a], [0xa67a1b, 0xf0c944]], [0x4c3221, 0x7a5233], 6.2, 2.4),
  birch(seed) {
    const { s, rng } = sculpt(seed);
    for (let k = 0; k < 2; k++) {
      const x = k * 0.7;
      const tall = 6.4 - k * 1.4;
      s.tube(0.08, 0.15, tall * 0.8, 6, [x, 0, k * 0.3], 0xf0ede4);
      for (let i = 1; i < 5; i++) s.tube(0.14, 0.14, 0.07, 6, [x, i * tall * 0.13 + rng.range(-0.1, 0.1), k * 0.3], 0x3d3a37);
      for (let i = 0; i < 4; i++) s.blob([0.85 - i * 0.12, 0.75, 0.85 - i * 0.12], [x + rng.range(-0.35, 0.35), tall * (0.55 + i * 0.13), k * 0.3 + rng.range(-0.35, 0.35)], [0x86b83a, 0xdbe86b], { lump: 0.2 });
    }
    return s.done();
  },
  poplar(seed) {
    const { s } = sculpt(seed);
    s.tube(0.12, 0.2, 1.4, 6, [0, 0, 0], [0x5c3d26, 0x8a6240]);
    s.blob([0.95, 3, 0.95], [0, 3.7, 0], [0x2c7a45, 0x9ad75f], { lump: 0.14 });
    s.blob([0.7, 1.9, 0.7], [0.35, 2.7, 0.3], [0x276e40, 0x7fc655], { lump: 0.16 });
    return s.done();
  },
  fir: (seed) => fir(seed, seed % 2 ? [0x1f5f4a, 0x4fae72] : [0x24694a, 0x6cbf6a], 7.5, false),
  snowFir: (seed) => fir(seed, seed % 2 ? [0x1b4f4a, 0x3f8f77] : [0x1f5a4d, 0x4b9c7d], 7.5, true),
  festiveFir: (seed) => fir(seed, [0x1b4f3a, 0x3f8f57], 8, true, true),
  /** A turned wooden toy tree: ball or cone on a dowel, on a disc. */
  toyTree(seed) {
    const { s } = sculpt(seed);
    const leaf = CANDY[seed % CANDY.length]!;
    s.tube(1.2, 1.3, 0.22, 14, [0, 0, 0], [0xd9a866, 0xf2cf94]);
    s.tube(0.2, 0.2, 2.2, 8, [0, 0.2, 0], [0xc99452, 0xf0c98c]);
    if (seed % 2) {
      s.blob(1.75, [0, 3.7, 0], leaf, { detail: 2, lump: 0 });
      s.torus(1.76, 0.1, [0, 3.7, 0], 0xffffff, { rot: [Math.PI / 2, 0, 0], sides: 4, around: 18 });
    } else {
      for (let i = 0; i < 3; i++) s.tube(i === 2 ? 0 : 0.75 - i * 0.2, 1.7 - i * 0.4, 1.5, 14, [0, 1.8 + i * 1.35, 0], leaf);
    }
    return s.done({ grain: 0.02 });
  },
  deadTree(seed) {
    const { s, rng } = sculpt(seed);
    const bark: Paint = [0x7a6650, 0xb9a487];
    s.tube(0.12, 0.3, 3.2, 6, [0, 0, 0], bark, { rot: [0.1, 0, 0.08] });
    for (let i = 0; i < 5; i++) s.tube(0.02, 0.1, rng.range(1.1, 2), 5, [-0.1, 1.5 + i * 0.4, 0.15], bark, { rot: [rng.range(-1, 1), 0, (i % 2 ? 1 : -1) * rng.range(0.5, 1.1)] });
    return s.done();
  },
  bush(seed) {
    const { s, rng } = sculpt(seed);
    const leaves = OAKS[seed % 3]!;
    for (let i = 0; i < 3; i++) s.blob([rng.range(0.6, 0.85), rng.range(0.5, 0.75), rng.range(0.6, 0.85)], [(i - 1) * 0.65, 0.42, rng.range(-0.3, 0.3)], leaves[i % 3]!, { lump: 0.2 });
    if (seed % 2) for (let i = 0; i < 9; i++) s.blob(0.08, [rng.range(-1.1, 1.1), rng.range(0.75, 1.05), rng.range(-0.5, 0.5)], 0xfff0f5, { detail: 0, lump: 0 });
    return s.done({ ground: 0.4 });
  },
  dryBush(seed) {
    const { s, rng } = sculpt(seed);
    for (let i = 0; i < 12; i++) s.tube(0, 0.05, rng.range(0.6, 1.1), 3, [0, 0.05, 0], [0x8a6a3c, 0xd8b56e], { rot: [rng.range(-1.2, 1.2), 0, rng.range(-1.2, 1.2)] });
    return s.done();
  },
  /** Tumbleweed: a scribble of hoops. */
  tumbleweed(seed) {
    const { s, rng } = sculpt(seed);
    for (let i = 0; i < 9; i++) s.torus(rng.range(0.42, 0.62), 0.025, [0, 0.6, 0], i % 2 ? 0xb58e4e : 0x94703a, { rot: [rng.range(0, 3), rng.range(0, 3), 0], sides: 3, around: 9 });
    return s.done({ ground: 0.15 });
  },
  cactus: (seed) => saguaro(seed, false),
  cactusDude: (seed) => saguaro(seed, true),
  barrelCactus(seed) {
    const { s } = sculpt(seed);
    s.blob([0.55, 0.6, 0.55], [0, 0.45, 0], [0x3c8a50, 0x9bd06c], { lump: 0.1 });
    s.blob([0.36, 0.38, 0.36], [0.6, 0.28, 0.3], [0x3c8a50, 0x9bd06c], { lump: 0.1 });
    s.blob([0.2, 0.13, 0.2], [0, 1.05, 0], 0xffc23d, { detail: 0 });
    return s.done();
  },
  tuft: (seed) => blades(seed, 6, 0.6, [0x5fae40, 0xcaf07a]),
  tallGrass: (seed) => blades(seed, 9, 1.15, [0x8a9a3a, 0xf0dd86]),
  dryTuft: (seed) => blades(seed, 6, 0.55, [0xa98544, 0xf0d694]),
  frostTuft: (seed) => blades(seed, 5, 0.6, [0x9fb7c9, 0xffffff]),
  flowers(seed) {
    const { s, rng } = sculpt(seed);
    const petals = [0xffffff, 0xffd23f, 0xff6f91, 0xb48cff, 0xff8c42][seed % 5]!;
    for (let i = 0; i < 6; i++) {
      const x = rng.range(-0.7, 0.7);
      const z = rng.range(-0.7, 0.7);
      const tall = rng.range(0.3, 0.6);
      s.tube(0.02, 0.03, tall, 3, [x, 0, z], 0x5aa845);
      s.tube(0.17, 0.04, 0.1, 5, [x, tall, z], petals).tube(0, 0.07, 0.07, 4, [x, tall + 0.1, z], 0xffc23d);
    }
    return s.done({ ground: 0.1 });
  },
  mushrooms(seed) {
    const { s, rng } = sculpt(seed);
    for (let i = 0; i < 3; i++) {
      const x = i * 0.55 - 0.5;
      const z = rng.range(-0.3, 0.3);
      const k = rng.range(0.6, 1.15);
      s.tube(0.09 * k, 0.13 * k, 0.45 * k, 6, [x, 0, z], 0xf6ead2);
      s.tube(0.05, 0.4 * k, 0.32 * k, 9, [x, 0.4 * k, z], seed % 2 ? [0xc9291f, 0xf0574a] : [0x9b5d2e, 0xd09454]);
      for (let d = 0; d < 4; d++) s.blob(0.06 * k, [x + Math.cos(d * 1.6) * 0.22 * k, 0.6 * k, z + Math.sin(d * 1.6) * 0.22 * k], 0xffffff, { detail: 0, lump: 0 });
    }
    return s.done();
  },
  pebbles(seed) {
    const { s, rng } = sculpt(seed);
    for (let i = 0; i < 5; i++) s.blob([rng.range(0.08, 0.24), rng.range(0.06, 0.14), rng.range(0.08, 0.24)], [rng.range(-0.6, 0.6), 0.04, rng.range(-0.6, 0.6)], [0x8f8a80, 0xcac4b6], { detail: 0, lump: 0.3 });
    return s.done();
  },
  rock: (seed) => rock(seed, [0x6d7680, 0xb9c2c9]),
  redRock: (seed) => rock(seed, [0x9c4526, 0xe8935a]),
  snowRock: (seed) => rock(seed, [0x66758a, 0xa9b9cb], 0.45),
  snowMound(seed) {
    const { s } = sculpt(seed);
    s.blob([1.6, 0.6, 1.2], [0, 0.05, 0], [0xcfe0ef, 0xffffff], { lump: 0.14 });
    s.blob([0.8, 0.45, 0.8], [1.2, 0.05, 0.4], [0xcfe0ef, 0xffffff], { lump: 0.14 });
    return s.done({ ground: 0.12, grain: 0.03 });
  },
  iceCrystal(seed) {
    const { s, rng } = sculpt(seed);
    for (let i = 0; i < 5; i++) {
      const tall = rng.range(1, 3.2);
      const r = tall * 0.13;
      const rot = [rng.range(-0.45, 0.45), rng.range(0, 3), rng.range(-0.45, 0.45)] as const;
      s.tube(r * 1.1, r * 0.8, tall * 0.75, 5, [0, 0, 0], [0x5fb4e0, 0xc9f0ff], { rot });
      s.add(moved(tall, r), [0xc9f0ff, 0xffffff], [0, 0, 0], { rot });
    }
    return s.done({ grain: 0.12 });
  },
  corn(seed) {
    const { s, rng } = sculpt(seed);
    s.tube(0.03, 0.05, 1.9, 4, [0, 0, 0], [0x4f8f2f, 0xa5cf4e]);
    for (let i = 0; i < 6; i++) s.tube(0, 0.08, rng.range(0.7, 1), 3, [0, 0.35 + i * 0.22, 0], [0x4f8f2f, 0x9ccc4a], { rot: [Math.sin(i * 2.4) * 0.9, 0, Math.cos(i * 2.4) * 0.9] });
    s.tube(0.03, 0.1, 0.42, 6, [0.1, 1.05, 0], [0xe0a92a, 0xffe27a], { rot: [0, 0, -0.35] });
    s.tube(0, 0.06, 0.4, 4, [0, 1.85, 0], 0xe5c878);
    return s.done();
  },
  sunflower(seed) {
    const { s } = sculpt(seed);
    const tall = 1.7 + (seed % 3) * 0.18;
    s.tube(0.035, 0.05, tall, 4, [0, 0, 0], [0x4f8f2f, 0x86bf45]);
    for (const k of [0, 1]) s.box([0.5, 0.03, 0.22], [k ? 0.2 : -0.2, 0.7 + k * 0.35, 0], 0x6bb041, { rot: [0, k * 2, 0.35] });
    // The face, tipped up the hill to watch you come.
    s.tube(0.42, 0.3, 0.05, 11, [0.05, tall, 0], [0xffb81f, 0xffdf4f], { rot: [0, 0, -1.2], jag: 0.5 });
    s.tube(0.2, 0.2, 0.1, 9, [0.06, tall, 0], 0x5b3417, { rot: [0, 0, -1.2] });
    return s.done({ ground: 0.15 });
  },
  pumpkin(seed) {
    const { s } = sculpt(seed);
    for (let i = 0; i < 7; i++) s.blob([0.2, 0.32, 0.24], [Math.cos((i / 7) * TAU) * 0.24, 0.3, Math.sin((i / 7) * TAU) * 0.24], [0xd95f13, 0xffa03a], { lump: 0 });
    s.tube(0.03, 0.07, 0.25, 5, [0, 0.55, 0], 0x5f7f2f, { rot: [0.25, 0, 0.2] });
    if (seed % 2) {
      for (const z of [-0.14, 0.14]) s.tube(0, 0.09, 0.14, 3, [0.43, 0.34, z], glow(0xffe06b), { rot: [0, Math.PI / 2, 0] });
      s.box([0.08, 0.07, 0.34], [0.43, 0.17, 0], glow(0xffe06b));
    }
    return s.done();
  },
  crops(seed) {
    const { s, rng } = sculpt(seed);
    for (let i = 0; i < 5; i++) s.tube(0, 0.12, rng.range(0.25, 0.4), 4, [0, 0, 0], [0x3d8a35, 0x9ddc5c], { rot: [Math.sin((i / 5) * TAU) * 0.7, 0, Math.cos((i / 5) * TAU) * 0.7] });
    return s.done();
  },
} satisfies Record<string, Draw>;

/** The pointed end of an ice crystal, sitting on its shaft. */
function moved(tall: number, r: number): THREE.BufferGeometry {
  return new THREE.ConeGeometry(r * 1.1, tall * 0.25, 5).translate(0, tall * 0.875, 0);
}
