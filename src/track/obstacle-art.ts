/**
 * What the smash-through obstacles look like. Shapes only: how they stand,
 * weigh, score and break is in obstacles.ts, and nothing here may change it.
 * Each function returns one welded geometry (see craft.ts) standing on the
 * origin, its front facing -z, back up the track at whoever is coming.
 */
import * as THREE from 'three';
import { block, both, coat, drum, egg, eye, label, loft, pipe, put, slab, spike, spun, weld, type Geometry, type Label } from './craft';

const CREAM = 0xfbf6ea;
const RED = 0xe02f35;
const DARK = 0x262a35;
const GOLD = 0xffc93c;
const SKIN = 0xf4c19a;
const STEEL = 0x9aa6b8;

/** A profile's radius at a height. */
function radiusAt(profile: ReadonlyArray<readonly [number, number]>, y: number): number {
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1]!;
    const [r1, y1] = profile[i]!;
    if (y <= y1 && y1 > y0) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return profile[profile.length - 1]![0];
}

/** A painted hoop hugging a profile between two heights. */
function hoop(profile: ReadonlyArray<readonly [number, number]>, from: number, to: number, segments: number, proud = 0.004): Geometry {
  const mid = (from + to) / 2;
  return spun(
    [
      [radiusAt(profile, from), from],
      [radiusAt(profile, from) + proud, from + 0.002],
      [radiusAt(profile, mid) + proud, mid],
      [radiusAt(profile, to) + proud, to - 0.002],
      [radiusAt(profile, to), to],
    ],
    segments,
  );
}

// ---------------------------------------------------------------- bowling pins

const PIN: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [0.09, 0], [0.105, 0.02], [0.14, 0.13], [0.162, 0.26], [0.16, 0.36], [0.135, 0.48], [0.095, 0.59], [0.068, 0.68], [0.066, 0.74], [0.08, 0.82], [0.085, 0.89], [0.072, 0.95], [0.04, 0.99], [0, 1],
];

/** They can see you coming. 0 the king, 1 worried, 2 screaming, 3 has not noticed. */
export const PIN_FACES = 4;
export function pinShape(face: number): Geometry {
  const parts = [
    coat(CREAM, spun(PIN, 14), { smooth: true, shade: 0.16 }),
    coat(RED, hoop(PIN, 0.6, 0.65, 14), { smooth: true, shade: 0 }),
    coat(RED, hoop(PIN, 0.69, 0.735, 14), { smooth: true, shade: 0 }),
  ];
  const brow = (side: number, tilt: number, y = 0.46): Geometry => coat(DARK, put(block(0.062, 0.016, 0.02, 0.005), [side * 0.056, y, -0.146], [0.2, 0, side * tilt]), { shade: 0 });
  const mouth = (w: number, h: number): Geometry => coat(0x5a1420, put(egg(w, h, 0.02), [0, 0.25, -0.158]), { smooth: true, shade: 0 });
  if (face === 3) {
    // Eyes shut, humming.
    parts.push(...both((s) => coat(DARK, put(block(0.056, 0.014, 0.02, 0.005), [s * 0.056, 0.375, -0.152], [0, 0, s * 0.15]), { shade: 0 })), mouth(0.018, 0.02));
  } else {
    const r = face === 2 ? 0.05 : 0.044;
    parts.push(...both((s) => eye(s * 0.056, 0.375, -0.136, r, -1, face === 0 ? [0, -0.1] : [0, 0.12])));
    if (face === 0) parts.push(...both((s) => brow(s, 0.45)), coat(DARK, put(block(0.07, 0.014, 0.02, 0.005), [0, 0.27, -0.158]), { shade: 0 }));
    if (face === 1) parts.push(...both((s) => brow(s, -0.5)), mouth(0.032, 0.012));
    if (face === 2) parts.push(...both((s) => brow(s, -0.3, 0.475)), mouth(0.038, 0.052), coat(0xff7a8a, put(egg(0.022, 0.018, 0.01, 0), [0, 0.225, -0.174]), { shade: 0 }));
  }
  if (face === 0) {
    // The kingpin wears a crown.
    parts.push(coat(GOLD, spun([[0.078, 0.93], [0.086, 1.0], [0.074, 1.0], [0.07, 0.94]], 10), { shade: 0.1 }));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      parts.push(coat(GOLD, put(spike(0.026, 0.07, 4), [Math.cos(a) * 0.078, 1.03, Math.sin(a) * 0.078]), { shade: 0 }), coat(RED, put(egg(0.013, 0.013, 0.013, 0), [Math.cos(a) * 0.08, 1.07, Math.sin(a) * 0.08]), { shade: 0 }));
    }
  }
  return weld(parts);
}

