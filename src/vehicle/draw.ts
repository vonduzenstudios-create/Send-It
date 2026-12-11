/**
 * Code-drawn low-poly looks for every part, in the flat-colour style of the
 * Kenney and Quaternius models. Each part is one merged mesh with vertex
 * colours, so a vehicle covered in junk is still only a handful of draw calls.
 *
 * These are the fallbacks: a part whose catalogue entry names a model is
 * shown with that model instead once it has loaded. To replace a drawing
 * with your own model, add `model: { name: '…' }` to the part in
 * catalogue.ts. Nothing here affects physics.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PartId } from '../core/contracts';
import type { AxleStats, WheelStats } from './catalogue';

type V3 = [number, number, number];

/** One primitive: a geometry, where it goes, and its colour. */
interface Prim {
  geometry: THREE.BufferGeometry;
  position?: V3;
  rotation?: V3;
  scale?: V3;
  color: number;
}

const HALF_PI = Math.PI / 2;

const box = (color: number, size: V3, position: V3 = [0, 0, 0], rotation?: V3): Prim => ({
  geometry: new THREE.BoxGeometry(...size),
  position,
  rotation,
  color,
});
/** A cylinder (or cone, with a zero radius) standing along Y. */
const cyl = (color: number, top: number, bottom: number, height: number, sides: number, position: V3 = [0, 0, 0], rotation?: V3): Prim => ({
  geometry: new THREE.CylinderGeometry(top, bottom, height, sides),
  position,
  rotation,
  color,
});
/** A cylinder lying along X, the way wheels and axles do. */
const cylX = (color: number, top: number, bottom: number, length: number, sides: number, position: V3 = [0, 0, 0]): Prim =>
  cyl(color, top, bottom, length, sides, position, [0, 0, -HALF_PI]);
const blob = (color: number, radius: number, position: V3 = [0, 0, 0], scale?: V3): Prim => ({
  geometry: new THREE.IcosahedronGeometry(radius, 1),
  position,
  scale,
  color,
});
/** A ring around the X axis. */
const ringX = (color: number, radius: number, tube: number, sides: number, position: V3 = [0, 0, 0], scale?: V3): Prim => ({
  geometry: new THREE.TorusGeometry(radius, tube, 5, sides),
  position,
  rotation: [0, HALF_PI, 0],
  scale,
  color,
});

const MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0.05 });

/** Merges primitives into one mesh. `scale` stretches the whole drawing, for parts drawn in a -1..1 box. */
function build(prims: Prim[], scale?: V3): THREE.Mesh {
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const parts = prims.map((prim) => {
    // Indexed and non-indexed geometries cannot be merged together.
    const geometry = prim.geometry.index ? prim.geometry.toNonIndexed() : prim.geometry;
    if (geometry !== prim.geometry) prim.geometry.dispose();
    matrix.compose(
      new THREE.Vector3(...(prim.position ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(prim.rotation ?? [0, 0, 0]))),
      new THREE.Vector3(...(prim.scale ?? [1, 1, 1])),
    );
    geometry.applyMatrix4(matrix);
    geometry.deleteAttribute('uv');
    color.set(prim.color);
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  });
  const merged = mergeGeometries(parts) ?? new THREE.BufferGeometry();
  for (const part of parts) part.dispose();
  if (scale) merged.scale(...scale);
  merged.computeVertexNormals();
  // Each mesh gets its own material instance so `disposeObject` can free it safely.
  return new THREE.Mesh(merged, MATERIAL.clone());
}

// Colours, kept few and flat.
const WOOD = 0xb5814a;
const WOOD_DARK = 0x8a5a3c;
const WHITE = 0xf2f0e8;
const STEEL = 0xb8bcc4;
const IRON = 0x4a4e57;
const BLACK = 0x26262b;
const RED = 0xe4572e;
const BLUE = 0x3fa7d6;
const YELLOW = 0xffd23f;
const GREEN = 0x39d98a;
const CARDBOARD = 0xc9a06a;

// ---------------------------------------------------------------- frames, junk
// Drawn inside a box running from -1 to 1 on every axis, then stretched to
// the part's real half extents. +Y is up and +Z is the front.

