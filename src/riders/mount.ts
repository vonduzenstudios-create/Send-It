/**
 * Works out where a rider hangs on to a vehicle by looking at the frame as it
 * is drawn: sat down inside a hollow one (a bathtub) gripping the rim, or
 * flat on its belly on a deck, gripping whatever edge is in reach. It
 * measures what is drawn, so a new frame needs nothing here.
 */
import * as THREE from 'three';

export interface RiderSize {
  /** Metres, soles to crown. */
  height: number;
  torso: number;
  arm: number;
  leg: number;
  /** Half the shoulder width. */
  shoulder: number;
  /** Half the body's depth, belly to back: a big belly lies higher on a deck. */
  depth?: number;
}

/** Everything is in the vehicle's own space: origin at the frame's centre, +Y up, +Z forward. */
export interface Mount {
  kind: 'tub' | 'deck';
  /** Where the hip joint rests. */
  hips: THREE.Vector3;
  /** Forward lean of the body at rest, radians (0 upright, about 1.4 flat on the belly). */
  pitch: number;
  /** What the hands hold: [-X side, +X side]. */
  grips: [THREE.Vector3, THREE.Vector3];
  /** Where the ankles rest, or null for legs laid out straight behind. */
  feet: [THREE.Vector3, THREE.Vector3] | null;
  /** Which way the elbows point, for the +X arm (mirrored for the other). */
  elbow: THREE.Vector3;
  /** Hunch of the back (negative arches it) and how far the head is thrown back, radians. */
  curl: number;
  headUp: number;
}

const _box = new THREE.Box3();
const _corner = new THREE.Vector3();
const _toLocal = new THREE.Matrix4();
const _m = new THREE.Matrix4();

/** The box around `node`'s meshes, in the space of `space`. */
function localBox(node: THREE.Object3D, space: THREE.Object3D, out: THREE.Box3): THREE.Box3 {
  out.makeEmpty();
  _toLocal.copy(space.matrixWorld).invert();
  node.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    if (!box || box.isEmpty()) return;
    _m.multiplyMatrices(_toLocal, mesh.matrixWorld);
    for (let i = 0; i < 8; i++) {
      _corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(_m);
      out.expandByPoint(_corner);
    }
  });
  return out;
}

const raycaster = new THREE.Raycaster();
const _origin = new THREE.Vector3();
const _down = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Height of the highest surface of `node` under a small patch around (x, z), or null if there is nothing there. */
function surfaceAt(node: THREE.Object3D, space: THREE.Object3D, x: number, z: number, from: number, patch: number): number | null {
  space.matrixWorld.decompose(_p, _q, _s);
  _down.set(0, -1, 0).applyQuaternion(_q);
  let best: number | null = null;
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    _origin.set(x + dx * patch, from + 1, z + dz * patch);
    space.localToWorld(_origin);
    raycaster.set(_origin, _down);
    const hit = raycaster.intersectObject(node, true)[0];
    if (!hit) continue;
    const y = from + 1 - hit.distance / Math.max(_s.y, 1e-6);
    if (best === null || y > best) best = y;
  }
  return best;
}

/** How many meshes a vehicle is drawn with: it changes when a model finishes loading, which is when to measure again. */
export function meshCount(vehicle: THREE.Object3D): number {
  let count = 0;
  vehicle.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) count++;
  });
  return count;
}

export function findMount(vehicle: THREE.Object3D, rider: RiderSize): Mount {
  vehicle.updateWorldMatrix(true, true);
  const frame = vehicle.getObjectByName('frame') ?? vehicle;
  const space = frame.parent ?? vehicle;
  const { height, torso, arm, leg, shoulder } = rider;
  const pelvis = Math.max(0.065 * height, 0.6 * (rider.depth ?? 0));
  const ankle = 0.05 * height;
  /** No further out than the arms can comfortably go. */
  const armsWide = shoulder + 0.55 * arm;

  const box = localBox(frame, space, _box);
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.4, -0.2, -0.6), new THREE.Vector3(0.4, 0.2, 0.6));
  const top = box.max.y;
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  const halfX = (box.max.x - box.min.x) / 2;

  // Is the frame hollow where the rider would sit, with a side to hold in reach of each hand? Then sit down in it.
  const tubZ = cz - 0.18 * leg;
  const floor = surfaceAt(frame, space, cx, tubZ, top, 0.08);
  const rimX = Math.min(Math.max(0.05, halfX - 0.03), shoulder + 0.8 * arm);
  const rimL = surfaceAt(frame, space, cx - rimX, tubZ + 0.2, top, 0.02);
  const rimR = surfaceAt(frame, space, cx + rimX, tubZ + 0.2, top, 0.02);
  if (floor !== null && rimL !== null && rimR !== null && Math.min(rimL, rimR) - floor > 0.1) {
    return {
      kind: 'tub',
      hips: new THREE.Vector3(cx, floor + pelvis, tubZ),
      pitch: 0.1,
      grips: [new THREE.Vector3(cx - rimX, rimL, tubZ + 0.2), new THREE.Vector3(cx + rimX, rimR, tubZ + 0.2)],
      feet: [new THREE.Vector3(cx - 0.11, floor + ankle + 0.03, tubZ + 0.8 * leg), new THREE.Vector3(cx + 0.11, floor + ankle + 0.03, tubZ + 0.8 * leg)],
      elbow: new THREE.Vector3(1, 0.1, -0.7),
      curl: 0.25,
      headUp: 0.1,
    };
  }

  // A deck: flat on the belly on whatever is under the hips, hands on the front edge, or on the sides when they are close enough.
  const handZ = Math.min(box.max.z - 0.03, cz + 0.45 * height);
  const hipZ = handZ - torso - 0.7 * arm;
  const narrow = halfX <= armsWide;
  const gx = narrow ? halfX + 0.01 : shoulder * 1.1;
  const under = surfaceAt(frame, space, cx, hipZ, top, 0.08) ?? surfaceAt(frame, space, cx, hipZ + torso, top, 0.08) ?? top;
  const hold = narrow ? top - 0.03 : (surfaceAt(frame, space, cx, handZ - 0.03, top, 0.05) ?? top) + 0.02;
  return {
    kind: 'deck',
    hips: new THREE.Vector3(cx, under + Math.max(0.085 * height, 0.85 * (rider.depth ?? 0)), hipZ),
    pitch: 1.43,
    grips: [new THREE.Vector3(cx - gx, Math.max(hold, under - 0.1), handZ), new THREE.Vector3(cx + gx, Math.max(hold, under - 0.1), handZ)],
    feet: null,
    elbow: new THREE.Vector3(1, 0.5, -0.3),
    curl: -0.28,
    headUp: 1.25,
  };
}