// ---------------------------------------------------------------- traffic cones

const CONE: ReadonlyArray<readonly [number, number]> = [[0.185, 0.045], [0.172, 0.075], [0.045, 0.69], [0.034, 0.705]];

/** 0 and 1 are plain (1 has been driven over before); 2 is keeping an eye out. */
export const CONE_LOOKS = 3;
export function coneShape(kind: number): Geometry {
  const orange = kind === 1 ? 0xf2601a : 0xff6a14;
  const parts = [
    coat(DARK, put(block(0.46, 0.045, 0.46, 0.014), [0, 0.0225, 0]), { shade: 0.1 }),
    // Rubber feet, so it does not look glued down.
    coat(0x3a3f4e, put(drum(0.205, 0.02, 12, 0.195), [0, 0.052, 0])),
    coat(orange, spun(CONE, 12), { smooth: true, shade: 0.25, top: 0xff8a3a }),
    coat(0x7a2c08, put(drum(0.033, 0.01, 10), [0, 0.7, 0]), { shade: 0 }),
    coat(0xffffff, hoop(CONE, 0.24, 0.37, 12, 0.006), { smooth: true, shade: 0.05 }),
    coat(0xffffff, hoop(CONE, 0.45, 0.53, 12, 0.006), { smooth: true, shade: 0.05 }),
  ];
  if (kind === 1) {
    // A tyre has been here.
    for (let i = 0; i < 5; i++) parts.push(coat(0x4a2a1c, put(block(0.06, 0.018, 0.02, 0.004), [0.03 - i * 0.012, 0.1 + i * 0.032, -0.172 + i * 0.0066], [0.21, 0, 0.35]), { shade: 0 }));
  }
  if (kind === 2) {
    parts.push(...both((s) => eye(s * 0.05, 0.42, -0.105, 0.052, -1, [s * -0.15, -0.1])));
    parts.push(...both((s) => coat(orange, put(egg(0.058, 0.024, 0.04), [s * 0.05, 0.462, -0.108], [0.3, 0, s * 0.2]), { shade: 0 })));
  }
  return weld(parts);
}

// ---------------------------------------------------------------- trash cans

/** Heights and radii of the can's ribbed side. */
const CAN: ReadonlyArray<readonly [number, number]> = [[0.255, 0.0], [0.268, 0.02], [0.268, 0.06], [0.258, 0.08], [0.272, 0.27], [0.288, 0.29], [0.288, 0.32], [0.276, 0.34], [0.288, 0.56], [0.304, 0.58], [0.304, 0.61], [0.292, 0.63], [0.3, 0.83], [0.318, 0.85], [0.318, 0.88], [0.292, 0.88]];

/** 0 rusty steel, 1 green with a notice on it, 2 somebody's home. */
export const CAN_LOOKS = 3;
export function canShape(kind: number): Geometry {
  const color = kind === 1 ? 0x4f9d69 : kind === 2 ? 0x8f9db3 : STEEL;
  // Corrugated: every other line of the side is pushed in, except on the hoops.
  const side = spun(CAN, 24);
  const p = side.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const ring = i % CAN.length;
    if (Math.floor(i / CAN.length) % 2 === 0 || [1, 2, 5, 6, 9, 10, 13, 14, 15].includes(ring)) continue;
    p.setX(i, p.getX(i) * 0.955);
    p.setZ(i, p.getZ(i) * 0.955);
  }
  const parts = [
    coat(color, side, { shade: 0.3 }),
    // Inside: a dark well, filled to the brim.
    coat(0x2b2f3a, spun([[0.29, 0.875], [0.27, 0.6], [0, 0.6]], 12), { shade: 0 }),
    coat(0x23262f, put(drum(0.25, 0.01, 12), [0, 0.005, 0]), { shade: 0 }),
    ...both((s) => coat(0x5d6678, pipe([[s * 0.29, 0.72, -0.08], [s * 0.35, 0.7, -0.07], [s * 0.355, 0.7, 0.07], [s * 0.29, 0.72, 0.08]], 0.014, 5), { shade: 0 })),
  ];
  if (kind === 0) for (const [x, y, r] of [[0.12, 0.2, 0.05], [-0.14, 0.46, 0.07], [0.05, 0.72, 0.04]] as const) parts.push(coat(0x8a6a58, put(egg(r, r * 0.55, 0.008), [x, y, -Math.sqrt(0.0835 - x * x) + 0.004], [0, -x * 3.4, 0.3]), { shade: 0 }));
  if (kind === 1) parts.push(coat(CREAM, put(label('trash', 0.24, 0.24), [0, 0.46, -0.302], [0, Math.PI, 0])), coat(CREAM, put(block(0.26, 0.26, 0.016, 0.004), [0, 0.46, -0.292]), { shade: 0 }));
  if (kind === 2) parts.push(...raccoon());
  else {
    // Bags, a fish and a banana skin.
    parts.push(coat(0x353a48, put(egg(0.17, 0.11, 0.16), [-0.06, 0.7, 0.03])), coat(0xf2f0e6, put(egg(0.13, 0.1, 0.13), [0.1, 0.72, -0.06])), ...fish([0.02, 0.8, 0.1], [0, 0.6, 0.2]), coat(0xffd23f, pipe([[0.05, 0.8, -0.1], [0.1, 0.82, -0.06], [0.15, 0.78, -0.02]], 0.022, 5)));
  }
  return weld(parts);
}

