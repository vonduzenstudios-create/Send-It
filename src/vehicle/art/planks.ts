/**
 * The side planks ("wings"), lying flat at real size: the root is at -X, the
 * tip at +X. `s` is half the span, `t` half the thickness, `c` half the chord.
 */
import type { PartId } from '../../core/contracts';
import { HALF_PI, Sketch, brass, cloth, glaze, matte, metal, paint, plastic, polished, rubber, shade, steel, wood } from './sketch';
import type { V2, V3 } from './sketch';

type Draw = (k: Sketch, s: number, t: number, c: number) => void;

const SIDES = [-1, 1] as const;
const FLAT: V3 = [-HALF_PI, 0, 0];

const woodPlank: Draw = (k, s, t, c) => {
  const pine = wood(0xc98f50, 0.9);
  // Split and splintered at the tip.
  k.slab(pine, [[-s, -c], [s - 0.03, -c], [s - 0.09, -c * 0.55], [s, -c * 0.3], [s - 0.05, c * 0.1], [s - 0.13, c * 0.2], [s - 0.02, c * 0.55], [s - 0.06, c], [-s, c]], t * 2, undefined, FLAT, 0.005);
  for (const [x, z, r] of [[0.12, 0.03, 0.02], [-0.18, -0.045, 0.014]] as const) {
    k.cyl(wood(0x7d4d26), r, r, 0.004, [x, t, z], undefined, 10);
    k.cyl(wood(0x5f381a), r * 0.5, r * 0.5, 0.007, [x, t, z], undefined, 8);
  }
  for (const z of SIDES) for (const x of [-s + 0.05, -s + 0.12]) k.cyl(steel(0x8a8e97), 0.009, 0.009, 0.01, [x, t + 0.002, z * c * 0.55], undefined, 7);
  // One nail nobody hammered home.
  k.at([s - 0.24, t, -c * 0.5], [0, 0, -0.45], () => {
    k.cyl(steel(0x8a8e97), 0.004, 0.004, 0.04, [0, 0.018, 0], undefined, 6);
    k.cyl(steel(0x8a8e97), 0.011, 0.011, 0.005, [0, 0.04, 0], undefined, 7);
  });
};

const scaffoldBoard: Draw = (k, s, t, c) => {
  k.box(wood(0xdcb67c, 0.85), [s * 2 - 0.02, t * 2 - 0.004, c * 2 - 0.004], undefined, undefined, 0.004);
  // Galvanised end bands, hazard paint, footprints of old plaster.
  for (const x of SIDES) {
    k.box(metal(0xb9c1cb), [0.055, t * 2, c * 2], [x * (s - 0.028), 0, 0], undefined, 0.004);
    for (const z of SIDES) k.cyl(steel(), 0.007, 0.007, 0.006, [x * (s - 0.028), t, z * c * 0.6], undefined, 6);
  }
  for (let i = 0; i < 5; i++) {
    const x = s - 0.1 - i * 0.055;
    k.slab(paint(i % 2 ? 0x25262c : 0xffc21f), [[x - 0.0275, -c - 0.001], [x + 0.0275, -c - 0.001], [x + 0.0275, c + 0.001], [x - 0.0275, c + 0.001]], t * 2 + 0.002, undefined, FLAT, 0);
  }
  for (const [x, z, r] of [[-0.3, 0.03, 0.045], [-0.22, -0.05, 0.022], [0.12, -0.03, 0.035], [0.2, 0.05, 0.016]] as const) k.cyl(matte(0xf2eee4), r, r * 1.1, 0.004, [x, t, z], undefined, 7);
};

const fencePanel: Draw = (k, s, t, c) => {
  const white = paint(0xfaf8f0);
  for (const z of [-0.5, 0.42]) k.box(shade(white, 0.86), [s * 2, t * 0.9, c * 0.2], [0, -t * 0.55, z * c]);
  const pickets = 6;
  const wide = 0.118;
  for (let i = 0; i < pickets; i++) {
    const x = -s + wide / 2 + (i * (s * 2 - wide)) / (pickets - 1);
    const top = i === 3 ? c * 0.72 : c;
    // The fourth one lost its point.
    const outline: V2[] = i === 3 ? [[-wide / 2, -c], [wide / 2, -c], [wide / 2, top - 0.05], [0.015, top], [-0.01, top - 0.07], [-wide / 2, top - 0.02]] : [[-wide / 2, -c], [wide / 2, -c], [wide / 2, top - 0.075], [0, top], [-wide / 2, top - 0.075]];
    // Points towards +Z.
    k.slab(i === 3 ? wood(0xd9c6a2) : white, outline, t * 1.05, [x, t * 0.45, 0], [HALF_PI, 0, i === 4 ? 0.03 : 0], 0.005);
    for (const z of [-0.5, 0.42]) k.cyl(steel(0x9a9ea6), 0.007, 0.007, 0.005, [x, t, z * c], undefined, 6);
  }
  // Ivy that came along for the ride.
  for (const [x, z] of [[-0.4, -0.25], [-0.36, -0.17], [-0.41, -0.1], [-0.33, -0.05], [-0.37, 0.03]] as const) k.box(matte(z > -0.12 ? 0x6bbf59 : 0x4a9c46), [0.05, 0.008, 0.045], [x, t + 0.004, z], [0.1, x * 9, 0.1], 0);
};

