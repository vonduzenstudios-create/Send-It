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
 * To replace a prop with a model, swap its geometry in `BUILDERS`.
 */
import * as THREE from 'three';
import { createRng } from '../core/rng';
import type { Layout } from './layout';
import type { Profile } from './profile';
import { Sculpt } from './sculpt';
import type { BarrierProp, TrackTheme } from './themes';

/** One stretch of a single kind of barrier is this long. */
const STRETCH = 22;
/** Clear ground between the kerb and the barriers. */
const KERB_GAP = 0.15;
/** Gadgets with towers, posts or wheels at the side of the track: the barriers leave a gap for them. */
const NEEDS_ROOM: ReadonlySet<string> = new Set<string>(['fan', 'slingshot', 'cannon', 'barrel', 'ramp', 'bump', 'bumper', 'roadwork']);

interface Prop {
  geometry: THREE.BufferGeometry;
  /** How much one adds to a pile. */
  height: number;
  /** Half its size across the road. */
  halfX: number;
}

/** Draws one prop. White is what a theme's tints paint; everything else stays as drawn. */
function draw(height: number, halfX: number, sculptIt: (s: Sculpt) => void): () => Prop {
  return () => {
    const s = new Sculpt(31);
    sculptIt(s);
    return { geometry: s.done({ ground: 0.3, grain: 0.08 }), height, halfX };
  };
}
const QUARTER = Math.PI / 2;

/** The props, standing on y = 0, x across the road and z along it. */
const BUILDERS: Record<BarrierProp, () => Prop> = {
  hayBale: draw(0.68, 0.4, (s) => {
    s.box([0.8, 0.66, 1.5], [0, 0, 0], [0xd2c4a8, 0xffffff], { taper: 0.97 });
    for (const z of [-0.38, 0.38]) s.box([0.83, 0.69, 0.05], [0, 0, z], 0xa8553c, { taper: 0.97 });
    // Straw that did not want to be baled.
    for (let i = 0; i < 4; i++) s.tube(0, 0.035, 0.24, 3, [((i * 7) % 5) * 0.16 - 0.32, 0.62, ((i * 11) % 9) * 0.16 - 0.64], 0xffffff, { rot: [((i % 3) - 1) * 0.7, 0, ((i % 4) - 1.5) * 0.5] });
    for (let i = 0; i < 2; i++) s.tube(0, 0.04, 0.3, 3, [0.36, 0.06, i * 0.4 - 0.6], 0xe0c98a, { rot: [i - 1.5, 0, -1.3] });
  }),
  tyre: draw(0.29, 0.48, (s) => {
    s.torus(0.33, 0.15, [0, 0.15, 0], [0xbfbfbf, 0xffffff], { rot: [QUARTER, 0, 0], sides: 6, around: 10 });
  }),
  trafficBarrel: draw(0.98, 0.42, (s) => {
    s.tube(0.42, 0.44, 0.09, 10, [0, 0, 0], 0x26272c).tube(0.28, 0.34, 0.88, 10, [0, 0.07, 0], [0xf06a12, 0xff8b2e]);
    for (const [y, r] of [[0.28, 0.335], [0.62, 0.313]] as const) s.tube(r - 0.012, r, 0.16, 10, [0, y, 0], 0xf7f7f2);
    s.box([0.3, 0.07, 0.07], [0, 0.95, 0], 0xd95a10);
  }),
  jersey: draw(0.85, 0.31, (s) => {
    s.box([0.62, 0.16, 2.05], [0, 0, 0], [0xd0d0d0, 0xf0f0f0]).box([0.6, 0.2, 2.05], [0, 0.15, 0], 0xf4f4f4, { taper: 0.62 }).box([0.36, 0.5, 2.03], [0, 0.35, 0], 0xffffff, { taper: 0.8 });
    for (const z of [-0.55, 0.55]) s.box([0.66, 0.1, 0.3], [0, 0, z], 0x55585f);
    for (const x of [-0.17, 0.17]) s.box([0.02, 0.14, 0.24], [x, 0.56, 0], 0xffb52e);
  }),
  cone: draw(0.7, 0.25, (s) => {
    s.box([0.5, 0.05, 0.5], [0, 0, 0], 0x26272c).tube(0.04, 0.2, 0.66, 10, [0, 0.05, 0], [0xf2560e, 0xff8038]).tube(0.105, 0.145, 0.15, 10, [0, 0.3, 0], 0xf7f7f2);
  }),
  fence: draw(1.15, 0.1, (s) => {
    s.box([0.17, 1.12, 0.17], [0, 0, 0], [0xcfcfcf, 0xffffff], { rot: [0.03, 0, 0.02] }).tube(0, 0.13, 0.1, 4, [0.0, 1.1, 0.03], 0xffffff, { rot: [0, Math.PI / 4, 0] });
    for (const [y, lean] of [[0.42, 0.015], [0.84, -0.02]] as const) s.box([0.07, 0.15, 2.44], [0.05, y, 0], [0xe2e2e2, 0xffffff], { rot: [lean, 0, 0] });
  }),
  oilDrum: draw(0.9, 0.33, (s) => {
    s.tube(0.3, 0.3, 0.88, 10, [0, 0, 0], [0xc9a08a, 0xffffff]);
    for (const y of [0.27, 0.57, 0.85]) s.tube(0.325, 0.325, 0.045, 10, [0, y, 0], 0xd9d9d9);
    s.tube(0.05, 0.05, 0.05, 6, [0.13, 0.89, 0], 0x5a5a5a);
  }),
  boulder: draw(0.7, 0.6, (s) => {
    s.blob([0.6, 0.45, 0.68], [0, 0.28, 0], [0xc4a89a, 0xffffff], { lump: 0.24 }).blob([0.3, 0.26, 0.3], [0.1, 0.12, 0.72], [0xb89a8c, 0xf0e2da], { lump: 0.3, detail: 0 });
  }),
  snowBank: draw(0.6, 0.56, (s) => {
    s.blob([0.56, 0.56, 0.94], [0, 0.1, 0], [0xc4d8ea, 0xffffff], { lump: 0.1 }).blob([0.4, 0.36, 0.5], [0.12, 0.16, 0.78], [0xc4d8ea, 0xffffff], { lump: 0.14 });
  }),
  pole: draw(2, 0.3, (s) => {
    for (let i = 0; i < 5; i++) s.tube(0.055, 0.055, 0.4, 7, [0, i * 0.4, 0], i % 2 ? 0xf7f7f2 : 0xe03a30);
    s.box([0.05, 0.22, 0.3], [0, 1.72, 0.17], 0xffb52e).blob([0.3, 0.15, 0.3], [0, 0.06, 0], 0xffffff);
  }),
  crate: draw(0.72, 0.38, (s) => {
    s.box([0.68, 0.7, 0.68], [0, 0.01, 0], [0xc4b299, 0xeadcc8]);
    for (const y of [0, 0.6]) for (const k of [-1, 1]) s.box([0.76, 0.12, 0.07], [0, y, k * 0.345], 0xffffff).box([0.07, 0.12, 0.76], [k * 0.345, y, 0], 0xffffff);
    for (const x of [-1, 1]) for (const z of [-1, 1]) s.box([0.1, 0.72, 0.1], [x * 0.33, 0, z * 0.33], 0xffffff);
    s.box([0.05, 0.8, 0.09], [-0.36, 0.02, -0.26], 0xf4ead8, { rot: [0.7, 0, 0] });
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
    const busy = env.layout.between(z0 - 40, z1).filter((p) => NEEDS_ROOM.has(p.kind));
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