/** Under the lid all along. */
function raccoon(): Geometry[] {
  const fur = 0x8a8f9c;
  const mask = 0x30323d;
  return [
    coat(fur, put(egg(0.17, 0.2, 0.16), [0, 0.62, 0.02])),
    coat(fur, put(egg(0.15, 0.115, 0.13), [0, 0.76, -0.04])),
    coat(mask, put(egg(0.135, 0.045, 0.05), [0, 0.775, -0.135])),
    coat(CREAM, put(egg(0.05, 0.036, 0.06), [0, 0.735, -0.17])),
    coat(0x17151c, put(egg(0.018, 0.015, 0.015, 0), [0, 0.748, -0.228]), { shade: 0 }),
    ...both((s) => eye(s * 0.055, 0.78, -0.17, 0.03, -1, [0, -0.1])),
    ...both((s) => [coat(fur, put(spike(0.04, 0.07, 5), [s * 0.1, 0.855, -0.02])), coat(mask, put(egg(0.035, 0.022, 0.03, 0), [s * 0.13, 0.875, -0.255]))]),
  ];
}

export function lidShape(): Geometry {
  return weld([
    coat(0x8593a8, spun([[0, 0.004], [0.325, 0.0], [0.34, 0.012], [0.34, 0.045], [0.32, 0.056], [0.25, 0.062], [0.235, 0.078], [0.12, 0.092], [0, 0.096]], 18), { shade: 0.25 }),
    coat(0x4b5364, pipe([[-0.09, 0.08, 0], [-0.075, 0.128, 0], [0.075, 0.128, 0], [0.09, 0.08, 0]], 0.014, 5), { shade: 0 }),
  ]);
}

/** A fish somebody has finished with. */
function fish(position: [number, number, number], turn: [number, number, number]): Geometry[] {
  const bone = 0xf4efdf;
  const parts = [block(0.2, 0.014, 0.014, 0.004), put(slab([[0, 0], [0.05, 0.045], [0.05, -0.045]], 0.012), [0.09, 0, 0]), put(egg(0.045, 0.036, 0.016), [-0.11, 0, 0])];
  for (let i = 0; i < 4; i++) parts.push(put(block(0.01, 0.08 - i * 0.012, 0.01, 0.003), [-0.045 + i * 0.035, 0, 0]));
  const painted = parts.map((part) => coat(bone, put(part, position, turn), { shade: 0 }));
  painted.push(coat(0x17151c, put(put(egg(0.009, 0.009, 0.02, 0), [-0.12, 0.008, 0]), position, turn), { shade: 0 }));
  return painted;
}

