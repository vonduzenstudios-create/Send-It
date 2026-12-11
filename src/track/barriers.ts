/**
 * Barriers: the hay bales, tyre stacks, barrels and so on that line a road
 * theme. Looks only: what actually keeps a vehicle on the track is the pair
 * of invisible walls in index.ts, and those are the same for every theme.
 *
 * Each side of the road is split into stretches, and each stretch is one
 * kind of barrier from the theme's list. A stretch's items are drawn as one
 * instanced mesh, so a chunk of track costs a handful of draw calls however
 * many bales are in it. Everything is seeded by distance, never by chunk, so
 * the same track always has the same barriers.
 *
 * To replace a prop with a model, swap its geometry in `PROPS`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../core/rng';
import type { GadgetType, Layout } from './layout';
import type { Profile } from './profile';
import type { BarrierProp, TrackTheme } from './themes';

/** One stretch of a single kind of barrier is this long. */
const STRETCH = 22;
/** Clear ground between the kerb and the barriers. */
const KERB_GAP = 0.15;
/** Gadgets with towers, posts or wheels at the side of the track: the barriers leave a gap for them. */
const NEEDS_ROOM: ReadonlySet<GadgetType> = new Set<GadgetType>(['fan', 'slingshot', 'cannon', 'barrel', 'ramp', 'bump', 'conveyor', 'bumper']);

interface Prop {
  geometry: THREE.BufferGeometry;
  /** How much one adds to a pile. */
  height: number;
  /** Half its size across the road. */
  halfX: number;
}

/** Gives every corner of a shape one colour, ready for merging. */
function paint(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const c = new THREE.Color(color);
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  merged.computeVertexNormals();
  return merged;
}

const box = (x: number, y: number, z: number, color: number, at: [number, number, number]): THREE.BufferGeometry => paint(new THREE.BoxGeometry(x, y, z).translate(...at), color);
const tube = (top: number, bottom: number, height: number, sides: number, color: number, y: number): THREE.BufferGeometry =>
  paint(new THREE.CylinderGeometry(top, bottom, height, sides).translate(0, y, 0), color);

/**
 * The props, standing on y = 0, x across the road and z along it. Colours
 * marked white are the ones a theme's tints paint; the rest stay as drawn.
 */
const BUILDERS: Record<BarrierProp, () => Prop> = {
  hayBale: () => ({
    geometry: join([box(0.8, 0.68, 1.5, 0xffffff, [0, 0.34, 0]), box(0.83, 0.71, 0.06, 0x9c7a2e, [0, 0.34, -0.38]), box(0.83, 0.71, 0.06, 0x9c7a2e, [0, 0.34, 0.38])]),
    height: 0.68,
    halfX: 0.4,
  }),
  tyre: () => ({
    geometry: join([paint(new THREE.TorusGeometry(0.33, 0.15, 6, 10).rotateX(Math.PI / 2).translate(0, 0.15, 0), 0xffffff)]),
    height: 0.29,
    halfX: 0.48,
  }),
  trafficBarrel: () => ({
    geometry: join([
      tube(0.27, 0.34, 0.95, 10, 0xff7a1a, 0.5),
      tube(0.305, 0.32, 0.13, 10, 0xf7f7f2, 0.72),
      tube(0.33, 0.345, 0.13, 10, 0xf7f7f2, 0.42),
      tube(0.42, 0.42, 0.07, 8, 0x26272c, 0.035),
    ]),
    height: 0.98,
    halfX: 0.42,
  }),
  jersey: () => ({
    geometry: join([box(0.62, 0.3, 2.05, 0xffffff, [0, 0.15, 0]), box(0.3, 0.55, 2.05, 0xffffff, [0, 0.57, 0]), box(0.46, 0.14, 2.05, 0xdcdcdc, [0, 0.33, 0])]),
    height: 0.85,
    halfX: 0.31,
  }),
  cone: () => ({
    geometry: join([box(0.5, 0.05, 0.5, 0x26272c, [0, 0.025, 0]), tube(0.04, 0.2, 0.66, 8, 0xff6a1a, 0.38), tube(0.105, 0.14, 0.14, 8, 0xf7f7f2, 0.42)]),
    height: 0.7,
    halfX: 0.25,
  }),
  fence: () => ({
    geometry: join([box(0.16, 1.15, 0.16, 0xffffff, [0, 0.575, 0]), box(0.06, 0.13, 2.4, 0xffffff, [0.02, 0.5, 0]), box(0.06, 0.13, 2.4, 0xe6e6e6, [0.02, 0.92, 0])]),
    height: 1.15,
    halfX: 0.1,
  }),
  oilDrum: () => ({
    geometry: join([tube(0.3, 0.3, 0.9, 10, 0xffffff, 0.45), tube(0.325, 0.325, 0.05, 10, 0xbdbdbd, 0.3), tube(0.325, 0.325, 0.05, 10, 0xbdbdbd, 0.6), tube(0.31, 0.31, 0.03, 10, 0x8a8a8a, 0.9)]),
    height: 0.9,
    halfX: 0.33,
  }),
  boulder: () => ({
    geometry: join([paint(new THREE.IcosahedronGeometry(0.62, 0).scale(1, 0.72, 1.1).translate(0, 0.3, 0), 0xffffff), paint(new THREE.IcosahedronGeometry(0.3, 0).translate(0.1, 0.12, 0.72), 0xe2e2e2)]),
    height: 0.7,
    halfX: 0.6,
  }),
  snowBank: () => ({
    geometry: join([
      paint(new THREE.IcosahedronGeometry(0.9, 1).scale(0.62, 0.62, 1.05).translate(0, 0.12, 0), 0xffffff),
      paint(new THREE.IcosahedronGeometry(0.5, 0).scale(0.8, 0.7, 1).translate(0.12, 0.2, 0.78), 0xeaf1f7),
    ]),
    height: 0.6,
    halfX: 0.56,
  }),
  pole: () => ({
    geometry: join([0, 1, 2, 3, 4].map((i) => tube(0.055, 0.055, 0.4, 6, i % 2 ? 0xf7f7f2 : 0xd9342b, 0.2 + i * 0.4)).concat(paint(new THREE.IcosahedronGeometry(0.3, 0).scale(1, 0.5, 1).translate(0, 0.08, 0), 0xffffff))),
    height: 2,
    halfX: 0.3,
  }),
  crate: () => ({
    geometry: join([box(0.72, 0.72, 0.72, 0xffffff, [0, 0.36, 0]), box(0.76, 0.1, 0.76, 0xcfcfcf, [0, 0.07, 0]), box(0.76, 0.1, 0.76, 0xcfcfcf, [0, 0.65, 0]), box(0.76, 0.5, 0.1, 0xd9d9d9, [0, 0.36, 0])]),
    height: 0.72,
    halfX: 0.38,
  }),
};

