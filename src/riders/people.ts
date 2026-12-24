/**
 * The cast, sculpted: one look per character id in roster.ts. All drawn in
 * code from simple shapes. To swap one for a real model, drop a rigged
 * `<id>.glb` in `characters/`; it is used instead of the look here.
 */
import * as THREE from 'three';
import { sculptPerson } from './person';
import type { Kit, Look } from './person';
import { ball, box, chain, cone, cutout, cyl, dome, ring, star } from './sculpt';
import type { Sculptor, Vec } from './sculpt';

// Skin tones, light to deep.
const SKIN = [0xffd3b0, 0xf0b48a, 0xcf8f5e, 0xa06a42, 0x7a4c30] as const;
const INK = 0x1c1b24;
const GOLD = 0xffc83a;
const STEEL = 0xb9c2cc;

const slim = { chest: [0.165, 0.125], belly: [0.145, 0.12], hips: [0.155, 0.125] } as const;
const checks = (size: number, a: number, b: number) => (x: number, y: number, z = 0): number =>
  (Math.floor(x / size + 100) + Math.floor(y / size + 100) + Math.floor(z / size + 100)) % 2 ? a : b;
/** Hoops up the body. */
const hoops = (size: number, a: number, b: number) => (_x: number, y: number): number => (Math.floor(y / size + 100) % 2 ? a : b);

/** A row of shapes over the skull, front to back, like a mohawk. */
function crest(s: Sculptor, at: (x: number, y: number, z: number) => Vec, size: { tall: number; deep: number }, count: number, make: (t: number) => THREE.BufferGeometry, paint: (i: number) => number, lift = 0.06, to = 1.5): void {
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = THREE.MathUtils.lerp(-0.95, to, t);
    s.add(make(t), paint(i), 'Topper', at(0, Math.cos(angle) * (size.tall + lift), -Math.sin(angle) * (size.deep + lift)), [-angle, 0, 0]);
  }
}

/** Hair (or a helmet) over the back of the head from the crown to the nape, ear to ear. */
function backOfHead(s: Sculptor, k: Kit, paint: number, grow = 1.05, from = 0, to = 0.74): void {
  const { across, tall, deep } = k.size;
  s.add(new THREE.SphereGeometry(1, 10, 6, Math.PI * 0.94, Math.PI * 1.12, Math.PI * from, Math.PI * (to - from)).scale(across * grow, tall * grow, deep * grow), paint, 'Head', k.head(0, 0.01, -0.012));
}