const BOXED: Record<PartId, () => Prim[]> = {
  // frames
  'cardboard-box': () => [
    box(CARDBOARD, [2, 1.96, 2], [0, -0.02, 0]),
    box(0xe0c9a0, [0.3, 0.04, 2.02], [0, 0.98, 0]),
    box(0xb08a58, [2.02, 0.5, 0.04], [0, 0.6, 1]),
  ],
  fridge: () => [
    box(WHITE, [2, 1.9, 2], [0, -0.05, 0]),
    box(0xcfd6da, [2.02, 0.1, 0.03], [0, 0.93, 0.3]),
    box(IRON, [0.1, 0.1, 0.45], [0.7, 0.95, 0.62]),
    box(IRON, [0.1, 0.1, 0.7], [0.7, 0.95, -0.2]),
  ],
  'twin-bed-frame': () => [
    box(WOOD_DARK, [2, 0.7, 2], [0, -0.65, 0]),
    box(WHITE, [1.9, 0.8, 1.85], [0, 0.1, 0.05]),
    box(0x6fb7e0, [1.92, 0.82, 1.2], [0, 0.11, 0.38]),
    box(WHITE, [1.3, 0.3, 0.32], [0, 0.62, -0.68]),
    box(WOOD_DARK, [2, 2, 0.08], [0, 0, -0.96]),
  ],
  bathtub: () => [
    box(WHITE, [2, 0.3, 2], [0, -0.75, 0]),
    box(WHITE, [0.16, 1.7, 2], [-0.92, 0.15, 0]),
    box(WHITE, [0.16, 1.7, 2], [0.92, 0.15, 0]),
    box(WHITE, [2, 1.7, 0.12], [0, 0.15, -0.94]),
    box(WHITE, [2, 1.7, 0.12], [0, 0.15, 0.94]),
    box(0x7fd0e8, [1.7, 0.06, 1.8], [0, 0.45, 0]),
    box(STEEL, [0.12, 0.35, 0.1], [0, 1.05, -0.9]),
    ...[-0.8, 0.8].flatMap((x) => [-0.85, 0.85].map((z) => box(YELLOW, [0.2, 0.2, 0.14], [x, -0.9, z]))),
  ],
  pallet: () => [
    ...[-0.85, 0, 0.85].map((x) => box(WOOD_DARK, [0.26, 1.1, 2], [x, -0.1, 0])),
    ...[-0.84, -0.42, 0, 0.42, 0.84].map((z) => box(WOOD, [2, 0.45, 0.3], [0, 0.78, z])),
    ...[-0.84, 0, 0.84].map((z) => box(WOOD, [2, 0.35, 0.3], [0, -0.82, z])),
  ],
  'shopping-cart': () => [
    box(STEEL, [2, 0.12, 2], [0, -0.6, 0]),
    box(STEEL, [0.08, 1.5, 2], [-0.96, 0.2, 0]),
    box(STEEL, [0.08, 1.5, 2], [0.96, 0.2, 0]),
    box(STEEL, [2, 1.5, 0.06], [0, 0.2, 0.97]),
    box(STEEL, [2, 1.5, 0.06], [0, 0.2, -0.97]),
    box(0x9aa0aa, [1.9, 0.1, 1.9], [0, 0.2, 0]),
    box(RED, [2.1, 0.14, 0.1], [0, 0.95, -1.05]),
    box(IRON, [1.6, 0.2, 1.7], [0, -0.9, 0]),
  ],
  'old-door': () => [
    box(0x7a4b2a, [2, 2, 2]),
    box(0x966039, [1.3, 0.3, 0.75], [0, 1, 0.48]),
    box(0x966039, [1.3, 0.3, 0.75], [0, 1, -0.48]),
    blob(YELLOW, 0.09, [0.78, 1.6, 0.05], [1, 12, 0.42]),
  ],
  couch: () => [
    box(0x8a4f7d, [2, 0.9, 2], [0, -0.55, 0]),
    box(0x8a4f7d, [2, 2, 0.55], [0, 0, -0.72]),
    box(0x7a416d, [0.3, 1.5, 2], [-0.85, -0.25, 0]),
    box(0x7a416d, [0.3, 1.5, 2], [0.85, -0.25, 0]),
    box(0xb06aa0, [0.8, 0.3, 1.3], [-0.42, 0.05, 0.2]),
    box(0xb06aa0, [0.8, 0.3, 1.3], [0.42, 0.05, 0.2]),
  ],
  'picnic-table': () => [
    // Top and two benches, each of separate boards, on A-frame legs.
    ...[-0.4, -0.13, 0.14, 0.41].map((x) => box(WOOD, [0.25, 0.12, 2], [x, 0.94, 0])),
    ...[-0.86, 0.86].flatMap((x) => [box(WOOD, [0.13, 0.1, 2], [x - 0.07, 0.02, 0]), box(WOOD, [0.13, 0.1, 2], [x + 0.07, 0.02, 0])]),
    ...[-0.72, 0.72].flatMap((z): Prim[] => [
      box(WOOD_DARK, [1.9, 0.12, 0.08], [0, -0.1, z]),
      box(WOOD_DARK, [1.1, 0.12, 0.08], [0, 0.82, z]),
      box(WOOD_DARK, [0.14, 2.1, 0.08], [-0.5, -0.08, z + 0.05], [0, 0, -0.38]),
      box(WOOD_DARK, [0.14, 2.1, 0.08], [0.5, -0.08, z + 0.05], [0, 0, 0.38]),
    ]),
    box(WOOD_DARK, [0.1, 0.1, 1.5], [0, 0.78, 0]),
  ],
  'ping-pong-table': () => [
    box(0x1f7a5c, [2, 1.6, 2], [0, 0.2, 0]),
    box(IRON, [1.96, 0.4, 1.96], [0, -0.8, 0]),
    box(WHITE, [0.03, 1.62, 2], [0, 0.2, 0]),
    box(WHITE, [2, 1.62, 0.02], [0, 0.2, 0.99]),
    box(WHITE, [2, 1.62, 0.02], [0, 0.2, -0.99]),
    box(WHITE, [0.03, 1.62, 2], [-0.985, 0.2, 0]),
    box(WHITE, [0.03, 1.62, 2], [0.985, 0.2, 0]),
    box(0xdfe6ea, [2.06, 4.5, 0.012], [0, 3, 0]),
    box(IRON, [0.05, 5, 0.03], [-1.02, 2.6, 0]),
    box(IRON, [0.05, 5, 0.03], [1.02, 2.6, 0]),
  ],
  'vending-machine': () => [
    box(RED, [2, 1.9, 2], [0, -0.05, 0]),
    box(0x9fd8ee, [1.15, 0.06, 1.25], [-0.3, 0.92, 0.25]),
    ...[-0.2, 0.15, 0.5, 0.85].map((z) => box(WHITE, [1.05, 0.04, 0.03], [-0.3, 0.95, z - 0.1])),
    ...[-0.62, -0.3, 0.02].flatMap((x) => [0.05, 0.4, 0.72].map((z, i) => box([YELLOW, GREEN, BLUE][i]!, [0.16, 0.05, 0.16], [x, 0.94, z]))),
    box(BLACK, [1.15, 0.06, 0.28], [-0.3, 0.92, -0.72]),
    box(IRON, [0.4, 0.06, 0.5], [0.66, 0.92, 0.3]),
    box(GREEN, [0.24, 0.08, 0.1], [0.66, 0.94, 0.42]),
    box(WHITE, [1.7, 0.03, 0.22], [0, 0.93, -0.42]),
  ],
  'upright-piano': () => [
    box(0x3b2314, [2, 2, 1.1], [0, 0, -0.45]),
    box(0x3b2314, [2, 1.0, 2], [0, -0.5, 0]),
    box(0x4a2d1a, [2.04, 0.1, 0.9], [0, 0.05, 0.5]),
    box(WHITE, [1.8, 0.06, 0.5], [0, 0.12, 0.68]),
    ...Array.from({ length: 10 }, (_, i) => box(BLACK, [0.07, 0.08, 0.28], [-0.78 + i * 0.173 + (i % 3 === 2 ? 0.05 : 0), 0.14, 0.58])),
    box(0x4a2d1a, [1.5, 0.5, 0.05], [0, 0.55, 0.12]),
    box(0x4a2d1a, [0.14, 1.0, 0.4], [-0.9, -0.5, 0.75]),
    box(0x4a2d1a, [0.14, 1.0, 0.4], [0.9, -0.5, 0.75]),
    box(YELLOW, [0.1, 0.05, 0.2], [-0.12, -0.9, 1.02]),
    box(YELLOW, [0.1, 0.05, 0.2], [0.12, -0.9, 1.02]),
  ],
  'porta-potty': () => [
    // Lying on its back: the door faces up, the roof is the front.
    box(0x2f9e8f, [2, 1.9, 1.9], [0, -0.05, -0.05]),
    box(WHITE, [2.04, 2.0, 0.14], [0, 0, 0.93]),
    box(0x4fc4b3, [1.3, 0.06, 1.6], [0, 0.92, -0.1]),
    box(IRON, [0.1, 0.1, 0.22], [0.5, 0.97, 0]),
    box(WHITE, [0.5, 0.05, 0.3], [0, 0.96, 0.45]),
    box(RED, [0.18, 0.06, 0.12], [0.12, 0.97, 0.45]),
    cyl(0x266d64, 0.14, 0.14, 0.3, 6, [-0.6, 0.7, 1.05], [HALF_PI, 0, 0]),
    box(0x266d64, [2.02, 0.2, 0.08], [0, -0.85, -0.6]),
    box(0x266d64, [2.02, 0.2, 0.08], [0, -0.85, 0.4]),
  ],
  'filing-cabinet': () => [
    box(0x8d99a6, [2, 2, 2]),
    ...[-0.66, 0, 0.66].flatMap((z): Prim[] => [
      box(0xa7b1bc, [1.7, 0.05, 0.58], [0, 1, z]),
      box(IRON, [0.7, 0.1, 0.05], [0, 1.06, z + 0.12]),
      box(WHITE, [0.5, 0.04, 0.12], [0, 1.03, z - 0.12]),
    ]),
    box(WHITE, [1.2, 0.3, 0.04], [0.2, 0.7, 1.0], [0, 0, 0.2]),
  ],
  coffin: () => [
    // Widest at the shoulders, a third of the way back from the head (the front).
    box(0x6b4226, [1.3, 1.7, 0.7], [0, -0.15, 0.65]),
    box(0x6b4226, [2, 1.7, 0.5], [0, -0.15, 0.25]),
    box(0x6b4226, [1.7, 1.7, 0.5], [0, -0.15, -0.25]),
    box(0x6b4226, [1.35, 1.7, 0.5], [0, -0.15, -0.75]),
    box(0x8a5a3c, [1.1, 0.3, 0.66], [0, 0.85, 0.65]),
    box(0x8a5a3c, [1.8, 0.3, 0.5], [0, 0.85, 0.25]),
    box(0x8a5a3c, [1.5, 0.3, 0.5], [0, 0.85, -0.25]),
    box(0x8a5a3c, [1.15, 0.3, 0.46], [0, 0.85, -0.75]),
    box(YELLOW, [0.14, 0.06, 0.5], [0, 1.01, 0.3]),
    box(YELLOW, [0.5, 0.06, 0.07], [0, 1.01, 0.38]),
    ...[-1, 1].flatMap((x) => [0.25, -0.4].map((z) => box(YELLOW, [0.08, 0.2, 0.22], [x * (z > 0 ? 1.02 : 0.83), 0, z]))),
  ],
  canoe: () => [
    // A half-round hull with pointed ends, open on top: the darker floor sits just below the rim.
    ...([[1, 1, 0, 1.1], [0, 1, 0.775, 0.45], [1, 0, -0.775, 0.45]] as const).flatMap(([top, bottom, z, length]): Prim[] => [
      { geometry: new THREE.CylinderGeometry(top, bottom, length, 10, 1, false, -HALF_PI, Math.PI), position: [0, 1, z], rotation: [HALF_PI, 0, 0], scale: [1, 1, 2], color: 0xc8102e },
      { geometry: new THREE.CylinderGeometry(top * 0.9, bottom * 0.9, length, 10), position: [0, 0.55, z], rotation: [HALF_PI, 0, 0], scale: [1, 1, 0.02], color: 0x7a0a1c },
      { geometry: new THREE.CylinderGeometry(top, bottom, length, 10), position: [0, 0.93, z], rotation: [HALF_PI, 0, 0], scale: [1, 1, 0.07], color: WHITE },
      { geometry: new THREE.CylinderGeometry(top * 0.9, bottom * 0.9, length, 10), position: [0, 0.95, z], rotation: [HALF_PI, 0, 0], scale: [1, 1, 0.08], color: 0x7a0a1c },
    ]),
    box(WOOD, [1.9, 0.3, 0.07], [0, 0.95, 0.28]),
    box(WOOD, [1.9, 0.3, 0.07], [0, 0.95, -0.3]),
    box(0xc8102e, [0.5, 0.12, 0.2], [0, 1.0, 0.86]),
    box(0xc8102e, [0.5, 0.12, 0.2], [0, 1.0, -0.86]),
  ],
  'hay-bale': () => [
    box(0xd9b44a, [2, 2, 2]),
    box(0xc79f35, [2.02, 1.5, 0.06], [0, 0, 0.5]),
    box(0xc79f35, [2.02, 1.5, 0.06], [0, 0, -0.5]),
    box(0xe8cc6e, [0.5, 0.2, 0.3], [-0.5, 1.0, 0.1], [0, 0.4, 0]),
    box(0xe8cc6e, [0.4, 0.2, 0.25], [0.6, 1.0, -0.6], [0, -0.5, 0]),
    box(RED, [2.04, 2.04, 0.05], [0, 0, 0.45]),
    box(RED, [2.04, 2.04, 0.05], [0, 0, -0.45]),
  ],

  // junk that used to be seats
  'lawn-chair': () => [
    box(BLUE, [1.8, 0.12, 1.3], [0, -0.1, 0.3]),
    box(BLUE, [1.8, 1.1, 0.12], [0, 0.45, -0.45], [-0.2, 0, 0]),
    ...[-0.9, 0.9].flatMap((x) => [box(WHITE, [0.12, 1.0, 0.12], [x, -0.5, 0.85]), box(WHITE, [0.12, 1.0, 0.12], [x, -0.5, -0.4]), box(WHITE, [0.12, 0.1, 1.5], [x, 0.25, 0.2])]),
  ],
  bucket: () => [cyl(RED, 0.72, 1, 2, 8), cyl(0xb8401f, 1.02, 1.02, 0.14, 8, [0, -0.9, 0])],
  toilet: () => [
    box(WHITE, [0.9, 0.7, 1.1], [0, -0.65, 0.1]),
    cyl(WHITE, 0.85, 0.5, 0.7, 8, [0, -0.1, 0.25], undefined),
    cyl(0xdcd8cc, 0.7, 0.7, 0.08, 8, [0, 0.27, 0.25]),
    box(WHITE, [1.7, 1.1, 0.55], [0, 0.42, -0.72]),
    box(STEEL, [0.25, 0.08, 0.12], [-0.6, 0.75, -0.42]),
  ],
  'bean-bag': () => [blob(0x9b5de5, 1, [0, -0.2, 0], [1, 0.8, 1]), blob(0xb07cf0, 0.55, [0, 0.45, -0.2], [1.2, 0.9, 1])],
  'bar-stool': () => [
    cyl(RED, 1, 1, 0.22, 8, [0, 0.89, 0]),
    cyl(STEEL, 0.14, 0.14, 1.7, 6, [0, 0, 0]),
    cyl(STEEL, 0.7, 0.7, 0.06, 8, [0, -0.3, 0]),
    cyl(STEEL, 0.9, 1, 0.14, 8, [0, -0.93, 0]),
  ],

  // junk
  anvil: () => [
    box(IRON, [1.3, 0.45, 1.1], [0, -0.78, 0]),
    box(IRON, [0.7, 0.75, 0.6], [0, -0.2, 0]),
    box(0x5a5f69, [1.8, 0.7, 1.4], [0, 0.6, -0.25]),
    cyl(0x5a5f69, 0, 0.32, 0.6, 5, [0, 0.65, 0.72], [HALF_PI, 0, 0]),
  ],
  'bowling-ball': () => [blob(0x6a2c91, 1), blob(BLACK, 0.12, [0.2, 0.75, 0.55]), blob(BLACK, 0.12, [-0.2, 0.75, 0.55]), blob(BLACK, 0.12, [0, 0.52, 0.8])],
  'cinder-block': () => [box(0x9a9a94, [2, 1.96, 2], [0, -0.02, 0]), box(0x55554f, [1.2, 0.06, 0.7], [0, 0.98, 0.47]), box(0x55554f, [1.2, 0.06, 0.7], [0, 0.98, -0.47])],
  'traffic-cone': () => [box(0xff7a1a, [2, 0.14, 2], [0, -0.93, 0]), cyl(0xff7a1a, 0.14, 0.7, 1.86, 8, [0, 0.07, 0]), cyl(WHITE, 0.4, 0.52, 0.32, 8, [0, 0.1, 0])],
  microwave: () => [
    box(0xdadde2, [2, 2, 1.96], [0, 0, -0.02]),
    box(BLACK, [1.2, 1.4, 0.06], [-0.28, 0, 0.98]),
    box(0x6d7480, [0.42, 1.6, 0.06], [0.72, 0, 0.98]),
    box(GREEN, [0.3, 0.16, 0.08], [0.72, 0.55, 0.99]),
  ],
  watermelon: () => [blob(0x2f8f3f, 1, [0, 0, 0], [0.9, 0.9, 1]), blob(0x1f6a2d, 0.6, [0, 0, 0], [1.2, 1.45, 0.5]), cyl(WOOD_DARK, 0.05, 0.05, 0.2, 5, [0, 0, 1], [HALF_PI, 0, 0])],
  'garden-gnome': () => [
    cyl(BLUE, 0.6, 0.9, 0.9, 6, [0, -0.55, 0]),
    blob(0xf0c8a0, 0.5, [0, 0.12, 0]),
    cyl(WHITE, 0.45, 0, 0.5, 5, [0, -0.2, 0.35]),
    cyl(RED, 0, 0.55, 0.75, 6, [0, 0.62, 0]),
  ],
  'car-battery': () => [
    box(BLACK, [2, 1.6, 2], [0, -0.2, 0]),
    box(0x6d7480, [2, 0.3, 2], [0, 0.72, 0]),
    cyl(RED, 0.16, 0.16, 0.3, 6, [-0.6, 0.95, 0], undefined),
    cyl(BLUE, 0.16, 0.16, 0.3, 6, [0.6, 0.95, 0], undefined),
  ],
  'crt-tv': () => [
    box(0x5b4636, [2, 1.9, 1.5], [0, -0.05, 0.25]),
    box(0x4a3729, [1.4, 1.4, 0.6], [0, -0.1, -0.7]),
    box(0x7fd0c8, [1.4, 1.3, 0.06], [-0.2, 0, 1]),
    box(BLACK, [0.3, 1.2, 0.06], [0.75, 0, 1]),
    box(STEEL, [0.04, 0.6, 0.04], [-0.3, 1.1, 0], [0, 0, 0.5]),
    box(STEEL, [0.04, 0.6, 0.04], [0.3, 1.1, 0], [0, 0, -0.5]),
  ],
  dumbbell: () => [cylX(STEEL, 0.3, 0.3, 1.4, 6), cylX(IRON, 1, 1, 0.45, 8, [-0.77, 0, 0]), cylX(IRON, 1, 1, 0.45, 8, [0.77, 0, 0])],
  'rubber-duck': () => [
    blob(YELLOW, 0.8, [0, -0.3, -0.15], [1, 0.8, 1.1]),
    blob(YELLOW, 0.5, [0, 0.45, 0.35]),
    box(0xff7a1a, [0.4, 0.14, 0.35], [0, 0.4, 0.85]),
    cyl(YELLOW, 0, 0.35, 0.5, 4, [0, -0.05, -0.95], [-1, 0, 0]),
  ],
  toaster: () => [
    box(STEEL, [2, 1.7, 2], [0, -0.15, 0]),
    box(BLACK, [1.4, 0.06, 0.34], [0, 0.71, 0.42]),
    box(BLACK, [1.4, 0.06, 0.34], [0, 0.71, -0.42]),
    box(0xd9a15a, [1.2, 0.55, 0.22], [0, 0.72, 0.42]),
    box(BLACK, [0.1, 0.3, 0.4], [1.02, 0.2, 0]),
  ],
  'patio-umbrella': () => [
    cyl(STEEL, 0.035, 0.035, 2, 6),
    cyl(RED, 0, 1, 0.5, 8, [0, 0.72, 0]),
    cyl(WHITE, 0.5, 0.52, 0.03, 8, [0, 0.76, 0]),
    cyl(IRON, 0.25, 0.3, 0.2, 8, [0, -0.9, 0]),
  ],

  // junk that is no use at all
  'smelly-sock': () => [
    box(WHITE, [1.5, 1.3, 1.2], [0, -0.3, -0.4]),
    box(WHITE, [1.5, 1.4, 0.9], [0, 0.2, 0.5], [0.5, 0, 0]),
    box(RED, [1.56, 0.9, 0.2], [0, -0.3, -0.9]),
    box(0xb9b39a, [1.56, 0.8, 0.5], [0, 0.45, 0.72], [0.5, 0, 0]),
    // The smell.
    ...[-0.5, 0.1, 0.6].map((z, i) => box(0x9acd32, [0.2, 0.7, 0.06], [i - 1, 1.2 + (i % 2) * 0.5, z], [0, 0, 0.4 - i * 0.4])),
  ],
  'banana-peel': () => [
    cyl(YELLOW, 0.2, 0.35, 0.9, 5, [0, 0.3, 0]),
    cyl(WOOD_DARK, 0.1, 0.12, 0.5, 4, [0, 0.8, 0]),
    ...[0, 1, 2, 3].map((i) => box(i % 2 ? 0xf5e58a : YELLOW, [0.4, 0.25, 1.0], [Math.sin((i * Math.PI) / 2) * 0.55, -0.6, Math.cos((i * Math.PI) / 2) * 0.55], [0, (i * Math.PI) / 2, 0])),
  ],
  'pizza-box': () => [
    box(0xe8dcc0, [2, 1.9, 2], [0, -0.05, 0]),
    cyl(RED, 0.62, 0.62, 0.2, 8, [0, 0.9, 0]),
    cyl(0xf6c945, 0.42, 0.42, 0.24, 8, [0, 0.9, 0]),
    box(0x8a6a3a, [0.5, 0.2, 0.35], [0.6, 0.92, 0.6], [0, 0.6, 0]),
  ],
  'rubber-chicken': () => [
    blob(0xf5d76e, 0.75, [0, 0, -0.25], [1, 1, 0.75]),
    cyl(0xf5d76e, 0.35, 0.6, 0.6, 6, [0, 0.1, 0.35], [HALF_PI, 0, 0]),
    blob(0xf5d76e, 0.42, [0, 0.25, 0.78], [1, 1, 0.3]),
    box(RED, [0.2, 0.5, 0.12], [0, 0.75, 0.8]),
    cyl(0xff7a1a, 0, 0.2, 0.16, 4, [0, 0.2, 0.96], [HALF_PI, 0, 0]),
    box(0xff7a1a, [0.16, 0.16, 0.3], [-0.4, -0.3, -0.85]),
    box(0xff7a1a, [0.16, 0.16, 0.3], [0.4, -0.3, -0.85]),
  ],
  'old-boot': () => [
    box(0x5a3a22, [1.7, 1.5, 0.95], [0, 0.25, -0.5]),
    box(0x5a3a22, [1.7, 0.8, 1.2], [0, -0.45, 0.38]),
    box(BLACK, [1.9, 0.2, 2], [0, -0.9, 0]),
    box(0x3d2616, [1.8, 0.2, 1.0], [0, 0.95, -0.5]),
    ...[0.0, 0.3].map((z) => box(YELLOW, [1.0, 0.08, 0.06], [0, 0.0 + z * 0.3, z])),
    box(0xf0c8a0, [0.5, 0.2, 0.25], [0.3, -0.5, 0.98]),
  ],
  'fish-bones': () => [
    box(WHITE, [0.5, 0.2, 1.3], [0, 0, -0.1]),
    ...[-0.55, -0.3, -0.05, 0.2].map((z, i) => box(WHITE, [0.4, 1.5 - i * 0.25, 0.06], [0, 0, z])),
    box(0xdfe6ea, [0.7, 1.1, 0.4], [0, 0, 0.75]),
    box(BLACK, [0.74, 0.2, 0.08], [0, 0.2, 0.82]),
    box(WHITE, [0.4, 1.7, 0.06], [0, 0, -0.95], [0.5, 0, 0]),
    box(WHITE, [0.4, 1.7, 0.06], [0, 0, -0.95], [-0.5, 0, 0]),
  ],
  'teddy-bear': () => [
    blob(0x9c6b3f, 0.75, [0, -0.35, 0], [1, 0.8, 1]),
    blob(0x9c6b3f, 0.5, [0, 0.5, 0.05], [1.1, 0.75, 1.3]),
    blob(0x9c6b3f, 0.2, [-0.45, 0.88, 0], [1, 0.7, 1]),
    blob(0x9c6b3f, 0.2, [0.45, 0.88, 0], [1, 0.7, 1]),
    blob(0xd9b98a, 0.22, [0, 0.42, 0.72], [1.2, 0.6, 1]),
    blob(BLACK, 0.07, [-0.2, 0.6, 0.72]),
    box(0x9c6b3f, [0.4, 0.3, 1.0], [-0.7, -0.75, 0.35]),
    box(0x9c6b3f, [0.4, 0.3, 1.0], [0.7, -0.75, 0.35]),
    box(0x9c6b3f, [0.35, 0.6, 0.5], [-0.82, -0.1, 0.2], [0, 0, -0.5]),
    box(0x4f7fbf, [0.3, 0.3, 0.1], [0.25, -0.3, 0.92], [0, 0, 0.3]),
  ],
  'tin-can': () => [
    cyl(STEEL, 1, 1, 2, 8),
    cyl(RED, 1.03, 1.03, 1.2, 8, [0, -0.1, 0]),
    cyl(0x8d929b, 0.9, 0.9, 0.3, 8, [0.25, 1.0, 0], [0, 0, -0.5]),
  ],
  plunger: () => [
    cyl(WOOD, 0.14, 0.14, 1.6, 6, [0, 0.2, 0]),
    cyl(0xc8102e, 0.3, 1, 0.5, 8, [0, -0.75, 0]),
    cyl(0xa50d26, 1, 1, 0.08, 8, [0, -0.96, 0]),
  ],
  'pool-flamingo': () => [
    ringX(0xff8fb5, 0.62, 0.3, 10, [0, -0.62, -0.15], [1, 1, 1]),
    cyl(0xff8fb5, 0.13, 0.17, 1.2, 6, [0, 0.0, 0.62], [0.25, 0, 0]),
    blob(0xff8fb5, 0.24, [0, 0.72, 0.82], [0.8, 0.6, 0.9]),
    box(BLACK, [0.14, 0.12, 0.3], [0, 0.62, 1.0], [0.6, 0, 0]),
    box(WHITE, [0.5, 0.25, 0.4], [0, -0.35, -0.75], [-0.5, 0, 0]),
  ].map((p, i) => (i === 0 ? { ...p, rotation: [HALF_PI, 0, 0] as V3, scale: [1.3, 1.3, 1] as V3 } : p)),
  'toilet-roll': () => [cyl(WHITE, 1, 1, 2, 10), cyl(0xb89a6a, 0.42, 0.42, 2.02, 6), box(WHITE, [0.9, 0.04, 0.9], [0.55, -0.98, 0.9])],
  lampshade: () => [
    cyl(0xe9d8a6, 0.55, 1, 1.5, 8, [0, 0.25, 0]),
    cyl(0xb08a3c, 0.57, 0.57, 0.08, 8, [0, 1.0, 0]),
    cyl(0xb08a3c, 1.02, 1.02, 0.08, 8, [0, -0.5, 0]),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => box(RED, [0.06, 0.5, 0.06], [Math.sin((i * Math.PI) / 4) * 0.95, -0.75, Math.cos((i * Math.PI) / 4) * 0.95])),
  ],

  // wings: lying flat, the root at -X and the tip at +X
  'wood-plank': () => [box(WOOD, [2, 2, 2]), box(WOOD_DARK, [0.06, 2.02, 2.02], [-0.5, 0, 0]), box(WOOD_DARK, [0.04, 2.04, 0.3], [0.45, 0, 0.3]), blob(IRON, 0.05, [-0.9, 1, 0.5], [1, 2, 3])],
  'scaffold-board': () => [
    box(0xd4b07a, [2, 2, 2]),
    box(STEEL, [0.05, 2.3, 2.06], [0.97, 0, 0]),
    box(STEEL, [0.05, 2.3, 2.06], [-0.97, 0, 0]),
    box(YELLOW, [0.14, 2.04, 2.02], [0.82, 0, 0]),
    box(WOOD_DARK, [0.3, 2.04, 0.25], [0.1, 0, -0.4]),
  ],
  'fence-panel': () => [
    box(WOOD_DARK, [2, 1.2, 0.16], [0, -0.3, 0.55]),
    box(WOOD_DARK, [2, 1.2, 0.16], [0, -0.3, -0.55]),
    ...[-0.86, -0.52, -0.18, 0.16, 0.5, 0.84].flatMap((x): Prim[] => [
      box(WHITE, [0.26, 1.0, 1.75], [x, 0.4, -0.12]),
      cyl(WHITE, 0, 0.19, 0.26, 4, [x, 0.4, 0.87], [HALF_PI, Math.PI / 4, 0]),
    ]),
  ],
  'ironing-board': () => [
    box(0x8fc9e8, [1.6, 1.4, 2], [-0.2, 0.3, 0]),
    cyl(0x8fc9e8, 0, 1, 0.42, 3, [0.8, 0.3, 0], [0, 0, -HALF_PI]),
    box(WHITE, [1.2, 1.44, 0.2], [-0.2, 0.3, 0.3]),
    box(WHITE, [1.2, 1.44, 0.2], [-0.2, 0.3, -0.4]),
    box(STEEL, [1.5, 0.6, 0.08], [-0.1, -0.7, 0.5], [0, 0.12, 0]),
    box(STEEL, [1.5, 0.6, 0.08], [-0.1, -0.7, -0.5], [0, -0.12, 0]),
  ],
  surfboard: () => [
    box(0xffe08a, [1.3, 1.6, 2], [-0.05, 0, 0]),
    box(0xffe08a, [0.3, 1.6, 1.6], [0.72, 0, 0]),
    box(0xffe08a, [0.14, 1.6, 1.0], [0.93, 0, 0]),
    box(0xffe08a, [0.3, 1.6, 1.5], [-0.85, 0, 0]),
    box(RED, [1.96, 1.64, 0.22], [0, 0, 0]),
    box(BLUE, [0.2, 1.64, 1.7], [0.3, 0, 0]),
    box(BLACK, [0.3, 2.2, 0.08], [-0.8, -1.6, 0]),
  ],
  ladder: () => [
    box(STEEL, [2, 2, 0.16], [0, 0, 0.92]),
    box(STEEL, [2, 2, 0.16], [0, 0, -0.92]),
    ...[-0.86, -0.62, -0.38, -0.14, 0.1, 0.34, 0.58, 0.82].map((x) => box(0x9aa0aa, [0.05, 1.2, 1.8], [x, 0, 0])),
    box(RED, [0.08, 2.1, 0.2], [0.96, 0, 0.92]),
    box(RED, [0.08, 2.1, 0.2], [0.96, 0, -0.92]),
  ],
  'canoe-paddle': () => [
    box(WOOD, [1.3, 1.4, 0.3], [-0.35, 0, 0]),
    box(WOOD_DARK, [0.08, 1.8, 0.8], [-0.96, 0, 0]),
    box(0xd9763a, [0.7, 0.9, 2], [0.62, 0, 0]),
    box(0xd9763a, [0.14, 0.9, 1.4], [0.24, 0, 0]),
    box(WHITE, [0.1, 0.94, 2.02], [0.7, 0, 0]),
  ],
};