/** What falls out of a can, centred on the origin: banana skin, sack, fish bones, apple core, tin. */
export const RUBBISH: ReadonlyArray<() => Geometry> = [
  () => weld([coat(0xffd23f, put(drum(0.025, 0.07, 5, 0.018), [0, 0.05, 0])), ...[0, 1, 2, 3].map((i) => coat(0xffd23f, put(loft([[0, 0.03, 0, 0.026, 0.012], [0, 0.03, 0.07, 0.034, 0.012], [0, -0.02, 0.13, 0.024, 0.01], [0, -0.045, 0.16, 0.006]], 5), [0, 0, 0], [0, (i * Math.PI) / 2 + 0.3, 0]), { top: 0xffe88a }))]),
  () => weld([coat(0x4a5063, egg(0.11, 0.08, 0.12)), coat(0xe02f35, put(drum(0.03, 0.02, 6), [0, 0.085, 0]), { shade: 0 }), coat(0x4a5063, put(spike(0.045, 0.05, 5), [0, 0.115, 0], [Math.PI, 0, 0]))]),
  () => weld(fish([0, 0, 0], [Math.PI / 2, Math.PI / 2, 0])),
  () => weld([coat(0xf6edcf, spun([[0.05, -0.05], [0.028, 0], [0.05, 0.05]], 7)), coat(0xd8343a, spun([[0, -0.09], [0.05, -0.08], [0.055, -0.05]], 7)), coat(0xd8343a, spun([[0.055, 0.05], [0.05, 0.08], [0, 0.075]], 7)), coat(0x5a3a22, put(drum(0.007, 0.06, 4), [0, 0.1, 0], [0, 0, 0.3])), coat(0x5fae4a, put(egg(0.03, 0.008, 0.016, 0), [0.03, 0.115, 0]))]),
  () => weld([coat(0xc7d0dc, put(drum(0.055, 0.14, 9), [0, 0, 0], [Math.PI / 2, 0, 0])), coat(RED, put(drum(0.057, 0.09, 9), [0, 0, 0], [Math.PI / 2, 0, 0])), coat(0xe6ebf2, put(drum(0.05, 0.006, 9), [0, 0.045, 0.09], [0.5, 0, 0]))]),
];

// ---------------------------------------------------------------- jello

/** A cube turned out of a mould: soft edges, a slight lean outwards towards the bottom, a dimple on top. */
export function jelloShape(): Geometry {
  const size = 0.52;
  const n = 4;
  const geometry = new THREE.BoxGeometry(size, size, size, n, n, n);
  const p = geometry.getAttribute('position');
  const v = new THREE.Vector3();
  const core = new THREE.Vector3();
  const half = size / 2;
  const round = 0.12;
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    core.copy(v).clampScalar(-(half - round), half - round);
    v.sub(core).normalize().multiplyScalar(round).add(core);
    const t = v.y / size + 0.5;
    v.x *= 1.02 - 0.12 * t;
    v.z *= 1.02 - 0.12 * t;
    if (t > 0.95) v.y -= 0.035 * Math.max(0, 1 - Math.hypot(v.x, v.z) / 0.2);
    p.setXYZ(i, v.x, v.y + half, v.z);
  }
  // Same normal wherever faces meet, so the edges read as soft.
  const seen = new Map<string, THREE.Vector3>();
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  const key = (i: number): string => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) {
    const sum = seen.get(key(i)) ?? new THREE.Vector3();
    seen.set(key(i), sum.add(v.set(normal.getX(i), normal.getY(i), normal.getZ(i))));
  }
  for (let i = 0; i < p.count; i++) {
    v.copy(seen.get(key(i))!).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  return geometry;
}

/** Things set in the jello, floating in the middle of a cube: a cherry, a goldfish, a rubber duck. */
export const JELLO_FILLINGS: ReadonlyArray<() => Geometry> = [
  () => weld([coat(0xc9102f, put(egg(0.085), [0, 0.24, 0]), { smooth: true }), coat(0x4d7a2a, pipe([[0, 0.31, 0], [0.02, 0.37, 0], [0.06, 0.4, 0]], 0.008, 4))]),
  () => weld([coat(0xff8a1f, put(egg(0.06, 0.07, 0.11), [0, 0.26, 0])), coat(0xffb347, put(slab([[0, 0], [0.09, 0.08], [0.06, 0], [0.09, -0.08]], 0.016), [0, 0.26, 0.09], [0, -Math.PI / 2, 0])), ...both((s) => coat(0x17151c, put(egg(0.016, 0.016, 0.016, 0), [s * 0.05, 0.28, -0.06]), { shade: 0 }))]),
  () => weld([coat(0xffd23f, put(egg(0.09, 0.065, 0.12), [0, 0.2, 0.02])), coat(0xffd23f, put(egg(0.06), [0, 0.3, -0.06])), coat(0xff7a1a, put(egg(0.03, 0.012, 0.035, 0), [0, 0.29, -0.13])), ...both((s) => coat(0x17151c, put(egg(0.012, 0.012, 0.012, 0), [s * 0.035, 0.32, -0.1]), { shade: 0 }))]),
];