const LOOKS: Readonly<Record<string, Look>> = {
  // ---------------------------------------------------------------- Rich Downhill: a tycoon, mostly belly
  'business-man': {
    skin: SKIN[0],
    proportions: { stance: 1.05, arms: 1.04, shoulders: 1.32 },
    body: { chest: [0.2, 0.17], belly: [0.285, 0.275], hips: [0.225, 0.205] },
    top: (x, _y, z) => (z > 0.1 && Math.abs(x) < 0.075 ? 0xf7f2e6 : 0x27305c),
    bottom: 0x3b3f52,
    sleeve: { to: 0.9, paint: 0x27305c, arm: 0.058 },
    hands: 0xfdfaf0,
    legs: { thigh: 0.098, cuff: 0.075 },
    shoes: { paint: INK, sole: 0x0f0f14 },
    head: { across: 0.24, tall: 0.255, deep: 0.235, jaw: 1.06 },
    eyes: { size: 0.066, gap: 0.09, lid: 0.55 },
    brows: { paint: 0xf4f1ea, thick: 0.036, tilt: 0.12 },
    nose: { size: 0.056, paint: 0xf2a184 },
    mouth: 'hidden',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      // Top hat, a size too small and tipped.
      s.add(cyl(0.255, 0.255, 0.026, 14), 0x23212e, 'Topper', k.head(0.02, tall * 0.72, -0.01), [0, 0, -0.12]);
      s.add(cyl(0.18, 0.16, 0.26, 14), 0x23212e, 'Topper', k.head(0.035, tall * 0.72 + 0.14, -0.01), [0, 0, -0.12]);
      s.add(cyl(0.166, 0.163, 0.055, 14), 0xc43a4b, 'Topper', k.head(0.025, tall * 0.72 + 0.045, -0.01), [0, 0, -0.12]);
      backOfHead(s, k, 0xf4f1ea, 1.05, 0.42, 0.7);
      // A moustache with its own portfolio.
      for (const side of [1, -1]) {
        s.add(ball(0.075, 0.034, 0.035), 0xf4f1ea, 'Head', k.head(side * 0.055, -tall * 0.4, deep * 0.99), [0, side * 0.3, side * -0.22]);
        s.add(cone(0.024, 0.09, 6), 0xf4f1ea, 'Head', k.head(side * 0.142, -tall * 0.36, deep * 0.88), [0, 0, side * -0.95]);
        s.add(ball(0.05, 0.08, 0.06), 0xf4f1ea, 'Head', k.head(side * across * 0.96, -0.02, 0.03));
      }
      // Monocle on a chain.
      s.add(ring(0.086, 0.011, 14), GOLD, 'Head', [-k.eye.gap, k.eye.y, k.eye.z + 0.062], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 5; i++) s.add(ball(0.011, 0.011, 0.011, 0), GOLD, 'Head', k.head(-0.17 - i * 0.012, -0.03 - i * 0.035, deep * 0.78 - i * 0.022));
      // Bow tie, waistcoat buttons, watch chain.
      const belly = 0.275;
      for (const side of [1, -1]) s.add(cone(0.05, 0.085, 4), 0xc43a4b, 'Chest', k.chest(side * 0.045, 0.06, 0.158), [0, 0, side * (Math.PI / 2)]);
      s.add(ball(0.024), 0xc43a4b, 'Chest', k.chest(0, 0.06, 0.165));
      for (const [y, z] of [[0.16, 0.258], [0.1, belly + 0.018], [0.04, belly + 0.014]] as const) s.add(ball(0.016), GOLD, 'Abdomen', [0, k.y.hips + y, k.joint('Torso').z + z]);
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        s.add(ball(0.013, 0.013, 0.013, 0), GOLD, 'Abdomen', [0.02 + t * 0.14, k.y.belly - 0.02 - Math.sin(t * Math.PI) * 0.035, k.joint('Torso').z + belly + 0.03 - t * t * 0.055]);
      }
      // Coat tails.
      for (const side of [1, -1]) s.add(cutout([[-0.09, 0.1], [0.09, 0.1], [0.05, -0.17], [-0.03, -0.17]], 0.03), 0x27305c, 'Body', [side * 0.09, k.y.hips - 0.03, k.joint('Torso').z - 0.2], [0.16, 0, side * 0.08]);
      // Spats.
      for (const [bone, side] of [['Foot.L', 1], ['Foot.R', -1]] as const) s.add(cyl(0.073, 0.082, 0.07, 8), 0xf7f2e6, bone, [side * k.joint('Foot.L').x, 0.1, k.joint('Foot.L').z]);
    },
  },

  // ---------------------------------------------------------------- Rex Lessly: mohawk, spikes, attitude
  punk: {
    skin: SKIN[1],
    body: { chest: [0.185, 0.13], belly: [0.145, 0.12], hips: [0.15, 0.12] },
    top: (x, y, z) => (z > 0.06 && Math.abs(x) < 0.07 ? hoops(0.045, 0xf4f1ea, 0xd7263d)(x, y) : 0x25232e),
    grain: 0.045,
    bottom: 0x3a3548,
    sleeve: { to: 0.12, paint: 0x25232e, cuff: 0.075 },
    legs: { thigh: 0.08, cuff: 0.06, paint: (x, y) => (checks(0.045, 0xc22a3e, 0x2b2836)(x, y)) },
    shoes: { paint: 0x25232e, sole: 0xf4c430, big: 1.16, tall: 0.12 },
    head: { across: 0.225, tall: 0.265, deep: 0.225, jaw: 0.92 },
    eyes: { size: 0.074, lid: 0.68, tilt: 0.16, lidPaint: 0x9b5a86 },
    brows: { paint: 0x7a1026, tilt: 0.34, thick: 0.034 },
    nose: { size: 0.045 },
    mouth: 'grin',
    dress(s, k) {
      crest(s, k.head, k.size, 8, (t) => cone(0.075, 0.3 + 0.12 * Math.sin(t * Math.PI), 4).scale(0.6, 1, 1.2).translate(0, 0.09, 0), (i) => (i % 2 ? 0xff2e4d : 0xd4143a), 0.02);
      s.add(dome(k.size.across * 1.02, k.size.tall * 0.74, k.size.deep * 1.03, 12, 1.15), 0x4b3040, 'Head', k.head(0, k.size.tall * 0.29, -0.012));
      backOfHead(s, k, 0x4b3040, 1.03);
      // Spiked shoulders, collar and wristbands.
      for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
        const shoulder = k.joint(`UpperArm.${suffix}`);
        for (let i = 0; i < 3; i++) s.add(cone(0.02, 0.07, 5), STEEL, 'Chest', [side * (0.09 + i * 0.045), shoulder.y + 0.07 - i * 0.004, shoulder.z - 0.02], [0, 0, side * -0.25]);
        const wrist = k.joint(`Wrist.${suffix}`);
        s.add(cyl(0.057, 0.057, 0.055, 8), INK, `LowerArm.${suffix}`, [wrist.x - side * 0.035, wrist.y, wrist.z], [0, 0, Math.PI / 2]);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          s.add(cone(0.014, 0.035, 4), STEEL, `LowerArm.${suffix}`, [wrist.x - side * 0.035, wrist.y + Math.cos(a) * 0.068, wrist.z + Math.sin(a) * 0.068], [a, 0, 0]);
        }
        s.add(ring(0.03, 0.007, 8), GOLD, 'Head', k.head(side * (k.size.across + 0.02), -0.07, 0), [0, 0, Math.PI / 2]);
      }
      s.add(cyl(0.092, 0.098, 0.05, 10), INK, 'Neck', [0, k.y.neck + 0.005, k.joint('Neck').z]);
      s.add(ring(0.022, 0.007, 8), STEEL, 'Head', k.head(0, -k.size.tall * 0.33, k.size.deep + 0.035), [1.2, 0, 0]);
      // Belt, buckle and a back patch.
      s.add(cyl(0.158, 0.16, 0.045, 12).scale(1, 1, 0.8), INK, 'Hips', [0, k.y.hips + 0.055, k.joint('Torso').z]);
      s.add(star(0.05, 0.025), GOLD, 'Hips', [0, k.y.hips + 0.055, k.joint('Torso').z + 0.135]);
      s.add(star(0.1, 0.02), 0xf4c430, 'Chest', k.chest(0, -0.03, -0.128), [0, Math.PI, 0]);
    },
  },

  // ---------------------------------------------------------------- Justin Case: three helmets, on the backpack
  'justin-case': {
    skin: SKIN[0],
    body: slim,
    top: 0xffa62b,
    bottom: 0xb79b6c,
    sleeve: { to: 0.42, paint: 0x4ba3c7, cuff: 0.075 },
    legs: { to: 0.5, thigh: 0.088, cuff: 0.095, sock: 0xf4f1ea },
    shoes: { paint: 0x7a5537, sole: 0x3c2c20, big: 1.08, tall: 0.05 },
    head: { across: 0.225, tall: 0.27, deep: 0.225, jaw: 0.78 },
    eyes: { size: 0.062, gap: 0.095, lid: 0.1, pupil: 0.4 },
    brows: { paint: 0xc68a2e, tilt: -0.3, thick: 0.026 },
    nose: { size: 0.044, paint: 0xffb596 },
    mouth: 'worry',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      // Neat side parting.
      s.add(dome(across * 1.05, tall * 0.74, deep * 1.06, 10, 1.3), 0xf0c75a, 'Head', k.head(0, tall * 0.34, -0.022));
      s.add(ball(0.13, 0.05, 0.08), 0xf0c75a, 'Head', k.head(-0.06, tall * 0.78, deep * 0.62), [0.5, 0, 0.25]);
      s.add(ball(0.07, 0.04, 0.06), 0xf0c75a, 'Head', k.head(0.12, tall * 0.72, deep * 0.62), [0.5, 0, -0.5]);
      backOfHead(s, k, 0xe2b548, 1.05, 0, 0.62);
      // Big round glasses, taped in the middle.
      for (const side of [1, -1]) {
        s.add(ring(0.089, 0.013, 14), 0x2f3a55, 'Head', [side * k.eye.gap, k.eye.y, k.eye.z + 0.052], [Math.PI / 2, 0, 0]);
        s.add(box(0.014, 0.018, 0.2), 0x2f3a55, 'Head', [side * (across * 0.97), k.eye.y + 0.01, k.eye.z - 0.05]);
      }
      s.add(box(0.036, 0.036, 0.032), 0xf4f1ea, 'Head', [0, k.eye.y, k.eye.z + 0.056]);
      // Life jacket: two fat foam panels, straps, a whistle.
      const z = k.joint('Torso').z;
      s.pair(() => box(0.125, 0.26, 0.07), 0xff7a1a, 'Torso', [0.078, k.y.belly + 0.07, z + 0.125], [0, 0.18, 0]);
      s.add(box(0.27, 0.26, 0.06), 0xff7a1a, 'Torso', [0, k.y.belly + 0.07, z - 0.13]);
      for (const y of [0.0, 0.12]) s.add(cyl(0.186, 0.186, 0.026, 12).scale(1, 1, 0.92), INK, 'Torso', [0, k.y.belly + 0.01 + y, z]);
      s.add(box(0.05, 0.04, 0.03), 0xf4f1ea, 'Torso', [0, k.y.belly + 0.01, z + 0.172]);
      // The backpack, and the three helmets.
      const back = z - 0.28;
      s.add(box(0.3, 0.34, 0.2), 0x4c8c4a, 'Pack', [0, k.y.belly + 0.1, back]);
      s.add(box(0.22, 0.14, 0.05), 0x3b6f3a, 'Pack', [0, k.y.belly + 0.02, back - 0.115]);
      s.add(cyl(0.055, 0.055, 0.36, 8), 0xd94f70, 'Pack', [0, k.y.belly - 0.1, back - 0.02], [0, 0, Math.PI / 2]);
      const helmet = (paint: number, stripe: number, x: number, y: number, dz: number, tilt: number): void => {
        s.add(dome(0.115, 0.11, 0.125, 10, 1.75), paint, 'Pack', [x, k.y.chest + y, back + dz], [0, 0, tilt]);
        s.add(dome(0.03, 0.118, 0.13, 6, 1.7), stripe, 'Pack', [x, k.y.chest + y, back + dz], [0, 0, tilt]);
      };
      helmet(0xe4572e, 0xfff1c9, -0.12, 0.1, -0.02, 0.45);
      helmet(0x3f7fd0, 0xfff1c9, 0.12, 0.1, -0.02, -0.45);
      helmet(0xffd23f, INK, 0, 0.2, -0.03, 0.05);
      // Knee pads and elbow pads.
      for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
        const knee = k.joint(`LowerLeg.${suffix}`);
        s.add(ball(0.07, 0.075, 0.05), INK, `LowerLeg.${suffix}`, [knee.x, knee.y - 0.035, knee.z + 0.065]);
        const elbow = k.joint(`LowerArm.${suffix}`);
        s.add(ball(0.05, 0.05, 0.045), INK, `LowerArm.${suffix}`, [elbow.x + side * 0.02, elbow.y, elbow.z - 0.045]);
      }
    },
  },

  // ---------------------------------------------------------------- Hugo First: the crash test volunteer
  'hugo-first': {
    skin: SKIN[4],
    proportions: { legs: 0.68, trunk: 0.86 },
    body: { chest: [0.17, 0.13], belly: [0.15, 0.125], hips: [0.155, 0.125] },
    top: 0xffd021,
    bottom: 0xffd021,
    sleeve: { to: 0.92, paint: 0xffd021 },
    hands: 0xf4f1ea,
    legs: { thigh: 0.084, cuff: 0.072, paint: (_x, y) => (y > 0.3 && y < 0.38 ? INK : 0xffd021) },
    shoes: { paint: 0xf4f1ea, sole: 0xe4572e },
    head: { across: 0.215, tall: 0.285, deep: 0.22, jaw: 0.86 },
    eyes: { size: 0.085, gap: 0.098, lid: 0, pupil: 0.3 },
    brows: { paint: 0x17100e, tilt: -0.42, thick: 0.03 },
    nose: { size: 0.05, paint: 0x6a3f27 },
    mouth: 'worry',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      const z = k.joint('Torso').z;
      // Flat-top.
      s.add(dome(across * 1.03, tall * 0.7, deep * 1.04, 12, 1.25), 0x17100e, 'Head', k.head(0, tall * 0.36, -0.018));
      s.add(cyl(0.235, 0.215, 0.17, 10), 0x17100e, 'Topper', k.head(0, tall * 0.94, -0.02));
      backOfHead(s, k, 0x17100e, 1.04, 0, 0.66);
      // The roundel crash labs put on everything they are about to hit a wall with.
      const roundel = (bone: string, at: Vec, size: number, turn: Vec): void => {
        s.add(cyl(size * 1.12, size * 1.12, 0.016, 16).rotateX(Math.PI / 2), INK, bone, at, turn);
        s.add(new THREE.CylinderGeometry(size, size, 0.03, 16, 1).rotateX(Math.PI / 2), (x, y) => (x * y > 0 ? INK : 0xf4f1ea), bone, at, turn);
      };
      roundel('Chest', [0, k.y.chest - 0.035, z + 0.132], 0.085, [-0.08, 0, 0]);
      roundel('Chest', [0, k.y.chest - 0.03, z - 0.132], 0.1, [0.08, 0, 0]);
      for (const side of [1, -1]) roundel('Head', k.head(side * (across * 0.98), 0.09, -0.02), 0.045, [0, (side * Math.PI) / 2, 0]);
      // Neck brace, plaster, and a sweat drop or two.
      s.add(cyl(0.12, 0.13, 0.085, 12), 0xf4f1ea, 'Neck', [0, k.y.neck + 0.005, k.joint('Neck').z + 0.01]);
      for (const turn of [0.6, -0.6]) s.add(box(0.1, 0.03, 0.012), 0xffc9a3, 'Head', k.head(0.1, tall * 0.5, deep * 0.86), [-0.45, 0.35, turn]);
      for (const [x, y] of [[-0.2, 0.12], [-0.225, 0.02]] as const) {
        s.add(ball(0.02, 0.026, 0.02), 0x8fdcff, 'Head', k.head(x, y, deep * 0.62));
        s.add(cone(0.017, 0.035, 6), 0x8fdcff, 'Head', k.head(x, y + 0.03, deep * 0.62));
      }
      s.add(cyl(0.165, 0.165, 0.04, 12).scale(1, 1, 0.84), INK, 'Hips', [0, k.y.hips + 0.05, z]);
    },
  },

  // ---------------------------------------------------------------- Robin Banks: stripes, mask, swag
  'robin-banks': {
    skin: SKIN[1],
    body: { chest: [0.17, 0.13], belly: [0.165, 0.14], hips: [0.155, 0.125] },
    grain: 0.052,
    top: hoops(0.052, 0xf4f1ea, 0x262432),
    bottom: 0x2f3142,
    sleeve: { to: 0.9, paint: (x) => (Math.floor(Math.abs(x) / 0.052) % 2 ? 0xf4f1ea : 0x262432) },
    hands: INK,
    legs: { thigh: 0.084, cuff: 0.062 },
    shoes: { paint: 0x4a4658, sole: 0xf4f1ea },
    head: { across: 0.23, tall: 0.25, deep: 0.225, jaw: 0.95 },
    eyes: { size: 0.074, lid: 0.42, tilt: 0.1, lidPaint: 0x262432 },
    nose: { size: 0.052, paint: 0xf09a80, long: 1.35 },
    mouth: 'grin',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      // Eye mask, knotted at the back.
      const w = across * 1.03;
      const d = deep * 1.035;
      s.loft('y', [
        { at: k.eye.y - 0.066, r: [w * 0.985, d * 0.99], c: [0, k.head(0, 0, 0)[2]] },
        { at: k.eye.y, r: [w, d], c: [0, k.head(0, 0, 0)[2]] },
        { at: k.eye.y + 0.066, r: [w * 0.985, d * 0.985], c: [0, k.head(0, 0, 0)[2]] },
      ], 0x262432, () => [['Head', 1]], { sides: 12 });
      for (const side of [1, -1]) s.add(cutout([[0, 0.025], [0.15, 0.05], [0.13, 0], [0.16, -0.04], [0, -0.02]], 0.014), 0x262432, 'Topper', k.head(0, 0.01, -deep - 0.02), [0, side > 0 ? 0.6 : Math.PI - 0.6, -0.3 * side]);
      // Beanie with a rolled brim.
      s.add(dome(across * 1.06, tall * 0.95, deep * 1.07, 12, 1.35), 0x2f7d46, 'Head', k.head(0, tall * 0.26, -0.012));
      s.add(ring(across * 0.97, 0.034, 12), 0x3da35d, 'Head', k.head(0, tall * 0.46, -0.012), [0.05, 0, 0]);
      s.add(ball(0.055), 0xf4f1ea, 'Topper', k.head(0, tall * 1.25, -0.01));
      // Stubble.
      s.add(dome(across * 0.93, tall * 0.42, deep * 0.97, 12), 0xc58a6c, 'Head', k.head(0, -tall * 0.56, 0.01), [Math.PI, 0, 0]);
      // The swag, leaking money.
      const z = k.joint('Torso').z;
      s.add(ball(0.2, 0.21, 0.175, 2), 0xd9b77a, 'Pack', [0, k.y.belly + 0.08, z - 0.29]);
      s.add(cone(0.085, 0.12, 8), 0xd9b77a, 'Pack', [0, k.y.belly + 0.325, z - 0.27], [Math.PI, 0, 0]);
      s.add(ring(0.05, 0.016, 8), 0x8a5a2b, 'Pack', [0, k.y.belly + 0.285, z - 0.27]);
      dollar(s, 'Pack', [0, k.y.belly + 0.08, z - 0.462], 0.16, 0x2f7d46);
      for (const [x, tilt] of [[-0.05, 0.35], [0.045, -0.3], [0, 0.05]] as const) s.add(box(0.06, 0.12, 0.008), 0x7fd18b, 'Pack', [x, k.y.belly + 0.4, z - 0.27 + x * 0.3], [0.1, 0.2, tilt]);
      s.add(cyl(0.168, 0.168, 0.036, 12).scale(1, 1, 0.84), 0x8a5a2b, 'Hips', [0, k.y.hips + 0.05, z]);
    },
  },

  // ---------------------------------------------------------------- Skid Marks: racing driver, one careful owner
  'skid-marks': {
    skin: SKIN[2],
    body: { chest: [0.18, 0.135], belly: [0.15, 0.125], hips: [0.155, 0.125] },
    // Tyre marks right up the back of the suit.
    top: (x, y, z) => (z < -0.02 && Math.abs(Math.abs(x) - 0.08) < 0.035 ? (Math.floor(y / 0.03) % 2 ? INK : 0x2c2b36) : 0x2bd48a),
    grain: 0.03,
    bottom: 0x2bd48a,
    sleeve: { to: 0.92, paint: (x) => (Math.abs(x) < 0.3 ? 0xf4f1ea : 0x2bd48a) },
    hands: INK,
    legs: { thigh: 0.084, cuff: 0.066, paint: (x, _y) => (Math.abs(x) > 0.15 ? 0xf4f1ea : 0x2bd48a) },
    shoes: { paint: 0xf4f1ea, sole: INK },
    head: { across: 0.215, tall: 0.255, deep: 0.215, jaw: 0.95 },
    eyes: { size: 0.07, lid: 0.35 },
    brows: { paint: 0x2b1a10, tilt: 0.22, thick: 0.026 },
    nose: { size: 0.05 },
    mouth: 'hidden',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      // An open-face helmet with a racing stripe, visor flipped up.
      s.add(dome(across * 1.24, tall * 1.14, deep * 1.24, 14, 1.12), 0x17b06b, 'Head', k.head(0, 0.03, -0.01), [-0.16, 0, 0]);
      backOfHead(s, k, 0x17b06b, 1.235, 0, 0.72);
      for (const [wide, over, paint] of [[0.078, 1.035, 0xf4f1ea], [0.045, 1.06, INK]] as const) {
        s.add(dome(wide, tall * 1.14 * over, deep * 1.24 * over, 6, 1.12), paint, 'Head', k.head(0, 0.03, -0.01), [-0.16, 0, 0]);
        s.add(new THREE.SphereGeometry(1, 5, 6, Math.PI, Math.PI, 0, Math.PI * 0.68).scale(wide, tall * 1.235 * over, deep * 1.235 * over), paint, 'Head', k.head(0, 0.01, -0.014));
      }
      for (const side of [1, -1]) {
        s.add(cyl(0.07, 0.075, 0.03, 10), INK, 'Head', k.head(side * across * 1.2, 0.0, -0.01), [0, 0, Math.PI / 2]);
        s.add(box(0.018, 0.24, 0.03), INK, 'Head', k.head(side * across * 1.02, -0.13, 0.05), [0.1, 0, side * -0.25]);
      }
      s.add(new THREE.CylinderGeometry(deep * 1.32, deep * 1.36, 0.13, 10, 1, false, -0.95, 1.9), 0x7fe9ff, 'Topper', k.head(0, tall * 0.76, 0.035), [-0.62, 0, 0]);
      // Handlebar moustache.
      for (const side of [1, -1]) {
        s.add(ball(0.064, 0.03, 0.03), 0x2b1a10, 'Head', k.head(side * 0.05, -tall * 0.42, deep * 1.0), [0, side * 0.35, side * -0.3]);
        s.add(ball(0.03, 0.045, 0.024), 0x2b1a10, 'Head', k.head(side * 0.115, -tall * 0.4, deep * 0.9), [0, 0, side * -0.5]);
      }
      const z = k.joint('Torso').z;
      s.add(cyl(0.1, 0.11, 0.05, 10), 0xf4f1ea, 'Neck', [0, k.y.neck - 0.005, k.joint('Neck').z]);
      s.add(cyl(0.166, 0.166, 0.045, 12).scale(1, 1, 0.84), INK, 'Hips', [0, k.y.hips + 0.055, z]);
      // Number 0, never been beaten to last.
      s.add(cyl(0.075, 0.075, 0.02, 14).rotateX(Math.PI / 2), 0xf4f1ea, 'Chest', [0, k.y.chest - 0.035, z + 0.132], [-0.08, 0, 0]);
      s.add(new THREE.TorusGeometry(0.03, 0.011, 6, 12).scale(0.8, 1.25, 1), INK, 'Chest', [0, k.y.chest - 0.035, z + 0.146], [-0.08, 0, 0]);
      for (const [x, paint] of [[0.1, 0xffd021], [-0.1, 0xe4572e]] as const) s.add(box(0.06, 0.035, 0.012), paint, 'Chest', [x, k.y.chest + 0.05, z + 0.112], [-0.3, x * 3, 0]);
    },
  },

  // ---------------------------------------------------------------- Axel Grease: the mechanic, built like a van
  'axel-grease': {
    skin: SKIN[3],
    proportions: { shoulders: 1.42, arms: 1.05, stance: 1.05, legs: 0.57 },
    body: { chest: [0.255, 0.175], belly: [0.225, 0.19], hips: [0.195, 0.16] },
    top: (x, y, z) => (y > 0.95 || (z < -0.06 && y > 0.85) || Math.abs(x) > 0.18 ? 0xf0ece0 : 0x3566a8),
    bottom: 0x3566a8,
    sleeve: { to: 0.14, paint: 0xf0ece0, arm: 0.076, cuff: 0.098 },
    legs: { thigh: 0.1, cuff: 0.084 },
    shoes: { paint: 0x8a5a2b, sole: 0x3c2c20, big: 1.18, tall: 0.07 },
    head: { across: 0.22, tall: 0.235, deep: 0.22, jaw: 1.1, square: 2.5 },
    eyes: { size: 0.062, gap: 0.082, lid: 0.5 },
    brows: { paint: 0x2a1712, thick: 0.045, wide: 0.125, tilt: 0.1 },
    nose: { size: 0.062, paint: 0x8d5836 },
    mouth: 'hidden',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      const z = k.joint('Torso').z;
      // A beard you could lose a spanner in.
      const beard = 0xd8622a;
      for (const [x, y, dz, r] of [[0, -0.95, 0.8, 0.13], [0.11, -0.72, 0.72, 0.1], [-0.11, -0.72, 0.72, 0.1], [0.19, -0.42, 0.4, 0.075], [-0.19, -0.42, 0.4, 0.075], [0, -1.28, 0.72, 0.085], [0.07, -1.1, 0.75, 0.085], [-0.07, -1.1, 0.75, 0.085]] as const) {
        s.add(ball(r, r * 1.05, r * 0.85), beard, 'Head', k.head(x, tall * y, deep * dz));
      }
      s.pair(() => ball(0.07, 0.032, 0.035), 0xc4541f, 'Head', k.head(0.05, -tall * 0.4, deep * 1.02), [0, 0.35, -0.3]);
      backOfHead(s, k, 0xc4541f, 1.04, 0, 0.66);
      // Cap on backwards.
      s.add(dome(across * 1.07, tall * 0.88, deep * 1.09, 12, 1.4), 0xe4572e, 'Head', k.head(0, tall * 0.42, -0.012));
      s.add(cyl(0.14, 0.14, 0.022, 12).scale(1.1, 1, 0.95), 0xb93d1d, 'Topper', k.head(0, tall * 0.42, -deep * 1.25), [-0.12, 0, 0]);
      s.add(box(0.13, 0.05, 0.02), 0xf0ece0, 'Head', k.head(0, tall * 0.68, deep * 0.94), [-0.42, 0, 0]);
      s.add(ball(0.022), 0xb93d1d, 'Topper', k.head(0, tall * 1.3, -0.012));
      // Dungarees: bib straps, brass buttons, pocket, and the grease of the title.
      for (const side of [1, -1]) {
        s.add(box(0.055, 0.2, 0.022), 0x3566a8, 'Chest', [side * 0.115, k.y.chest + 0.045, z + 0.158], [-0.28, 0, side * 0.06]);
        s.add(ball(0.022), GOLD, 'Chest', [side * 0.115, k.y.chest - 0.03, z + 0.186]);
        s.add(box(0.05, 0.3, 0.02), 0x3566a8, 'Chest', [side * 0.08, k.y.chest - 0.02, z - 0.178], [0.1, 0, side * 0.2]);
      }
      s.add(box(0.15, 0.1, 0.02), 0x2a528a, 'Torso', [0, k.y.belly + 0.05, z + 0.197]);
      for (const [x, y, r] of [[0.1, 0.02, 0.045], [-0.13, -0.05, 0.035], [0.05, -0.1, 0.03]] as const) s.add(ball(r, r * 0.8, 0.012), 0x1d1f2a, 'Abdomen', [x, k.y.belly + y, z + 0.192 - Math.abs(x) * 0.35], [0, x * 3, 0]);
      // Spanner in the back pocket.
      s.add(box(0.034, 0.24, 0.018), STEEL, 'Body', [-0.09, k.y.hips + 0.1, z - 0.19], [0.08, 0, 0.15]);
      s.add(cutout([[-0.045, -0.03], [0.045, -0.03], [0.06, 0.05], [0.022, 0.05], [0.015, 0.012], [-0.015, 0.012], [-0.022, 0.05], [-0.06, 0.05]], 0.022), STEEL, 'Body', [-0.108, k.y.hips + 0.235, z - 0.2], [0.08, 0, 0.15]);
      // An anchor of a forearm: tattoo bands.
      for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
        const elbow = k.joint(`LowerArm.${suffix}`);
        s.add(cyl(0.073, 0.074, 0.02, 8), 0x3a3550, `UpperArm.${suffix}`, [elbow.x - side * 0.075, elbow.y - 0.005, elbow.z], [0, 0, Math.PI / 2]);
      }
    },
  },

  // ---------------------------------------------------------------- Polly Ester: disco, unwashed since
  'polly-ester': {
    skin: SKIN[2],
    proportions: { legs: 0.7, trunk: 0.8, shoulders: 0.95 },
    body: { chest: [0.15, 0.12], belly: [0.118, 0.1], hips: [0.165, 0.13] },
    top: 0xff4fa0,
    bottom: 0x8b4cf0,
    sleeve: { to: 0.9, paint: 0xff4fa0, arm: 0.046, cuff: 0.105 },
    legs: { thigh: 0.082, cuff: 0.135 },
    shoes: { paint: 0xffc83a, sole: 0xf4f1ea, big: 1.05 },
    head: { across: 0.215, tall: 0.25, deep: 0.21, jaw: 0.76 },
    eyes: { size: 0.078, lid: 0.5, lidPaint: 0x5cc8ff },
    brows: { paint: 0x3a1a4a, thick: 0.02, tilt: -0.12 },
    nose: { size: 0.036 },
    mouth: 'grin',
    ears: false,
    dress(s, k) {
      const { tall, deep, across } = k.size;
      const z = k.joint('Torso').z;
      // The hair has its own postcode.
      const hair = (x: number, y: number, dz: number, r: number): unknown => s.add(ball(r, r, r, 1), (_x, py) => (py > r * 0.35 ? 0x9a5cff : 0x7f3fe8), 'Topper', k.head(x, y, dz));
      hair(0, 0.2, -0.13, 0.27);
      for (const side of [1, -1]) {
        hair(side * 0.19, 0.17, -0.06, 0.18);
        hair(side * 0.23, 0.0, -0.1, 0.15);
        hair(side * 0.1, 0.3, 0.02, 0.165);
      }
      hair(0, 0.0, -0.22, 0.2);
      hair(0, 0.36, -0.07, 0.17);
      s.add(ring(across * 1.03, 0.022, 14), GOLD, 'Head', k.head(0, tall * 0.56, 0.0), [0.12, 0, 0], [1, 1, 1.02]);
      // Star sunglasses pushed up on it, hoops, lashes.
      for (const side of [1, -1]) {
        s.add(star(0.088, 0.02), 0xffc83a, 'Topper', k.head(side * 0.092, tall * 0.86, deep * 1.02), [-0.3, side * 0.15, 0]);
        s.add(star(0.06, 0.026), 0x2b1840, 'Topper', k.head(side * 0.092, tall * 0.86, deep * 1.025), [-0.3, side * 0.15, 0]);
        s.add(ring(0.05, 0.01, 12), GOLD, 'Head', k.head(side * (across + 0.015), -0.12, 0.03), [0, 0, Math.PI / 2]);
        for (let i = 0; i < 3; i++) s.add(cone(0.009, 0.045, 4), 0x1c1b24, `Lid.${side > 0 ? 'L' : 'R'}`, [side * (k.eye.gap + 0.02 + i * 0.026), k.eye.y + 0.03 - i * 0.012, k.eye.z + 0.082 - i * 0.022], [1.1, 0, side * (-0.3 - i * 0.35)]);
      }
      // Collar wide enough to glide on, a medallion, a sash.
      for (const side of [1, -1]) s.add(cutout([[0, 0.05], [0.16, 0.035], [0.12, -0.09], [0.02, -0.02]], 0.018), 0xf4f1ea, 'Chest', [side * 0.012, k.y.neck - 0.035, z + 0.098], [-0.4, side > 0 ? 0.25 : Math.PI - 0.25, 0]);
      s.add(cyl(0.036, 0.036, 0.016, 10).rotateX(Math.PI / 2), GOLD, 'Chest', [0, k.y.chest - 0.02, z + 0.126]);
      s.add(cyl(0.15, 0.165, 0.055, 12).scale(1, 1, 0.8), GOLD, 'Hips', [0, k.y.hips + 0.05, z]);
      s.add(cutout([[-0.025, 0], [0.025, 0], [0.045, -0.22], [-0.015, -0.2]], 0.014), GOLD, 'Body', [0.12, k.y.hips + 0.04, z + 0.1], [-0.12, 0.5, 0.12]);
      // Platform soles.
      for (const [bone, side] of [['Foot.L', 1], ['Foot.R', -1]] as const) s.add(box(0.12, 0.05, 0.24), 0xff4fa0, bone, [side * k.joint('Foot.L').x, 0.032, k.joint('Foot.L').z + 0.05], [0, side * 0.16, 0]);
    },
  },

  // ---------------------------------------------------------------- Rusty Bolts: a robot, mostly
  'rusty-bolts': {
    skin: STEEL,
    proportions: { trunk: 0.86, shoulders: 1.3 },
    body: { chest: [0.205, 0.155], belly: [0.19, 0.15], hips: [0.13, 0.11], square: 5 },
    top: (x, y, z) => rust(x, y, z, 0xc9652d),
    bottom: 0x59606c,
    sleeve: { to: 0.02, arm: 0.04 },
    hands: 0x59606c,
    legs: { thigh: 0.05, cuff: 0.05, paint: (_x, y) => (Math.floor(y / 0.036) % 2 ? 0x59606c : 0x8d97a3) },
    shoes: { paint: 0xc9652d, sole: 0x3a3f4a, big: 1.2 },
    head: { across: 0.215, tall: 0.215, deep: 0.195, jaw: 1.0, square: 6, paint: (x, y, z) => rust(x, y, z, 0x9fb4b8) },
    eyes: { size: 0.09, gap: 0.098, lid: 0.3, iris: 0xd7263d, lidPaint: 0x59606c, oddSize: 0.66 },
    mouth: 'none',
    ears: false,
    dress(s, k) {
      const { tall, deep, across } = k.size;
      const z = k.joint('Torso').z;
      const [, hy, hz] = k.head(0, 0, 0);
      // Eye sockets, speaker grille for a mouth, bolts for ears.
      for (const side of [1, -1]) {
        s.add(ring(side > 0 ? 0.098 : 0.068, 0.02, 12), 0x59606c, 'Head', [side * k.eye.gap, k.eye.y, k.eye.z + 0.02], [Math.PI / 2, 0, 0]);
        s.add(cyl(0.05, 0.05, 0.06, 6), 0x8d97a3, 'Head', [side * (across + 0.02), hy, hz], [0, 0, Math.PI / 2]);
        s.add(cyl(0.028, 0.028, 0.1, 6), 0x59606c, 'Head', [side * (across + 0.03), hy, hz], [0, 0, Math.PI / 2]);
      }
      s.add(box(0.22, 0.075, 0.03), 0x3a3f4a, 'Head', [0, hy - tall * 0.56, hz + deep * 0.95]);
      for (let i = 0; i < 5; i++) s.add(box(0.026, 0.055, 0.02), i === 3 ? 0x3a3f4a : 0xe9e4d0, 'Head', [-0.08 + i * 0.04, hy - tall * 0.56, hz + deep * 0.95 + 0.014]);
      // A funnel hat with an aerial.
      s.add(cyl(0.05, 0.16, 0.12, 10), 0x8d97a3, 'Topper', k.head(0, tall + 0.05, 0));
      s.add(cyl(0.008, 0.008, 0.2, 5), 0x3a3f4a, 'Topper', k.head(0, tall + 0.2, 0));
      s.add(ball(0.035), 0xff3b3b, 'Topper', k.head(0, tall + 0.31, 0));
      // Chest door: a gauge in the red, a heart, rivets, and tape doing all the work.
      const face = z + 0.156;
      s.add(box(0.27, 0.2, 0.02), 0x9fb4b8, 'Torso', [0, k.y.belly + 0.085, face]);
      s.add(cyl(0.055, 0.055, 0.02, 14).rotateX(Math.PI / 2), (x, y) => (x > 0.012 && y > -0.02 ? 0xff5a4d : 0xf4f1ea), 'Torso', [-0.06, k.y.belly + 0.1, face + 0.012]);
      s.add(box(0.008, 0.05, 0.01), INK, 'Torso', [-0.045, k.y.belly + 0.112, face + 0.026], [0, 0, -0.8]);
      for (const [y, paint] of [[0.13, 0xffd021], [0.085, 0x2bd48a], [0.04, 0x3f7fd0]] as const) s.add(cyl(0.016, 0.016, 0.02, 8).rotateX(Math.PI / 2), paint, 'Torso', [0.075, k.y.belly + y, face + 0.014]);
      for (const x of [-1, 1]) for (const y of [0, 1]) s.add(ball(0.013, 0.013, 0.01, 0), 0x59606c, 'Torso', [x * 0.12, k.y.belly + 0.0 + y * 0.17, face + 0.012]);
      s.add(box(0.41, 0.045, 0.32), 0xd9dbe0, 'Abdomen', [0, k.y.belly - 0.055, z + 0.008], [0, 0, 0.12]);
      s.add(box(0.09, 0.07, 0.012), 0xd9dbe0, 'Head', k.head(-0.11, tall * 0.72, deep * 0.95), [0, 0, 0.5]);
      // Wind-up key.
      s.add(cyl(0.02, 0.02, 0.12, 6), 0x8d97a3, 'Pack', [0, k.y.chest - 0.03, z - 0.2], [Math.PI / 2, 0, 0]);
      for (const side of [1, -1]) s.add(new THREE.TorusGeometry(0.05, 0.018, 6, 10), GOLD, 'Pack', [side * 0.06, k.y.chest - 0.03, z - 0.27]);
      // Bendy-hose arms, ball shoulders.
      for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
        const shoulder = k.joint(`UpperArm.${suffix}`);
        const elbow = k.joint(`LowerArm.${suffix}`);
        const wrist = k.joint(`Wrist.${suffix}`);
        s.add(ball(0.082), 0x59606c, `UpperArm.${suffix}`, [shoulder.x, shoulder.y, shoulder.z]);
        for (let i = 0; i < 3; i++) s.add(ring(0.045, 0.014, 8), 0x8d97a3, `UpperArm.${suffix}`, [THREE.MathUtils.lerp(shoulder.x, elbow.x, 0.5 + i * 0.2), shoulder.y, shoulder.z], [0, 0, Math.PI / 2]);
        s.add(cyl(0.062, 0.052, 0.13, 8), 0xc9652d, `LowerArm.${suffix}`, [wrist.x - side * 0.075, wrist.y, wrist.z - 0.005], [0, 0, side * -Math.PI / 2]);
      }
    },
  },

  // ---------------------------------------------------------------- Gran Prix: do not call her sweet
  'gran-prix': {
    skin: SKIN[0],
    proportions: { legs: 0.54, trunk: 0.86, shoulders: 1.05 },
    body: { chest: [0.185, 0.165], belly: [0.2, 0.185], hips: [0.21, 0.185] },
    top: 0xb06fd0,
    bottom: 0x4f8f8b,
    sleeve: { to: 0.88, paint: 0xb06fd0, cuff: 0.07 },
    legs: { to: 0.3, thigh: 0.08, cuff: 0.075, sock: 0xe7c7a4 },
    shoes: { paint: 0xe85a8a, sole: 0xf4f1ea, big: 1.05 },
    head: { across: 0.225, tall: 0.235, deep: 0.215, jaw: 0.98 },
    eyes: { size: 0.06, gap: 0.09, lid: 0.45, tilt: 0.12 },
    brows: { paint: 0xd9d6dc, tilt: 0.28, thick: 0.024 },
    nose: { size: 0.046, paint: 0xf7a98f },
    mouth: 'smile',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      const z = k.joint('Torso').z;
      const hair = 0xe4e2ea;
      // Bun, with knitting needles through it, and curls all round.
      s.add(dome(across * 1.06, tall * 0.85, deep * 1.08, 12, 1.4), hair, 'Head', k.head(0, tall * 0.28, -0.03));
      for (let i = 0; i < 7; i++) {
        const a = (i / 6 - 0.5) * 2.3;
        s.add(ball(0.058), i % 2 ? hair : 0xd2cfda, 'Head', k.head(Math.sin(a) * across * 0.98, tall * 0.62 - Math.abs(a) * 0.05, Math.cos(a) * deep * 0.78));
      }
      s.add(ball(0.115), hair, 'Topper', k.head(0, tall * 1.18, -0.06));
      for (const side of [1, -1]) {
        s.add(cyl(0.009, 0.004, 0.36, 5), 0xff7a1a, 'Topper', k.head(0, tall * 1.2, -0.06), [0.15, 0, side * 1.05]);
        s.add(ball(0.022), 0xffd021, 'Topper', k.head(side * -0.155, tall * 1.2 + 0.09, -0.047));
        // Racing goggles over the eyes: they are prescription.
        s.add(ring(0.08, 0.018, 12), 0x8a5a2b, 'Head', [side * k.eye.gap, k.eye.y, k.eye.z + 0.045], [Math.PI / 2, 0, 0]);
        s.add(ball(0.02), 0xfaf7ef, 'Head', k.head(side * (across + 0.012), -0.075, 0));
      }
      s.add(box(0.05, 0.02, 0.02), 0x8a5a2b, 'Head', [0, k.eye.y, k.eye.z + 0.05]);
      s.add(cyl(across * 1.075, across * 1.075, 0.04, 12).scale(1, 1, 0.97), 0x8a5a2b, 'Head', [0, k.eye.y, k.head(0, 0, -0.022)[2]]);
      // Flowery skirt: it follows whichever leg is under it.
      const skirt = chain([['Hips', -1], ['Body', -k.y.hips]], 0.04);
      const hip = k.joint('UpperLeg.L').x;
      s.loft('y', [
        { at: k.y.hips + 0.05, r: [0.205, 0.185], c: [0, z] },
        { at: k.y.hips - 0.06, r: [0.235, 0.205], c: [0, z] },
        { at: k.y.hips - 0.15, r: [0.255, 0.22], c: [0, z] },
        { at: k.y.hips - 0.23, r: [0.27, 0.235], c: [0, z] },
      ], 0x4f8f8b, (p) => {
        const drop = THREE.MathUtils.clamp((k.y.hips - 0.02 - p.y) / 0.2, 0, 0.85);
        if (drop <= 0) return skirt(-p.y);
        const left = THREE.MathUtils.clamp(0.5 + p.x / (2 * hip), 0, 1);
        return [['Body', 1 - drop], ['UpperLeg.L', drop * left], ['UpperLeg.R', drop * (1 - left)]];
      }, { sides: 16 });
      // Cardigan: pocket, buttons, pearls.
      for (let i = 0; i < 4; i++) s.add(ball(0.016), 0xffd021, i > 1 ? 'Torso' : 'Abdomen', [0, k.y.hips + 0.085 + i * 0.07, z + 0.2 - Math.max(0, i - 1) * 0.012]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 2.5;
        s.add(ball(0.019), 0xfaf7ef, 'Chest', [Math.sin(a) * 0.115, k.y.neck - 0.035 - Math.cos(a) * 0.04, z + 0.045 + Math.cos(a) * 0.1]);
      }
      s.pair(() => box(0.08, 0.07, 0.015), 0x9355b5, 'Abdomen', [0.12, k.y.belly - 0.03, z + 0.165], [0, 0.6, 0]);
      // Her number, on the back, in felt.
      s.add(cyl(0.09, 0.09, 0.02, 14).rotateX(Math.PI / 2), 0xf4f1ea, 'Chest', [0, k.y.chest - 0.03, z - 0.18]);
      s.add(box(0.026, 0.1, 0.02), 0xd7263d, 'Chest', [0, k.y.chest - 0.03, z - 0.19]);
    },
  },

  // ---------------------------------------------------------------- Al Dente: a chef in a hurry
  'al-dente': {
    skin: SKIN[1],
    proportions: { legs: 0.58, shoulders: 1.12 },
    body: { chest: [0.185, 0.15], belly: [0.205, 0.195], hips: [0.185, 0.16] },
    top: 0xfbf8f0,
    grain: 0.045,
    bottom: 0x4a5b7c,
    sleeve: { to: 0.72, paint: 0xfbf8f0, cuff: 0.078 },
    legs: { thigh: 0.09, cuff: 0.076, paint: checks(0.045, 0xf4f1ea, 0x4a5b7c) },
    shoes: { paint: 0xd7263d, sole: 0xf4f1ea },
    head: { across: 0.225, tall: 0.245, deep: 0.22, jaw: 1.0 },
    eyes: { size: 0.07, lid: 0.3 },
    brows: { paint: 0x2a1a16, thick: 0.034, tilt: -0.2 },
    nose: { size: 0.066, paint: 0xee8f76 },
    mouth: 'hidden',
    dress(s, k) {
      const { tall, deep, across } = k.size;
      const z = k.joint('Torso').z;
      // The hat, risen beautifully.
      s.add(cyl(0.2, 0.19, 0.12, 14), 0xf1ecdf, 'Topper', k.head(0, tall * 0.86, -0.015));
      s.add(ball(0.17, 0.13, 0.17, 1), 0xffffff, 'Topper', k.head(0, tall * 0.86 + 0.2, -0.015));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        s.add(ball(0.115, 0.1, 0.115), i % 2 ? 0xffffff : 0xf5f1e6, 'Topper', k.head(Math.sin(a) * 0.15, tall * 0.86 + 0.13, Math.cos(a) * 0.15 - 0.015));
      }
      // Hair at the back and a pencil moustache, curled.
      s.add(dome(across * 1.03, tall * 0.7, deep * 1.05, 12, 1.5), 0x2a1a16, 'Head', k.head(0, tall * 0.25, -0.035));
      backOfHead(s, k, 0x2a1a16, 1.05, 0, 0.62);
      for (const side of [1, -1]) {
        s.add(ball(0.07, 0.022, 0.026), 0x2a1a16, 'Head', k.head(side * 0.055, -tall * 0.44, deep * 1.0), [0, side * 0.35, side * 0.12]);
        s.add(new THREE.TorusGeometry(0.026, 0.01, 4, 5, 4.4), 0x2a1a16, 'Head', k.head(side * 0.142, -tall * 0.36, deep * 0.87), [0, side * 0.4, side > 0 ? -1.6 : 0.4]);
      }
      s.add(ball(0.03, 0.045, 0.02), 0x2a1a16, 'Head', k.head(0, -tall * 0.86, deep * 0.78));
      // Neckerchief, double row of buttons, apron and a dollop of the special.
      s.add(ring(0.095, 0.03, 10), 0xd7263d, 'Neck', [0, k.y.neck - 0.012, k.joint('Neck').z + 0.01]);
      for (const side of [1, -1]) s.add(cone(0.04, 0.09, 4), 0xd7263d, 'Chest', [side * 0.03, k.y.neck - 0.07, z + 0.135], [-0.3, 0, side * 0.5]);
      for (const x of [-0.06, 0.06]) for (let i = 0; i < 3; i++) s.add(ball(0.016), INK, i ? 'Torso' : 'Abdomen', [x, k.y.belly + 0.03 + i * 0.06, z + 0.2 - i * 0.012]);
      s.add(cyl(0.205, 0.2, 0.03, 14).scale(1, 1, 0.92), 0xd7263d, 'Hips', [0, k.y.hips + 0.06, z + 0.006]);
      s.add(cutout([[-0.15, 0], [0.15, 0], [0.17, -0.2], [-0.17, -0.2]], 0.016), 0xfbf8f0, 'Body', [0, k.y.hips + 0.055, z + 0.2], [-0.1, 0, 0]);
      for (const [x, y, r] of [[0.07, -0.08, 0.03], [-0.04, -0.13, 0.022], [0.03, -0.04, 0.016]] as const) s.add(ball(r, r * 0.8, 0.01), 0xe4572e, 'Body', [x, k.y.hips + 0.055 + y, z + 0.217 - y * 0.1]);
      // Spaghetti pan on the back, still cooking.
      s.add(cyl(0.17, 0.15, 0.1, 14).rotateX(Math.PI / 2), 0x59606c, 'Pack', [0, k.y.chest - 0.06, z - 0.22]);
      s.add(box(0.045, 0.24, 0.03), INK, 'Pack', [0, k.y.chest - 0.33, z - 0.22]);
      for (let i = 0; i < 4; i++) s.add(new THREE.TorusGeometry(0.05 + i * 0.027, 0.014, 4, 8), i % 2 ? 0xffd97a : 0xf5c65a, 'Pack', [Math.sin(i * 2) * 0.012, k.y.chest - 0.06, z - 0.275], [0.1 * Math.sin(i * 3), 0, 0]);
      for (const [x, y] of [[0.02, 0.03], [-0.05, -0.04]] as const) s.add(ball(0.042), 0xa84a2c, 'Pack', [x, k.y.chest - 0.06 + y, z - 0.295]);
    },
  },

  // ---------------------------------------------------------------- Rhoda Cross: the chicken. That chicken
  'rhoda-cross': {
    skin: 0xfffaf0,
    proportions: { legs: 0.58, shoulders: 1.05 },
    body: { chest: [0.185, 0.165], belly: [0.23, 0.225], hips: [0.205, 0.195] },
    top: 0xfffaf0,
    bottom: 0xfffaf0,
    sleeve: { to: 0.95, paint: 0xfffaf0 },
    hands: 0xfffaf0,
    legs: { to: 0.36, thigh: 0.1, cuff: 0.09, sock: 0xff9a2b },
    shoes: { paint: 0xff9a2b, sole: 0xe07a12, big: 1.15 },
    head: { across: 0.225, tall: 0.27, deep: 0.22, jaw: 0.9 },
    eyes: { size: 0.092, gap: 0.09, lid: 0.12, pupil: 0.34, lidPaint: 0xffe0b0, oddSize: 0.86 },
    mouth: 'none',
    ears: false,
    dress(s, k) {
      const { tall, deep } = k.size;
      const z = k.joint('Torso').z;
      crest(s, k.head, { tall: tall * 0.96, deep: deep * 0.8 }, 4, (t) => ball(0.05, 0.085 - Math.abs(t - 0.4) * 0.03, 0.08), () => 0xe8303f, 0.02, 0.45);
      // Beak and wattle.
      s.add(cone(0.085, 0.19, 6), 0xffa726, 'Head', k.head(0, -tall * 0.2, deep + 0.06), [Math.PI / 2, 0, 0], [1.1, 1, 0.75]);
      s.add(cone(0.06, 0.12, 6), 0xe88912, 'Head', k.head(0, -tall * 0.4, deep + 0.015), [Math.PI / 2 + 0.25, 0, 0]);
      for (const side of [1, -1]) s.add(ball(0.032, 0.062, 0.028), 0xe8303f, 'Head', k.head(side * 0.03, -tall * 0.72, deep * 0.98));
      // Wings: feathers hanging off the arms (the bind pose has them straight out).
      for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
        const shoulder = k.joint(`UpperArm.${suffix}`);
        const elbow = k.joint(`LowerArm.${suffix}`);
        const wrist = k.joint(`Wrist.${suffix}`);
        for (let i = 0; i < 6; i++) {
          const t = i / 5;
          const x = THREE.MathUtils.lerp(shoulder.x + side * 0.05, wrist.x, t);
          const bone = Math.abs(x) < Math.abs(elbow.x) ? `UpperArm.${suffix}` : `LowerArm.${suffix}`;
          s.add(ball(0.05, 0.022, 0.12 + 0.03 * Math.sin(t * 3)), i % 2 ? 0xfffaf0 : 0xffe3b8, bone, [x, shoulder.y - 0.005, shoulder.z - 0.11], [0, side * 0.25, 0]);
        }
        // Drumstick frills and toes.
        const hip = k.joint(`UpperLeg.${suffix}`);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          s.add(ball(0.045, 0.06, 0.045), 0xffe9c9, `UpperLeg.${suffix}`, [hip.x + Math.cos(a) * 0.07, hip.y - 0.13, hip.z + Math.sin(a) * 0.075]);
        }
        const foot = k.joint(`Foot.${suffix}`);
        for (const toe of [-1, 0, 1]) s.add(cone(0.04, 0.17, 5), 0xff9a2b, `Foot.${suffix}`, [foot.x + side * 0.03 + toe * 0.055, 0.035, foot.z + 0.2 - Math.abs(toe) * 0.02], [Math.PI / 2, 0, -toe * 0.35], [1, 1, 0.8]);
      }
      // Tail feathers, breast feathers, and the zip nobody mentions.
      for (const [x, tilt] of [[0, 0], [0.09, -0.4], [-0.09, 0.4]] as const) s.add(ball(0.06, 0.16, 0.035), x ? 0xffe3b8 : 0xfffaf0, 'Hips', [x, k.y.hips + 0.13, z - 0.25], [-0.65, 0, tilt]);
      for (let row = 0; row < 3; row++) for (let i = 0; i <= row; i++) s.add(ball(0.05, 0.045, 0.022), row % 2 ? 0xffe9c9 : 0xffdfae, 'Torso', [(i - row / 2) * 0.095, k.y.chest - 0.02 - row * 0.065, z + 0.165 + row * 0.02]);
      s.add(box(0.022, 0.27, 0.014), STEEL, 'Torso', [0, k.y.belly + 0.1, z - 0.2], [0.18, 0, 0]);
      s.add(box(0.034, 0.05, 0.02), GOLD, 'Chest', [0, k.y.chest + 0.05, z - 0.175]);
    },
  },
};