/** A frame, piece of junk or wing, drawn to fill its half extents. Unknown ids get a plain box. */
export function drawBoxed(id: PartId, half: readonly [number, number, number]): THREE.Mesh {
  const prims = BOXED[id]?.() ?? [box(0xff00ff, [2, 2, 2])];
  return build(prims, [half[0], half[1], half[2]]);
}

// ---------------------------------------------------------------- wheels
// Drawn at real size: spinning around X, `r` in radius and `w` wide.

const WHEEL: Record<PartId, (r: number, w: number) => Prim[]> = {
  'bike-tire': (r, w) => [
    ringX(BLACK, r - w / 2, w / 2, 14),
    ringX(STEEL, r - w * 1.1, w * 0.25, 14),
    cylX(STEEL, 0.035, 0.035, w * 1.6, 6),
    ...[0, 1, 2].map((i) => box(STEEL, [0.008, (r - w) * 2, 0.008], [0, 0, 0], [(i * Math.PI) / 3, 0, 0])),
  ],
  'pizza-pan': (r, w) => [cylX(STEEL, r, r, w, 12), cylX(0x8d929b, r * 0.86, r * 0.86, w * 1.3, 12), cylX(0xd9a15a, r * 0.3, r * 0.3, w * 1.6, 6)],
  'toilet-seat': (r, w) => [ringX(WHITE, r * 0.8, r * 0.2, 12, [0, 0, 0], [0.88, 1, w / (r * 0.4)]), box(STEEL, [w, r * 0.12, r * 0.5], [0, 0, 0]), box(STEEL, [w, r * 1.5, r * 0.08], [0, 0, 0])],
  'stop-sign': (r, w) => [
    cylX(WHITE, r, r, w, 8),
    cylX(0xd62828, r * 0.9, r * 0.9, w * 1.4, 8),
    box(WHITE, [w * 1.8, r * 0.22, r * 1.1]),
  ],
  'inner-tube': (r, w) => [ringX(BLACK, r * 0.66, r * 0.34, 12, [0, 0, 0], [1, 1, w / (r * 0.68)]), box(STEEL, [w * 0.5, r * 1.3, 0.03]), box(STEEL, [w * 0.5, 0.03, r * 1.3])],
  // A pool ring: dough, pink icing on the outside face, and sprinkles.
  'pool-donut': (r, w) => {
    const ring = r - w / 2;
    const sprinkles = [0.3, 1.2, 2.0, 2.9, 3.7, 4.6, 5.5].map((a, i) =>
      box([0xffffff, 0x4cc9f0, 0xffd166, 0x06d6a0][i % 4]!, [0.012, 0.025, 0.07], [w * 0.47, Math.sin(a) * ring, Math.cos(a) * ring], [a * 2, 0, 0]),
    );
    return [ringX(0xe0a96d, ring, w / 2, 14), ringX(0xff7eb6, ring, w / 2 * 1.04, 14, [w * 0.14, 0, 0], [1, 1, 0.72]), ...sprinkles];
  },
  'vinyl-record': (r, w) => [cylX(BLACK, r, r, w, 14), cylX(RED, r * 0.36, r * 0.36, w * 1.6, 10), cylX(WHITE, r * 0.06, r * 0.06, w * 2.4, 5)],
  'cheese-wheel': (r, w) => [cylX(0xf6c945, r * 0.97, r * 0.97, w, 10), cylX(0xe09f1f, r, r, w * 0.6, 10), cylX(0xfbe08a, r * 0.5, r * 0.5, w * 1.04, 8)],
};

