/**
 * Caution tape. Strung between posts it sags and flutters; a vehicle that
 * drives into it catches it, stretches it until it snaps off its posts, and
 * then carries it along, two tails streaming and flapping in the wind, until
 * it tears loose and blows away.
 *
 * Looks only: tape never pushes a vehicle and nothing here touches physics.
 * Each strand is a short chain of points (Verlet, a few constraint passes)
 * drawn as one twisting ribbon, so dozens of them cost next to nothing.
 *
 * Strands that were never touched belong to the obstacle that strung them and
 * go with it. Once caught they belong to this file and live on with the
 * vehicle, however far it carries them.
 */
import * as THREE from 'three';
import type { Vec3, Vehicle } from '../core/contracts';
import { createRng, type Rng } from '../core/rng';
import type { Prop, PropWorld } from './props';

export const TAPE_TUNING = {
  /** Ribbon width, metres. */
  width: 0.075,
  /** Points per metre of tape, and the most a strand may have. */
  density: 2.4,
  maxPoints: 22,
  /** How much a strand sags between its posts (share of its span). */
  slack: 0.02,
  /** Gravity on tape; air drag (per second) towards the air's speed. Light, flappy stuff. */
  gravity: 9.8,
  drag: 5.5,
  /** Sideways flutter, m/s² for every m/s of air going past. */
  flutter: 0.9,
  /** A caught strand breaks off a post once the tape to it is stretched this much. */
  snapStretch: 1.45,
  /** ... or after this long caught, whichever comes first (seconds). */
  snapAfter: 0.9,
  /** Speed (m/s) a post is tugged towards the vehicle when the tape lets go of it. */
  tug: 2.5,
  /** Seconds a caught strand stays on the vehicle. */
  stick: [4, 9] as const,
  /** At most this many strands on one vehicle; more snap straight off. */
  maxStuck: 6,
  /** A loose strand lies about this long, then shrinks away. */
  linger: 5,
  /** Extra room above the vehicle's box, for the rider hanging on. */
  riderRoom: 0.7,
  /** Steady wind across the road when the weather says nothing, m/s. */
  wind: 1.2,
  /** Points for catching a strand, and how many at once earn a shout. */
  points: 10,
  wrapped: 3,
  /** Strands further than this from the camera's focus are not simulated while strung. */
  simulateWithin: 90,
};

/** Where one end of a strand is tied: to a prop (in its own space), or to a point in the world. */
export type TapeEnd = { prop: Prop; at: Vec3 } | { point: Vec3 };

export interface Strand {
  readonly state: 'strung' | 'caught' | 'stuck' | 'loose' | 'gone';
}

export interface TapeWorld {
  string(a: TapeEnd, b: TapeEnd, options: { owner: object; seed: number }): Strand;
  /** Drop every strand of `owner` that was never caught. */
  removeUntouched(owner: object): void;
  /** Strands caught on, or stuck to, a vehicle right now. */
  stuckTo(vehicle: Vehicle): number;
  fixedUpdate(dt: number, vehicles: readonly Vehicle[]): void;
  update(dt: number, focusZ: number): void;
  readonly count: number;
  dispose(): void;
}

interface Pin {
  /** Index of the point, and the world position it is held at. */
  index: number;
  target: (out: THREE.Vector3) => boolean;
}

interface Entry extends Strand {
  state: Strand['state'];
  owner: object | null;
  n: number;
  rest: number;
  pos: Float32Array;
  prev: Float32Array;
  ends: [TapeEnd, TapeEnd];
  /** Which ends are still tied to their posts. */
  tied: [boolean, boolean];
  pins: Pin[];
  vehicle: Vehicle | null;
  /** The point on the vehicle it is caught by, in the vehicle's own space. */
  hook: THREE.Vector3;
  hookIndex: number;
  clock: number;
  life: number;
  rng: Rng;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  phase: number;
  awake: boolean;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/** The vehicle's box in its own space, measured once from its visuals (the chassis' part of it). */
const boxes = new WeakMap<Vehicle, THREE.Box3>();
function boxOf(vehicle: Vehicle): THREE.Box3 {
  let box = boxes.get(vehicle);
  if (box) return box;
  box = new THREE.Box3();
  const body = (vehicle as { object?: THREE.Object3D }).object?.children[0];
  if (body) {
    body.updateMatrixWorld(true);
    const inverse = _m.copy(body.matrixWorld).invert();
    const piece = new THREE.Box3();
    body.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.visible) return;
      const geometry = child.geometry as THREE.BufferGeometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      piece.copy(geometry.boundingBox!).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld));
      box!.union(piece);
    });
  }
  // Something sensible for a stand-in with no visuals.
  if (box.isEmpty() || box.getSize(_a).length() > 12) box.set(new THREE.Vector3(-0.6, -0.4, -1), new THREE.Vector3(0.6, 0.4, 1));
  boxes.set(vehicle, box);
  return box;
}