/** An inflatable paddling pool, `R` metres inside, with a duck for a figurehead at the far side. */
export function poolShape(R: number): Geometry {
  const ring = (y: number, color: number): Geometry => coat(color, put(new THREE.TorusGeometry(R + 0.06, 0.085, 8, 36), [0, y, 0], [Math.PI / 2, 0, 0]), { smooth: true, shade: 0.12 });
  const parts = [ring(0.085, 0x2f9df4), ring(0.235, 0xffffff), ring(0.375, 0xff5fa2), coat(0x7fd8ff, put(new THREE.CircleGeometry(R + 0.05, 32), [0, 0.03, 0], [-Math.PI / 2, 0, 0]), { shade: 0 })];
  // Spots round the outside.
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    parts.push(coat(i % 2 ? 0xffd23f : 0x3ddc84, put(egg(0.055, 0.055, 0.02), [Math.sin(a) * (R + 0.142), 0.235, Math.cos(a) * (R + 0.142)], [0, a, 0]), { shade: 0 }));
  }
  const z = R + 0.1;
  parts.push(
    coat(0xffd23f, loft([[0, 0.25, z, 0.05], [0, 0.36, z + 0.02, 0.15], [0, 0.52, z, 0.13], [0, 0.6, z, 0.08]], 10), { smooth: true }),
    coat(0xffd23f, put(egg(0.2, 0.19, 0.2), [0, 0.74, z - 0.03]), { smooth: true }),
    coat(0xff7a1a, loft([[0, 0.72, z - 0.18, 0.1, 0.05], [0, 0.71, z - 0.28, 0.09, 0.03], [0, 0.725, z - 0.35, 0.05, 0.015]], 8), { smooth: true }),
    ...both((s) => eye(s * 0.085, 0.81, z - 0.19, 0.045, -1)),
    coat(0xffd23f, put(spike(0.05, 0.12, 5), [0, 0.95, z + 0.02], [0.5, 0, 0])),
  );
  return weld(parts);
}

// ---------------------------------------------------------------- cardboard boxes

const PRINTS: Label[] = ['fragile', 'wayUp', 'bees', 'notBricks', 'china', 'moreBoxes'];
export const BOX_LOOKS = PRINTS.length;
export function boxShape(kind: number): Geometry {
  const card = [0xd0a068, 0xc79457, 0xd8ab74][kind % 3]!;
  const tape = kind === 2 ? 0xe9574a : 0xe9d3a2;
  const parts = [coat(card, put(block(0.58, 0.58, 0.58, 0.016), [0, 0.3, 0]), { shade: 0.22 })];
  // Parcel tape over the top seam and down the sides, then the flaps' edges.
  parts.push(coat(tape, put(block(0.09, 0.006, 0.584, 0.002), [0, 0.59, 0]), { shade: 0 }));
  for (const s of [-1, 1]) {
    parts.push(coat(tape, put(block(0.09, 0.13, 0.006, 0.002), [0, 0.53, s * 0.29]), { shade: 0 }));
    parts.push(coat(0xa87a45, put(block(0.004, 0.006, 0.55, 0.001), [s * 0.06, 0.588, 0]), { shade: 0 }));
    parts.push(coat(0x8d6234, put(block(0.1, 0.03, 0.006, 0.002), [s * 0.29, 0.44, 0], [0, Math.PI / 2, 0]), { shade: 0 }));
  }
  const upsideDown = kind === 1;
  for (const s of [-1, 1]) parts.push(coat(card, put(label(PRINTS[kind]!, 0.4, 0.4), [0, 0.245, s * 0.2915], [0, s < 0 ? Math.PI : 0, upsideDown ? Math.PI : 0]), { shade: 0.22, span: [0.01, 0.59] }));
  return weld(parts);
}

// ---------------------------------------------------------------- garden gnomes