const ironingBoard: Draw = (k, s, t, c) => {
  // Square at the root, nosing in to a round tip.
  const outline = (inset: number): V2[] => {
    const edge: V2[] = [[-s + inset, 0.7 * c], [-s + 0.03 + inset, c - inset], [s * 0.25, c - inset], [s * 0.6, c * 0.82 - inset], [s * 0.86, c * 0.52 - inset], [s * 0.97 - inset, c * 0.22]];
    return [...edge, ...[...edge].reverse().map(([x, z]): V2 => [x, -z])];
  };
  k.slab(steel(0xaab2bd), outline(0), t, [0, 0, 0], FLAT, 0.004);
  k.slab(cloth(0x7fc6e8), outline(0.002), t * 0.95, [0, t * 0.52, 0], FLAT, 0.006);
  // Flowery cover with a scorch mark the exact shape of an iron.
  for (const [x, z, color] of [[-0.45, 0.07, 0xffffff], [-0.36, -0.08, 0xffe066], [-0.2, 0.1, 0xff8fb5], [0.32, -0.06, 0xffffff], [0.42, 0.05, 0xffe066], [-0.1, -0.11, 0xffffff], [0.2, 0.1, 0xff8fb5]] as const) {
    for (let i = 0; i < 5; i++) k.box(matte(color), [0.024, 0.004, 0.016], [x + Math.cos(i * 1.257) * 0.016, t, z + Math.sin(i * 1.257) * 0.016], [0, -i * 1.257, 0], 0);
    k.cyl(matte(0xff9f1c), 0.008, 0.008, 0.007, [x, t, z], undefined, 6);
  }
  k.slab(matte(0x6b4a34), [[-0.08, -0.044], [-0.02, -0.052], [0.045, -0.036], [0.085, -0.012], [0.095, 0], [0.085, 0.012], [0.045, 0.036], [-0.02, 0.052], [-0.08, 0.044]], 0.005, [0.06, t, -0.01], [-HALF_PI, 0, 0.3], 0);
  // Legs folded flat underneath.
  for (const z of SIDES) k.box(steel(0x8b93a0), [s * 1.5, 0.012, 0.018], [-0.05, -t + 0.005, z * c * 0.45], [0, z * 0.12, 0], 0.003);
  for (const x of SIDES) k.box(rubber(), [0.02, 0.014, c * 1.2], [x * s * 0.72 - 0.05, -t + 0.006, 0], undefined, 0.004);
};

const surfboard: Draw = (k, s, t, c) => {
  /** Half the width at a point from tail (-1) to nose (1). */
  const plan = (u: number): number => c * Math.max(0, 1 - Math.abs((u + 0.12) / (u > -0.12 ? 1.12 : 1.25)) ** 2.6) ** 0.62;
  const stations = Array.from({ length: 17 }, (_, i) => Math.sin(((i / 16) * 2 - 1) * HALF_PI) * 0.998);
  const ring = (u: number, grow: number, from = -1, to = 1): V3[] => {
    const half = Math.max(0.006, plan(u));
    const thick = t * 0.86 * (0.35 + 0.65 * (1 - Math.abs(u) ** 3));
    const kick = t * 0.12 * Math.max(0, u) ** 3;
    const across = (a: number): V3 => [u * s, kick + Math.sin(a) * thick + (Math.sin(a) >= 0 ? grow : -grow), Math.max(from * half, Math.min(to * half, Math.cos(a) * half))];
    return Array.from({ length: 14 }, (_, i) => across((i / 14) * HALF_PI * 4));
  };
  k.loft(glaze(0xfff0c9), stations.map((u) => ring(u, 0)));
  // A sunset down the middle, over a teal nose.
  const band = (from: number, to: number, color: number, grow: number): void => void k.loft(glaze(color), stations.map((u) => ring(u, grow, from, to)));
  band(-0.42, 0.42, 0xff8a3c, 0.0012);
  band(-0.27, 0.27, 0xf2503f, 0.002);
  band(-0.05, 0.05, 0xfff0c9, 0.0028);
  k.loft(glaze(0x19a7a8), stations.filter((u) => u > 0.55).map((u) => ring(u, 0.0034)));
  // Wax pad, leash and three fins under the tail.
  k.box(rubber(0x4a4f5a), [0.2, 0.008, c * 0.9], [-s * 0.74, t * 0.82, 0]);
  k.tube(plastic(0x26272d), [[-s * 0.9, t * 0.7, 0], [-s * 0.86, t * 1.1, 0.06], [-s * 0.7, t * 0.95, 0.12], [-s * 0.6, t * 0.9, 0.06]], 0.006, { segments: 12, sides: 5 });
  for (const [x, z] of [[-0.86, 0], [-0.74, 0.55], [-0.74, -0.55]] as const) k.slab(plastic(0x26272d), [[-0.06, 0], [0.06, 0], [-0.04, -0.085], [-0.075, -0.08]], 0.01, [x * s, -t * 0.55, z * c * 0.8]);
};