function endPoint(end: TapeEnd, out: THREE.Vector3): boolean {
  if ('point' in end) {
    out.set(end.point.x, end.point.y, end.point.z);
    return true;
  }
  if (end.prop.gone) return false;
  const t = end.prop.body.translation();
  const r = end.prop.body.rotation();
  out.set(end.at.x, end.at.y, end.at.z).applyQuaternion(_q.set(r.x, r.y, r.z, r.w));
  out.x += t.x;
  out.y += t.y;
  out.z += t.z;
  return true;
}

/** A repeating "CAUTION" strip, or plain yellow where there is no canvas (tests). */
function tapeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: 0xffd400, side: THREE.DoubleSide, roughness: 0.55, flatShading: false });
  if (typeof document === 'undefined') return material;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const pen = canvas.getContext('2d');
  if (!pen) return material;
  pen.fillStyle = '#ffd400';
  pen.fillRect(0, 0, 256, 32);
  pen.fillStyle = '#16161d';
  pen.fillRect(0, 0, 256, 3);
  pen.fillRect(0, 29, 256, 3);
  pen.font = 'bold 22px Arial, sans-serif';
  pen.textBaseline = 'middle';
  pen.fillText('CAUTION', 10, 17, 104);
  pen.fillText('OOPSIE', 144, 17, 92);
  // Slanting bars between the words.
  for (const x of [118, 246]) {
    pen.beginPath();
    pen.moveTo(x - 4, 32);
    pen.lineTo(x + 6, 0);
    pen.lineTo(x + 14, 0);
    pen.lineTo(x + 4, 32);
    pen.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  material.map = texture;
  material.color.set(0xffffff);
  material.addEventListener('dispose', () => texture.dispose());
  return material;
}