/** The plain rubber-tyre-and-hub look, used for the toy wheels until their model loads and for unknown wheels. */
const plainWheel = (r: number, w: number): Prim[] => [cylX(BLACK, r, r, w, 12), cylX(YELLOW, r * 0.55, r * 0.55, w * 1.06, 8), cylX(STEEL, r * 0.15, r * 0.15, w * 1.12, 6)];

export function drawWheel(id: PartId, wheel: WheelStats): THREE.Mesh {
  return build((WHEEL[id] ?? plainWheel)(wheel.radius, wheel.width));
}

// ---------------------------------------------------------------- axles
// Drawn at real size: lying along X, `length` long, centred.

const AXLE: Record<PartId, (length: number, r: number) => Prim[]> = {
  'rolling-pin': (length, r) => [cylX(0xd9b382, r, r, length * 0.6, 8), cylX(WOOD, r * 0.5, r * 0.5, length, 6)],
  broom: (length, r) => [cylX(0xc2a15a, r, r, length, 6), box(RED, [0.05, 0.06, 0.26], [length / 2 - 0.03, 0, 0]), box(YELLOW, [0.05, 0.16, 0.28], [length / 2 - 0.03, -0.1, 0])],
  'hockey-stick': (length, r) => [box(0x2e4057, [length, r * 1.6, r * 1.2]), box(WHITE, [length * 0.12, r * 1.7, r * 1.3], [-length * 0.42, 0, 0]), box(BLACK, [0.03, 0.07, 0.26], [length / 2 - 0.015, -0.02, 0.12])],
  'baseball-bat': (length, r) => [cylX(0xb5651d, r * 0.55, r * 1.1, length, 8), cylX(0x8a4a12, r * 0.9, r * 0.9, 0.03, 8, [-length / 2, 0, 0])],
  'pool-noodle': (length, r) => [cylX(GREEN, r, r, length, 8), cylX(0x1f9d63, r * 0.4, r * 0.4, length * 1.005, 6)],
  crowbar: (length, r) => [cylX(0x9b2226, r, r, length, 6), box(0x9b2226, [0.03, 0.03, 0.1], [length / 2 - 0.015, 0, 0.04]), box(0x9b2226, [0.03, 0.03, 0.08], [-length / 2 + 0.015, 0, -0.03])],
};

export function drawAxle(id: PartId, axle: Pick<AxleStats, 'radius'>, length: number): THREE.Mesh {
  const prims = AXLE[id]?.(length, axle.radius) ?? [cylX(STEEL, axle.radius, axle.radius, length, 6)];
  return build(prims);
}

/**
 * A coil spring hanging down from its origin: one metre tall, to be stretched
 * with `scale.y`. The coils are flat rings, so squashing it looks right.
 */
export function drawSpring(): THREE.Mesh {
  const coils = 6;
  const prims: Prim[] = [];
  for (let i = 0; i < coils; i++) {
    prims.push({ geometry: new THREE.TorusGeometry(0.045, 0.012, 4, 8), position: [0, -(i + 0.5) / coils, 0], rotation: [HALF_PI + 0.18, 0, 0], color: IRON });
  }
  prims.push(cyl(BLACK, 0.02, 0.02, 1, 5, [0, -0.5, 0]));
  return build(prims);
}