const ladder: Draw = (k, s, t, c) => {
  const alloy = metal(0xc6cdd6);
  for (const z of SIDES) {
    // Channel-section rails: a web with a flange top and bottom.
    k.box(alloy, [s * 2 - 0.03, t * 2 - 0.004, 0.012], [0, 0, z * (c - 0.02)], undefined, 0);
    for (const y of SIDES) k.box(alloy, [s * 2 - 0.03, 0.007, 0.032], [0, y * (t - 0.0035), z * (c - 0.016)], undefined, 0);
    for (const x of SIDES) k.box(plastic(0xe8622c), [0.07, t * 2, 0.04], [x * (s - 0.035), 0, z * (c - 0.02)]);
  }
  const rungs = 8;
  for (let i = 0; i < rungs; i++) {
    const x = -s + 0.13 + (i * (s * 2 - 0.26)) / (rungs - 1);
    k.cyl(alloy, 0.015, 0.015, c * 2 - 0.04, [x, 0, 0], [HALF_PI, 0, 0], 10);
    for (const z of SIDES) k.cyl(steel(), 0.021, 0.021, 0.008, [x, 0, z * (c - 0.028)], [HALF_PI, 0, 0], 10);
  }
  // The label nobody reads.
  k.box(plastic(0xffc531), [0.2, t * 1.1, 0.004], [-0.3, 0, c - 0.012], undefined, 0);
  k.box(matte(0x26272d), [0.13, 0.006, 0.006], [-0.3, 0.006, c - 0.012], undefined, 0);
};

const canoePaddle: Draw = (k, s, t, c) => {
  const ash = polished(0xd9a863, 0.6);
  k.cyl(ash, t * 0.8, t * 0.95, s * 1.35, [-s * 0.27, 0, 0], [0, 0, -HALF_PI], 10);
  // T-grip.
  k.cyl(polished(0x9c5f30), t * 0.95, t * 0.95, c * 0.9, [-s + t, 0, 0], [HALF_PI, 0, 0], 10);
  const blade = (inset: number, from: number): V2[] => {
    const edge: V2[] = [[s * 0.2, t], [s * 0.34, c * 0.62], [s * 0.5, c * 0.93], [s * 0.8, c], [s * 0.94, c * 0.75], [s, c * 0.25]];
    const kept = edge.filter(([x]) => x >= from).map(([x, z]): V2 => [x - (x > s * 0.9 ? inset : 0), Math.max(0.004, z - inset)]);
    return [...kept, ...[...kept].reverse().map(([x, z]): V2 => [x, -z])];
  };
  k.slab(ash, blade(0, -1), t * 1.1, undefined, FLAT, 0.005);
  k.slab(paint(0xe8453c), blade(0.001, s * 0.75), t * 1.22, undefined, FLAT, 0.004);
  k.box(paint(0xfff3da), [0.028, t * 1.3, c * 1.92], [s * 0.7, 0, 0], undefined, 0);
  k.cyl(ash, t * 0.5, t * 0.8, s * 0.7, [s * 0.52, t * 0.15, 0], [0, 0, -HALF_PI], 8);
  for (const x of [-0.52, -0.46]) k.cyl(brass(), t * 1.0, t * 1.0, 0.012, [s * x, 0, 0], [0, 0, -HALF_PI], 10);
};

export const PLANK_ART: Record<PartId, Draw> = {
  'wood-plank': woodPlank,
  'scaffold-board': scaffoldBoard,
  'fence-panel': fencePanel,
  'ironing-board': ironingBoard,
  surfboard,
  ladder,
  'canoe-paddle': canoePaddle,
};