export function createTapeWorld(parent: THREE.Object3D, props: PropWorld, options: { wind?: () => number; ground: (x: number, z: number) => number }): TapeWorld {
  const T = TAPE_TUNING;
  const group = new THREE.Group();
  group.name = 'tape';
  parent.add(group);
  const entries = new Set<Entry>();
  let material: THREE.MeshStandardMaterial | null = null;
  let clock = 0;
  const vehicles: Vehicle[] = [];

  const at = (e: Entry, i: number, out: THREE.Vector3): THREE.Vector3 => out.set(e.pos[i * 3]!, e.pos[i * 3 + 1]!, e.pos[i * 3 + 2]!);
  const put = (arr: Float32Array, i: number, v: THREE.Vector3): void => {
    arr[i * 3] = v.x;
    arr[i * 3 + 1] = v.y;
    arr[i * 3 + 2] = v.z;
  };

  function remove(e: Entry): void {
    if (e.state === 'gone') return;
    e.state = 'gone';
    entries.delete(e);
    group.remove(e.mesh);
    e.geometry.dispose();
  }

  function hookTarget(e: Entry): Pin['target'] {
    return (out) => {
      const vehicle = e.vehicle;
      const body = (vehicle as { object?: THREE.Object3D } | null)?.object?.children[0];
      if (vehicle && body) {
        // The drawn pose, set this frame (its matrix may not be updated yet).
        out.copy(e.hook).applyQuaternion(body.quaternion).add(body.position);
        return true;
      }
      if (!vehicle) return false;
      const p = vehicle.position();
      const r = vehicle.chassis.rotation();
      out.copy(e.hook).applyQuaternion(_q.set(r.x, r.y, r.z, r.w));
      out.x += p.x;
      out.y += p.y;
      out.z += p.z;
      return true;
    };
  }

  function endPins(e: Entry): Pin[] {
    const pins: Pin[] = [];
    if (e.tied[0]) pins.push({ index: 0, target: (out) => endPoint(e.ends[0], out) });
    if (e.tied[1]) pins.push({ index: e.n - 1, target: (out) => endPoint(e.ends[1], out) });
    return pins;
  }

  /** Caught by a vehicle at point `index`. */
  function catchOn(e: Entry, vehicle: Vehicle, index: number, local: THREE.Vector3, box: THREE.Box3, backwards: boolean): void {
    e.vehicle = vehicle;
    e.hookIndex = index;
    // Hooked on the face it drove into, where the tape met it (or on the rider, above it).
    e.hook.set(THREE.MathUtils.clamp(local.x, box.min.x, box.max.x), THREE.MathUtils.clamp(local.y, box.min.y, box.max.y + T.riderRoom * 0.6), backwards ? box.min.z : box.max.z);
    e.clock = 0;
    e.awake = true;
    const already = [...entries].filter((other) => other !== e && other.vehicle === vehicle && (other.state === 'caught' || other.state === 'stuck')).length;
    const where = at(e, index, _c);
    if (already >= T.maxStuck) {
      // No room: it snaps straight off and falls away.
      e.tied = [false, false];
      e.state = 'loose';
      e.vehicle = null;
      e.life = T.linger;
      e.pins = [];
    } else {
      e.state = 'caught';
      e.pins = [...endPins(e), { index, target: hookTarget(e) }];
    }
    const wrapped = already + 1 === T.wrapped;
    props.score('tape', T.points, where, 'plastic', wrapped ? 'WRAPPED!' : undefined);
  }

  function snap(e: Entry, end: 0 | 1): void {
    if (!e.tied[end]) return;
    e.tied[end] = false;
    // The freed end whips back towards the vehicle a little.
    const i = end === 0 ? 0 : e.n - 1;
    const k = e.hookIndex;
    at(e, k, _a);
    at(e, i, _b);
    _t.subVectors(_a, _b).multiplyScalar(0.06);
    e.prev[i * 3] = e.pos[i * 3]! - _t.x;
    e.prev[i * 3 + 1] = e.pos[i * 3 + 1]! - _t.y;
    e.prev[i * 3 + 2] = e.pos[i * 3 + 2]! - _t.z;
    e.pins = e.pins.filter((pin) => pin.index !== i);
    // The post it was tied to gets a tug towards the vehicle as it lets go.
    const tied = e.ends[end];
    if ('prop' in tied && tied.prop.loose && !tied.prop.gone) {
      _t.subVectors(_a, _b).normalize().multiplyScalar(T.tug * tied.prop.spec.mass);
      tied.prop.body.applyImpulseAtPoint({ x: _t.x, y: _t.y + 0.5 * tied.prop.spec.mass, z: _t.z }, { x: _b.x, y: _b.y, z: _b.z }, true);
    }
    if (!e.tied[0] && !e.tied[1] && e.state === 'caught') {
      e.state = 'stuck';
      e.clock = 0;
    }
  }

  /** Move one strand on by `h` seconds. */
  function simulate(e: Entry, h: number, wind: number): void {
    const n = e.n;
    const { pos, prev } = e;
    const g = T.gravity;
    const loose = e.state === 'loose';
    const gust = wind * (0.7 + 0.5 * Math.sin(clock * 0.9 + e.phase) * Math.sin(clock * 2.3 + e.phase * 0.7));
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const x = pos[o]!;
      const y = pos[o + 1]!;
      const z = pos[o + 2]!;
      const vx = (x - prev[o]!) / h;
      const vy = (y - prev[o + 1]!) / h;
      const vz = (z - prev[o + 2]!) / h;
      // Air: still, plus the wind across the road.
      const rx = gust - vx;
      const ry = -vy;
      const rz = -vz;
      const airspeed = Math.sqrt(rx * rx + ry * ry + rz * rz);
      const f = T.flutter * airspeed * (0.4 + 0.6 * Math.sin(clock * 17 + i * 1.9 + e.phase));
      const ax = rx * T.drag + f * Math.sin(clock * 23 + i * 1.3 + e.phase);
      const ay = ry * T.drag - g + f * Math.cos(clock * 19 + i * 0.7 + e.phase) * 1.2;
      const az = rz * T.drag + f * Math.sin(clock * 13 + i * 2.1 + e.phase) * 0.5;
      prev[o] = x;
      prev[o + 1] = y;
      prev[o + 2] = z;
      pos[o] = x + vx * h * 0.998 + ax * h * h;
      pos[o + 1] = y + vy * h * 0.998 + ay * h * h;
      pos[o + 2] = z + vz * h * 0.998 + az * h * h;
    }
    // Pins first, then keep the pieces their length apart. Caught tape gives a little (it stretches).
    const stiffness = e.state === 'caught' ? 0.35 : 1;
    for (let pass = 0; pass < 5; pass++) {
      for (const pin of e.pins) {
        if (!pin.target(_a)) continue;
        put(pos, pin.index, _a);
      }
      for (let i = 0; i < n - 1; i++) {
        const o = i * 3;
        const p = o + 3;
        const dx = pos[p]! - pos[o]!;
        const dy = pos[p + 1]! - pos[o + 1]!;
        const dz = pos[p + 2]! - pos[o + 2]!;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const pull = (stiffness * (d - e.rest)) / d / 2;
        pos[o] = pos[o]! + dx * pull;
        pos[o + 1] = pos[o + 1]! + dy * pull;
        pos[o + 2] = pos[o + 2]! + dz * pull;
        pos[p] = pos[p]! - dx * pull;
        pos[p + 1] = pos[p + 1]! - dy * pull;
        pos[p + 2] = pos[p + 2]! - dz * pull;
      }
    }
    for (const pin of e.pins) if (pin.target(_a)) put(pos, pin.index, _a);
    // The road: tape lies on it and drags along it.
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const floor = options.ground(pos[o]!, pos[o + 2]!) + 0.02;
      if (pos[o + 1]! < floor) {
        pos[o + 1] = floor;
        prev[o + 1] = floor;
        if (loose) {
          prev[o] = pos[o]! - (pos[o]! - prev[o]!) * 0.6;
          prev[o + 2] = pos[o + 2]! - (pos[o + 2]! - prev[o + 2]!) * 0.6;
        }
      }
    }
  }

  /** Lay the ribbon along the points, twisting as it flaps. */
  function draw(e: Entry, shrink: number): void {
    const n = e.n;
    const positions = e.geometry.getAttribute('position') as THREE.BufferAttribute;
    const flap = e.state === 'strung' ? 0.25 : 1.1;
    const w = (T.width / 2) * shrink;
    for (let i = 0; i < n; i++) {
      at(e, Math.min(n - 1, i + 1), _a);
      at(e, Math.max(0, i - 1), _b);
      _t.subVectors(_a, _b);
      if (_t.lengthSq() < 1e-8) _t.set(1, 0, 0);
      _t.normalize();
      // Flat side up across the road, the way tape hangs, then twisted about its length.
      _c.copy(UP).addScaledVector(_t, -_t.dot(UP));
      if (_c.lengthSq() < 1e-4) _c.set(1, 0, 0).addScaledVector(_t, -_t.x);
      _c.normalize();
      const twist = flap * Math.sin(clock * 11 + i * 0.8 + e.phase) * (e.state === 'strung' ? 1 : Math.min(1, (i === e.hookIndex ? 0 : 1)));
      _c.applyAxisAngle(_t, twist);
      at(e, i, _a);
      positions.setXYZ(i * 2, _a.x + _c.x * w, _a.y + _c.y * w, _a.z + _c.z * w);
      positions.setXYZ(i * 2 + 1, _a.x - _c.x * w, _a.y - _c.y * w, _a.z - _c.z * w);
    }
    positions.needsUpdate = true;
    e.geometry.computeVertexNormals();
  }

  return {
    string(a, b, { owner, seed }) {
      const pa = new THREE.Vector3();
      const pb = new THREE.Vector3();
      endPoint(a, pa);
      endPoint(b, pb);
      const span = pa.distanceTo(pb);
      const n = Math.max(6, Math.min(T.maxPoints, Math.round(span * T.density) + 1));
      const pos = new Float32Array(n * 3);
      const rng = createRng(seed);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        _a.lerpVectors(pa, pb, t);
        _a.y -= Math.sin(Math.PI * t) * span * T.slack * 2;
        put(pos, i, _a);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
      const uv = new Float32Array(n * 4);
      const length = span * (1 + T.slack);
      for (let i = 0; i < n; i++) {
        const u = ((i / (n - 1)) * length) / 1.1;
        uv.set([u, 1, u, 0], i * 4);
      }
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const index: number[] = [];
      for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geometry.setIndex(index);
      material ??= tapeMaterial();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.userData.noShadow = true;
      mesh.userData.sharedAsset = true;
      group.add(mesh);
      const e: Entry = {
        state: 'strung',
        owner,
        n,
        rest: length / (n - 1),
        pos,
        prev: pos.slice(),
        ends: [a, b],
        tied: [true, true],
        pins: [],
        vehicle: null,
        hook: new THREE.Vector3(),
        hookIndex: 0,
        clock: 0,
        life: rng.range(...T.stick),
        rng,
        mesh,
        geometry,
        phase: rng.range(0, 100),
        awake: false,
      };
      e.pins = endPins(e);
      entries.add(e);
      draw(e, 1);
      return e;
    },
    removeUntouched(owner) {
      for (const e of [...entries]) if (e.owner === owner && e.state === 'strung') remove(e);
    },
    stuckTo(vehicle) {
      let count = 0;
      for (const e of entries) if (e.vehicle === vehicle && (e.state === 'caught' || e.state === 'stuck')) count++;
      return count;
    },
    fixedUpdate(_dt, list) {
      vehicles.length = 0;
      vehicles.push(...list);
      for (const e of entries) {
        if (e.state !== 'strung') continue;
        for (const vehicle of list) {
          const p = vehicle.position();
          // Cheap reject: nowhere near the tape.
          at(e, 0, _a);
          at(e, e.n - 1, _b);
          const zMin = Math.min(_a.z, _b.z) - 4;
          const zMax = Math.max(_a.z, _b.z) + 4;
          if (p.z < zMin || p.z > zMax) continue;
          const box = boxOf(vehicle);
          const r = vehicle.chassis.rotation();
          _q.set(r.x, r.y, r.z, r.w).invert();
          const v = vehicle.velocity();
          const back = _t.set(v.x, v.y, v.z).applyQuaternion(_q).z < 0;
          let best = -1;
          let bestD = Infinity;
          for (let i = 1; i < e.n - 1; i++) {
            at(e, i, _c).sub(_a.set(p.x, p.y, p.z)).applyQuaternion(_q);
            if (_c.x < box.min.x - 0.08 || _c.x > box.max.x + 0.08) continue;
            if (_c.y < box.min.y - 0.15 || _c.y > box.max.y + T.riderRoom) continue;
            if (_c.z < box.min.z - 0.05 || _c.z > box.max.z + 0.05) continue;
            const d = Math.abs(_c.x - (box.min.x + box.max.x) / 2);
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
          if (best < 0) continue;
          at(e, best, _c).sub(_a.set(p.x, p.y, p.z)).applyQuaternion(_q);
          catchOn(e, vehicle, best, _c.clone(), box, back);
          break;
        }
      }
    },
    update(dt, focusZ) {
      clock += dt;
      const wind = options.wind?.() ?? T.wind;
      const h = Math.min(dt, 1 / 30);
      const steps = h > 1 / 50 ? 2 : 1;
      for (const e of [...entries]) {
        const z = e.pos[2]!;
        if (e.state === 'strung') {
          if (Math.abs(z - focusZ) > T.simulateWithin) continue;
        } else if (z < focusZ - 110 && e.state === 'loose') {
          remove(e);
          continue;
        }
        e.clock += dt;
        if (e.state === 'caught') {
          // Stretched until it lets go of its posts, the more strained end first.
          for (const end of [0, 1] as const) {
            if (!e.tied[end]) continue;
            if (!endPoint(e.ends[end], _a)) {
              snap(e, end);
              continue;
            }
            at(e, e.hookIndex, _b);
            const rest = Math.abs((end === 0 ? 0 : e.n - 1) - e.hookIndex) * e.rest;
            if (_a.distanceTo(_b) > rest * T.snapStretch + 0.05 || e.clock > T.snapAfter) snap(e, end);
          }
        } else if (e.state === 'stuck') {
          if (e.clock > e.life || !e.vehicle) {
            e.state = 'loose';
            e.clock = 0;
            e.life = T.linger;
            e.pins = [];
            e.vehicle = null;
          }
        } else if (e.state === 'loose' && e.clock > e.life) {
          remove(e);
          continue;
        }
        for (let s = 0; s < steps; s++) simulate(e, h / steps, wind);
        const shrink = e.state === 'loose' ? Math.max(0.05, Math.min(1, (e.life - e.clock) / 1)) : 1;
        draw(e, shrink);
      }
    },
    get count() {
      return entries.size;
    },
    dispose() {
      for (const e of [...entries]) remove(e);
      parent.remove(group);
      material?.dispose();
      material = null;
    },
  };
}