/** 0 mushroom, 1 too cool, 2 gone fishing, 3 cross, with a notice. */
export const GNOME_LOOKS = 4;
export function gnomeShape(kind: number): Geometry {
  const coatColor = [0x2f6fe0, 0xff5fa2, 0x2c9a5b, 0x7b4fd0][kind]!;
  const hat = [0xe02f35, 0xffb703, 0xe0602f, 0xe02f35][kind]!;
  const beard = kind === 2 ? 0xe58a3c : 0xfbf6ea;
  const parts = [
    // Boots, breeches, belly, belt.
    ...both((s) => coat(0x4a2f20, put(egg(0.062, 0.045, 0.09), [s * 0.075, 0.04, -0.04]))),
    ...both((s) => coat(0x6b4a34, put(drum(0.062, 0.12, 8), [s * 0.07, 0.11, 0]))),
    coat(coatColor, loft([[0, 0.13, 0, 0.14], [0, 0.19, 0, 0.168, 0.162], [0, 0.3, 0, 0.158, 0.155], [0, 0.42, 0, 0.115], [0, 0.47, 0, 0.07]], 10), { shade: 0.3 }),
    coat(0x2b1d16, spun([[0.166, 0.225], [0.174, 0.23], [0.172, 0.268], [0.163, 0.272]], 10), { shade: 0 }),
    coat(GOLD, put(block(0.06, 0.055, 0.02, 0.008), [0, 0.248, -0.17]), { shade: 0.1 }),
    // Head.
    coat(SKIN, put(egg(0.13, 0.125, 0.125), [0, 0.54, 0]), { smooth: true }),
    ...both((s) => coat(SKIN, put(egg(0.028, 0.04, 0.02, 0), [s * 0.13, 0.54, 0.01]), { smooth: true })),
    ...both((s) => coat(0xf08a80, put(egg(0.032, 0.024, 0.015), [s * 0.078, 0.522, -0.098]), { smooth: true, shade: 0 })),
    coat(0xe98f72, put(egg(0.042, 0.038, 0.04), [0, 0.535, -0.135]), { smooth: true, shade: 0.1 }),
    // Beard and moustache.
    coat(beard, loft([[0, 0.515, -0.075, 0.115, 0.05], [0, 0.44, -0.12, 0.12, 0.05], [0, 0.35, -0.155, 0.085, 0.036], [0, 0.27, -0.172, 0.03, 0.015], [0, 0.245, -0.172, 0.006]], 8), { shade: 0.24 }),
    ...both((s) => coat(beard, put(egg(0.052, 0.022, 0.028), [s * 0.045, 0.5, -0.135], [0, 0, s * -0.35]), { shade: 0 })),
    // The hat, with a brim, a band and a droop at the tip.
    coat(hat, spun([[0.1, 0.6], [0.168, 0.592], [0.172, 0.612], [0.145, 0.625]], 12), { shade: 0 }),
    coat(hat, loft([[0, 0.61, 0, 0.148], [0, 0.7, 0.01, 0.112], [0, 0.8, 0.018, 0.072], [0.012, 0.88, 0.03, 0.04], [0.035, 0.94, 0.05, 0.016], [0.045, 0.955, 0.06, 0.004]], 10), { shade: 0.25 }),
  ];
  const arm = (s: number, hand: [number, number, number]): Geometry[] => [
    coat(coatColor, loft([[s * 0.12, 0.42, 0, 0.045], [s * 0.185, 0.34, -0.03, 0.043], [(s * 0.185 + hand[0]) / 2, (0.34 + hand[1]) / 2, (-0.03 + hand[2]) / 2, 0.042], [hand[0], hand[1], hand[2], 0.04]], 7), { shade: 0.15 }),
    coat(SKIN, put(egg(0.036), hand), { smooth: true }),
  ];
  const brows = (tilt: number, color = beard): Geometry[] => both((s) => coat(color, put(egg(0.04, 0.014, 0.018, 0), [s * 0.05, 0.598, -0.115], [0, 0, s * tilt]), { shade: 0 }));
  const eyes = (gaze: [number, number] = [0, 0]): Geometry[] => both((s) => eye(s * 0.048, 0.565, -0.105, 0.03, -1, gaze));
  if (kind === 0) {
    parts.push(...eyes([0, 0.1]), ...brows(-0.25), ...arm(-1, [-0.13, 0.3, -0.15]), ...arm(1, [0.15, 0.32, -0.15]));
    parts.push(coat(CREAM, put(drum(0.022, 0.12, 7, 0.018), [0.15, 0.36, -0.17])), coat(RED, put(new THREE.SphereGeometry(0.07, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2), [0.15, 0.41, -0.17]), { smooth: true }));
    for (const [x, y, z] of [[0.15, 0.478, -0.18], [0.115, 0.455, -0.2], [0.19, 0.45, -0.2]] as const) parts.push(coat(0xffffff, put(egg(0.014, 0.01, 0.014, 0), [x, y, z]), { shade: 0 }));
  } else if (kind === 1) {
    // Shades on, thumbs up, flowers on his shirt.
    parts.push(...both((s) => coat(0x15151c, put(block(0.085, 0.05, 0.022, 0.012), [s * 0.05, 0.57, -0.125]), { shade: 0 })), coat(0x15151c, put(block(0.03, 0.012, 0.016, 0.004), [0, 0.582, -0.128]), { shade: 0 }));
    parts.push(...both((s) => coat(0xffffff, put(block(0.03, 0.007, 0.004, 0.001), [s * 0.05 - 0.012, 0.582, -0.138], [0, 0, 0.5]), { shade: 0 })));
    parts.push(...arm(-1, [-0.19, 0.38, -0.12]), ...arm(1, [0.19, 0.38, -0.12]), ...both((s) => coat(SKIN, put(drum(0.013, 0.05, 6), [s * 0.185, 0.425, -0.125]))));
    for (const [x, y, z] of [[-0.1, 0.17, -0.138], [0.09, 0.185, -0.142], [0.13, 0.32, -0.095], [-0.12, 0.31, -0.105]] as const) parts.push(coat(0xfff27a, put(egg(0.022, 0.022, 0.008, 0), [x, y, z]), { shade: 0 }));
  } else if (kind === 2) {
    parts.push(...eyes([0.25, 0.1]), ...brows(-0.1), ...arm(-1, [-0.15, 0.3, -0.13]), ...arm(1, [0.17, 0.34, -0.14]));
    parts.push(coat(0x8a5a2b, pipe([[0.17, 0.28, -0.1], [0.17, 0.5, -0.22], [0.165, 0.74, -0.3]], 0.009, 5), { shade: 0 }), coat(0xffffff, pipe([[0.165, 0.74, -0.3], [0.165, 0.4, -0.31]], 0.003, 3), { shade: 0 }), coat(0x5fc3e8, put(egg(0.022, 0.05, 0.03), [0.165, 0.37, -0.31])), coat(0x5fc3e8, put(spike(0.03, 0.035, 4), [0.165, 0.315, -0.31])));
  } else {
    parts.push(...eyes([0, -0.05]), ...brows(0.5, 0x8d8578), ...arm(-1, [-0.17, 0.27, -0.12]), ...arm(1, [0.16, 0.3, -0.16]));
    parts.push(coat(0x8a5a2b, put(block(0.022, 0.44, 0.022, 0.005), [0.17, 0.32, -0.19])), coat(CREAM, put(block(0.19, 0.17, 0.018, 0.006), [0.15, 0.5, -0.205]), { shade: 0.06 }), coat(CREAM, put(label('goAway', 0.165, 0.15), [0.15, 0.5, -0.2155], [0, Math.PI, 0])));
  }
  return weld(parts);
}