export interface BarrierEnv {
  profile: Profile;
  layout: Layout;
  seed: number;
  halfWidth: number;
  theme: TrackTheme;
}

export interface Barriers {
  /** Every barrier between z0 and z1 (whole stretches). The caller adds it to the scene; `dispose` frees what all chunks share. */
  build(z0: number, z1: number): THREE.Group;
  dispose(): void;
}

export function createBarriers(env: BarrierEnv): Barriers {
  const { profile, theme } = env;
  const runs = theme.barriers;
  const total = runs.reduce((sum, run) => sum + run.weight, 0);
  const root = createRng(env.seed).fork('barriers');
  const props = new Map<BarrierProp, Prop>();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  /** The rail of the kit's track piece ends a little outside the drivable width. */
  const kerbEdge = env.halfWidth / 0.9;

  const prop = (id: BarrierProp): Prop => {
    let made = props.get(id);
    if (!made) {
      made = BUILDERS[id]();
      props.set(id, made);
    }
    return made;
  };

  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const tilt = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const normal = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();

  function stretch(index: number, side: -1 | 1, group: THREE.Group): void {
    const rng = root.fork(`${side}/${index}`);
    let roll = rng.next() * total;
    let run = runs[runs.length - 1]!;
    for (const candidate of runs) {
      roll -= candidate.weight;
      if (roll < 0) {
        run = candidate;
        break;
      }
    }
    const z0 = index * STRETCH;
    const z1 = z0 + STRETCH;
    const busy = env.layout.between(z0 - 40, z1).filter((p) => NEEDS_ROOM.has(p.kind as GadgetType));
    const { geometry, height, halfX } = prop(run.prop);
    const tints = run.tints ?? [0xffffff];
    const wobble = run.wobble ?? 0;
    const [least, most] = run.layers ?? [1, 1];
    const count = Math.floor(STRETCH / run.spacing);
    const mesh = new THREE.InstancedMesh(geometry, material, count * most);
    mesh.userData.sharedAsset = true; // the geometry belongs to every stretch
    let used = 0;
    for (let i = 0; i < count; i++) {
      // Always draw the same numbers per item, placed or not, so a gap never changes its neighbours.
      const z = z0 + (i + 0.5) * run.spacing + rng.range(-0.06, 0.06);
      const layers = rng.int(least, most);
      const lean = rng.range(-0.05, 0.05);
      const firstTint = rng.int(0, tints.length - 1);
      const size = rng.range(0.94, 1.06);
      const yaws: number[] = [];
      for (let layer = 0; layer < most; layer++) yaws.push(rng.range(-wobble, wobble));
      if (z < 2 || busy.some((p) => z > p.z - 1 && z < p.z + p.length + 1)) continue;
      tilt.setFromAxisAngle(X_AXIS, profile.slopeAt(z));
      normal.set(0, 1, 0).applyQuaternion(tilt);
      for (let layer = 0; layer < layers; layer++) {
        turn.setFromAxisAngle(Y_AXIS, yaws[layer]! + (side < 0 ? Math.PI : 0));
        position.set(side * (kerbEdge + KERB_GAP + halfX + lean), profile.heightAt(z) - 0.03, z).addScaledVector(normal, layer * height * size);
        matrix.compose(position, turn.premultiply(tilt), scale.setScalar(size));
        mesh.setMatrixAt(used, matrix);
        const which = run.tintOrder === 'cycle' ? i + layer : firstTint + layer * 3;
        mesh.setColorAt(used, tint.setHex(tints[which % tints.length]!));
        used++;
      }
    }
    if (used === 0) {
      mesh.dispose();
      return;
    }
    mesh.count = used;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
    group.add(mesh);
  }

  return {
    build(z0, z1) {
      const group = new THREE.Group();
      group.name = 'barriers';
      if (total <= 0) return group;
      for (let index = Math.floor(z0 / STRETCH); index * STRETCH < z1; index++) {
        if (index < 0) continue;
        stretch(index, -1, group);
        stretch(index, 1, group);
      }
      return group;
    },
    dispose() {
      for (const made of props.values()) made.geometry.dispose();
      props.clear();
      material.dispose();
    },
  };
}