/** Bare metal, with the odd panel gone to rust. */
function rust(x: number, y: number, z: number, metal: number): number {
  const roll = Math.abs(Math.sin(Math.round(x * 50) * 12.9 + Math.round(y * 50) * 78.2 + Math.round(z * 50) * 37.7) * 437.58) % 1;
  return roll < 0.09 ? 0x8a4322 : roll < 0.16 ? 0xe08a4a : metal;
}

/** A dollar sign out of blocks, facing backwards. */
function dollar(s: Sculptor, bone: string, at: Vec, size: number, paint: number): void {
  const u = size / 5;
  const bar = (x: number, y: number, w: number, h: number): unknown => s.add(box(w * u, h * u, 0.02), paint, bone, [at[0] - x * u, at[1] + y * u, at[2]]);
  bar(0, 2, 3, 0.8);
  bar(0, 0, 3, 0.8);
  bar(0, -2, 3, 0.8);
  bar(-1.2, 1, 0.8, 2.4);
  bar(1.2, -1, 0.8, 2.4);
  bar(0, 0, 0.6, 6);
}

/** Every character that has a look here. */
export const SCULPTED: readonly string[] = Object.keys(LOOKS);

/** A fresh model of a character, rigged and in the bind pose, or null if there is no look for that id. */
export function sculpt(id: string): THREE.Group | null {
  const look = Object.hasOwn(LOOKS, id) ? LOOKS[id] : undefined;
  return look ? sculptPerson(look) : null;
}