/** What is left of one, centred on the origin: a boot with some coat, a hat, a beard, a face. */
export const GNOME_BITS: ReadonlyArray<() => Geometry> = [
  () => weld([coat(0x2f6fe0, egg(0.08, 0.05, 0.08, 0)), coat(0x4a2f20, put(egg(0.05, 0.04, 0.08), [0, -0.04, -0.03]))]),
  () => weld([coat(RED, put(spun([[0.09, -0.07], [0.055, 0.02], [0, 0.12]], 8), [0, 0, 0]))]),
  () => weld([coat(CREAM, put(egg(0.08, 0.035, 0.1, 0), [0, 0, 0]))]),
  () => weld([coat(SKIN, egg(0.075, 0.06, 0.07)), coat(0xe98f72, put(egg(0.03, 0.028, 0.03, 0), [0, 0, -0.075])), ...both((s) => eye(s * 0.032, 0.025, -0.062, 0.02, -1))]),
];

// ---------------------------------------------------------------- giant dominoes

/** Pips, in the colours of a proper set. */
const PIP_COLORS = [0, 0x1fa2ff, 0x23a455, 0xe02f35, 0x8b4fd0, 0x1e3a8a, 0xff8a1f];
const PIPS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [],
  [[0, 0]],
  [[-1, 1], [1, -1]],
  [[-1, 1], [0, 0], [1, -1]],
  [[-1, 1], [1, 1], [-1, -1], [1, -1]],
  [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]],
  [[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]],
];

/** A domino with `top` and `bottom` pips on both faces: ivory, with an ebony middle. */
export function dominoShape(top: number, bottom: number): Geometry {
  const parts = [coat(0x1f2230, put(block(0.6, 1.2, 0.07, 0.03), [0, 0.6, 0]), { shade: 0 })];
  for (const s of [-1, 1]) {
    parts.push(coat(CREAM, put(block(0.6, 1.2, 0.045, 0.02), [0, 0.6, s * 0.0475]), { shade: 0.14 }));
    parts.push(coat(0x1f2230, put(block(0.48, 0.022, 0.01, 0.003), [0, 0.6, s * 0.07]), { shade: 0 }), coat(GOLD, put(egg(0.034, 0.034, 0.016), [0, 0.6, s * 0.072]), { smooth: true, shade: 0 }));
    for (const [count, middle] of [[top, 0.89], [bottom, 0.31]] as const) {
      for (const [px, py] of PIPS[count]!) parts.push(coat(PIP_COLORS[count]!, put(new THREE.CircleGeometry(0.056, 10), [px * 0.155, middle + py * 0.155, s * 0.0715], [0, s < 0 ? Math.PI : 0, 0]), { shade: 0 }));
    }
  }
  return weld(parts);
}

// ---------------------------------------------------------------- beach balls

const BALLS: ReadonlyArray<ReadonlyArray<number>> = [
  [0xff3b5c, 0xffffff, 0x2a9df4, 0xffffff, 0xffd23f, 0xffffff],
  [0xff7a1a, 0xffe14d, 0xff4fa3, 0xffe14d, 0x8b4fd0, 0xffe14d],
  [0x1f8f4a, 0x7ddc6a, 0x1f8f4a, 0x7ddc6a, 0x1f8f4a, 0x7ddc6a],
];
export const BALL_LOOKS = BALLS.length;
export function ballShape(kind: number): Geometry {
  const r = 0.42;
  const parts = BALLS[kind]!.map((color, i) => coat(color, put(new THREE.SphereGeometry(r, 3, 10, (i * Math.PI) / 3, Math.PI / 3), [0, r, 0]), { smooth: true, shade: 0 }));
  for (const s of [-1, 1]) parts.push(coat(kind === 2 ? 0x5a3a22 : 0xffffff, put(new THREE.SphereGeometry(r + 0.004, 12, 2, 0, Math.PI * 2, 0, 0.3), [0, r, 0], [s < 0 ? Math.PI : 0, 0, 0]), { smooth: true, shade: 0 }));
  parts.push(coat(0xd7dde6, put(drum(0.02, 0.03, 6), [0, r * 2 + 0.008, 0]), { shade: 0 }));
  return weld(parts);
}

// ---------------------------------------------------------------- the pane of glass

/** The timber trolley the pane stands on: everything but the glass. */
export function glassStand(width: number): Geometry {
  const wood = 0xc98f52;
  const parts = [coat(wood, put(block(width - 0.1, 0.09, 0.16, 0.02), [0, 0.245, 0]))];
  parts.push(
    ...both((s) => {
      const x = s * (width / 2 - 0.25);
      return [
        coat(wood, put(block(0.13, 0.1, 0.92, 0.02), [x, 0.17, 0])),
        ...both((e) => coat(0xb57c42, put(block(0.09, 0.62, 0.05, 0.012), [x, 0.46, e * 0.2], [e * -0.5, 0, 0]))),
        ...both((e) => [coat(DARK, put(drum(0.065, 0.05, 10), [x, 0.065, e * 0.36], [0, 0, Math.PI / 2])), coat(GOLD, put(drum(0.025, 0.056, 6), [x, 0.065, e * 0.36], [0, 0, Math.PI / 2]), { shade: 0 })]),
      ];
    }),
  );
  return weld(parts);
}

/** What is stuck on the glass, and goes with it: a taped cross, a notice and a bright edge. The middle of the pane is the origin. */
export function glassTrim(width: number, height: number): Geometry {
  const edge = 0xe6fbff;
  const long = Math.hypot(width, height) * 0.8;
  const lean = Math.atan2(height, width);
  const front = -0.031;
  return weld([
    ...both((s) => coat(edge, put(block(0.035, height, 0.06, 0.008), [(s * width) / 2, 0, 0]), { shade: 0 })),
    ...both((s) => coat(edge, put(block(width, 0.035, 0.06, 0.008), [0, (s * height) / 2, 0]), { shade: 0 })),
    ...both((s) => coat(0xf2dfae, put(block(long, 0.06, 0.004, 0.001), [0, 0, front + s * 0.001], [0, 0, s * lean]), { shade: 0 })),
    coat(0xffe14d, put(block(0.86, 0.43, 0.012, 0.004), [0, 0, front - 0.008]), { shade: 0 }),
    coat(0xffe14d, put(label('veryFragile', 0.82, 0.41), [0, 0, front - 0.0155], [0, Math.PI, 0])),
    // Glints, so it can be seen coming.
    ...[-0.36, -0.3].map((x, i) => coat(0xffffff, put(block(i ? 0.03 : 0.08, height * 0.42, 0.004, 0.001), [x * width, height * 0.18, front], [0, 0, 0.5]), { shade: 0 })),
  ]);
}

/** A jagged piece of glass about the size of the box (half sizes given), centred on the origin. */
export function shardShape(half: readonly [number, number, number]): Geometry {
  const [x, y, z] = half;
  return slab([[-x, -y * 0.7], [x * 0.5, -y], [x, y * 0.2], [x * 0.1, y], [-x * 0.6, y * 0.5]], z * 2);
}
