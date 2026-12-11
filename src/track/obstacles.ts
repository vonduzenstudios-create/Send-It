/**
 * Things to smash through: bowling pins, traffic cones, trash cans, a pool of
 * jello, a wall of cardboard boxes, garden gnomes, giant dominoes, beach
 * balls and a sheet of glass.
 *
 * None of them pushes the vehicle. Each is a patch of loose props (see
 * props.ts) standing on the track, and what slows a vehicle is only the
 * momentum it hands to whatever it hits. Points are awarded by props.ts as
 * things go over; this file only says what stands where.
 *
 * Every prop's look goes through `ctx.assets.visual`, so a model can replace
 * the code-drawn shape: put its name in `PROP_MODELS`.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Rng } from '../core/rng';
import type { Base, Builder, GadgetEnv } from './gadgets';
import type { ObstacleType } from './layout';
import type { Prop, PropSpec } from './props';

/** A model from `public/models` for each prop (for example `'props/bowling-pin'`), or null to draw it in code. */
export const PROP_MODELS: Record<string, string | null> = {
  pin: null,
  cone: null,
  can: null,
  lid: null,
  jello: null,
  box: null,
  gnome: null,
  domino: null,
  ball: null,
};

export const OBSTACLE_TUNING = {
  /** Points for each thing knocked over, pushed away or broken. */
  points: { pin: 10, cone: 5, can: 15, jello: 2, box: 5, gnome: 25, domino: 5, ball: 2, glass: 50 },
  /** All ten pins of one rack. */
  strike: 100,
  /** Kilograms. Light on purpose: a full rack of pins is 20 kg against vehicles of 30 to 300 kg. */
  mass: { pin: 2, cone: 1, can: 6, lid: 0.5, jello: 0.6, box: 0.5, gnome: 3, domino: 3, ball: 0.25, bit: 0.1 },
  /** Ploughing through the jello takes this share of a vehicle's speed off per second, but never below `keep` m/s. */
  jello: { drag: 0.5, keep: 5, radius: 2.3 },
  /** The pane takes this share of a vehicle's speed. */
  glass: { slow: 0.03 },
  /** A gnome breaks if its speed changes by this much in one step (m/s); a gentler knock just tips it over. */
  gnomeBreaks: 4.5,
};

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const scratch = new THREE.Vector3();

// ---------------------------------------------------------------- drawing

/** Several shapes as one geometry, each in its own flat colour, so a prop is a single draw. */
export function painted(parts: Array<[THREE.BufferGeometry, number]>): THREE.BufferGeometry {
  const tint = new THREE.Color();
  const pieces = parts.map(([geometry, color]) => {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry;
    if (piece !== geometry) geometry.dispose();
    tint.set(color);
    const count = piece.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([tint.r, tint.g, tint.b], i * 3);
    piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return piece;
  });
  const merged = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  return merged;
}

export const lathe = (points: Array<[number, number]>, segments = 8): THREE.BufferGeometry =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
export const at = (geometry: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry => geometry.translate(x, y, z);

/** The one material every painted prop shares. */
export const paint = (env: GadgetEnv): THREE.Material =>
  env.props.material('paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 }));

/** A prop's look: a model if `PROP_MODELS` names one, otherwise the painted geometry. */
export function look(env: GadgetEnv, name: string, size: [number, number, number], make: () => THREE.BufferGeometry, material?: THREE.Material): THREE.Object3D {
  const P = env.props;
  return env.ctx.assets.visual(PROP_MODELS[name] ?? null, () => P.mesh(P.geometry(name, make), material ?? paint(env)), { size, anchor: 'bottom' });
}

// ---------------------------------------------------------------- the props

const M = OBSTACLE_TUNING.mass;
const PTS = OBSTACLE_TUNING.points;

const pinSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'pin',
  material: 'wood',
  points: PTS.pin,
  scoring: 'topple',
  mass: M.pin,
  comY: 0.36,
  bulk: [0.14, 0.45, 0.14],
  friction: 0.5,
  restitution: 0.3,
  colliders: () => [RAPIER.ColliderDesc.cylinder(0.25, 0.15).setTranslation(0, 0.25, 0), RAPIER.ColliderDesc.capsule(0.2, 0.075).setTranslation(0, 0.72, 0)],
  visual: () =>
    look(env, 'pin', [0.33, 1, 0.33], () =>
      painted([
        [lathe([[0, 0], [0.1, 0], [0.15, 0.12], [0.165, 0.3], [0.13, 0.5], [0.065, 0.68], [0.085, 0.82], [0.07, 0.95], [0, 1]]), 0xf7f3e8],
        [lathe([[0.108, 0.57], [0.086, 0.63]]), 0xd62828],
        [lathe([[0.076, 0.66], [0.074, 0.71]]), 0xd62828],
      ]),
    ),
});

export const coneSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'cone',
  material: 'plastic',
  points: PTS.cone,
  scoring: 'topple',
  mass: M.cone,
  comY: 0.18,
  bulk: [0.2, 0.3, 0.2],
  friction: 0.6,
  restitution: 0.35,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.23, 0.02, 0.23).setTranslation(0, 0.02, 0), RAPIER.ColliderDesc.cone(0.33, 0.17).setTranslation(0, 0.37, 0)],
  visual: () =>
    look(env, 'cone', [0.46, 0.7, 0.46], () =>
      painted([
        [at(new THREE.BoxGeometry(0.46, 0.04, 0.46), 0, 0.02, 0), 0x2f3542],
        [lathe([[0.17, 0.04], [0.03, 0.7], [0, 0.7]], 8), 0xff6b1a],
        [lathe([[0.125, 0.27], [0.092, 0.42]], 8), 0xf7f3e8],
      ]),
    ),
});

const canSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'can',
  material: 'metal',
  points: PTS.can,
  scoring: 'topple',
  mass: M.can,
  comY: 0.4,
  bulk: [0.3, 0.45, 0.3],
  friction: 0.5,
  restitution: 0.25,
  colliders: () => [RAPIER.ColliderDesc.cylinder(0.44, 0.31).setTranslation(0, 0.44, 0)],
  visual: () =>
    look(env, 'can', [0.64, 0.88, 0.64], () =>
      painted([
        [lathe([[0, 0], [0.27, 0], [0.31, 0.88], [0.28, 0.88], [0.25, 0.06], [0, 0.06]], 10), 0x8d99ae],
        [lathe([[0.292, 0.25], [0.297, 0.31]], 10), 0x5c677d],
        [lathe([[0.302, 0.6], [0.307, 0.66]], 10), 0x5c677d],
      ]),
    ),
});

const lidSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'can',
  material: 'metal',
  points: 0,
  scoring: 'none',
  mass: M.lid,
  comY: 0.03,
  bulk: [0.34, 0.03, 0.34],
  friction: 0.5,
  restitution: 0.4,
  colliders: () => [RAPIER.ColliderDesc.cylinder(0.03, 0.34).setTranslation(0, 0.03, 0)],
  visual: () =>
    look(env, 'lid', [0.68, 0.14, 0.68], () =>
      painted([
        [lathe([[0, 0], [0.34, 0], [0.34, 0.05], [0, 0.09]], 10), 0x778296],
        [at(new THREE.BoxGeometry(0.2, 0.05, 0.05), 0, 0.115, 0), 0x2f3542],
      ]),
    ),
});

const JELLO_COLORS = [0xff3b5c, 0x3ddc84, 0xffb703, 0xb06cff];
const jelloSpec = (env: GadgetEnv, color: number): PropSpec => ({
  kind: 'jello',
  material: 'soft',
  points: PTS.jello,
  scoring: 'move',
  distance: 1.6,
  mass: M.jello,
  comY: 0.26,
  bulk: [0.26, 0.26, 0.26],
  friction: 0.3,
  restitution: 0.6,
  wobble: true,
  colliders: () => [RAPIER.ColliderDesc.roundCuboid(0.2, 0.2, 0.2, 0.06).setTranslation(0, 0.26, 0)],
  visual: () =>
    look(
      env,
      'jello',
      [0.52, 0.52, 0.52],
      () => at(new THREE.BoxGeometry(0.52, 0.52, 0.52), 0, 0.26, 0),
      env.props.material(`jello-${color}`, () => new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.8, flatShading: true, roughness: 0.2, emissive: color, emissiveIntensity: 0.15 })),
    ),
});

const boxSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'box',
  material: 'cardboard',
  points: PTS.box,
  scoring: 'move',
  distance: 0.8,
  mass: M.box,
  comY: 0.3,
  bulk: [0.3, 0.3, 0.3],
  friction: 0.7,
  restitution: 0.1,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.29, 0.29, 0.29).setTranslation(0, 0.3, 0)],
  visual: () =>
    look(env, 'box', [0.59, 0.59, 0.59], () =>
      painted([
        [at(new THREE.BoxGeometry(0.58, 0.58, 0.58), 0, 0.3, 0), 0xc9a26b],
        [at(new THREE.BoxGeometry(0.1, 0.59, 0.59), 0, 0.3, 0), 0xa9824f],
      ]),
    ),
});

const gnomeSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'gnome',
  material: 'ceramic',
  points: PTS.gnome,
  scoring: 'topple',
  mass: M.gnome,
  comY: 0.28,
  bulk: [0.17, 0.4, 0.17],
  friction: 0.6,
  restitution: 0.15,
  shatterAt: OBSTACLE_TUNING.gnomeBreaks,
  colliders: () => [RAPIER.ColliderDesc.cylinder(0.3, 0.17).setTranslation(0, 0.3, 0), RAPIER.ColliderDesc.cone(0.16, 0.13).setTranslation(0, 0.76, 0)],
  // He faces back up the track, towards whatever is coming.
  visual: () =>
    look(env, 'gnome', [0.36, 0.95, 0.36], () =>
      painted([
        [lathe([[0, 0], [0.17, 0], [0.15, 0.4], [0, 0.42]], 7), 0x2a6fdb],
        [lathe([[0.172, 0.14], [0.168, 0.2]], 7), 0x3d2b1f],
        [at(new THREE.IcosahedronGeometry(0.15, 0), 0, 0.52, 0), 0xf2c09a],
        [at(new THREE.ConeGeometry(0.13, 0.32, 5).rotateX(Math.PI), 0, 0.36, -0.13), 0xf7f3e8],
        [at(new THREE.IcosahedronGeometry(0.04, 0), 0, 0.54, -0.16), 0xe8957a],
        [at(new THREE.ConeGeometry(0.15, 0.36, 7), 0, 0.82, 0), 0xd62828],
      ]),
    ),
});

const dominoSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'domino',
  material: 'plastic',
  points: PTS.domino,
  scoring: 'topple',
  mass: M.domino,
  comY: 0.6,
  bulk: [0.3, 0.6, 0.07],
  friction: 0.6,
  restitution: 0.05,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.3, 0.6, 0.07).setTranslation(0, 0.6, 0)],
  visual: () =>
    look(env, 'domino', [0.6, 1.2, 0.16], () => {
      const dot = (x: number, y: number): [THREE.BufferGeometry, number] => [at(new THREE.BoxGeometry(0.1, 0.1, 0.16), x, y, 0), 0xf7f3e8];
      return painted([
        [at(new THREE.BoxGeometry(0.6, 1.2, 0.14), 0, 0.6, 0), 0x22252e],
        [at(new THREE.BoxGeometry(0.5, 0.035, 0.16), 0, 0.6, 0), 0xf7f3e8],
        dot(-0.16, 1.02),
        dot(0, 0.88),
        dot(0.16, 0.74),
        dot(-0.16, 0.44),
        dot(0.16, 0.44),
        dot(-0.16, 0.18),
        dot(0.16, 0.18),
      ]);
    }),
});

const BALL_COLORS = [0xff3b5c, 0xf7f3e8, 0x2a9df4, 0xf7f3e8, 0xffd23f, 0xf7f3e8];
const ballSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'ball',
  material: 'rubber',
  points: PTS.ball,
  scoring: 'move',
  distance: 1.5,
  mass: M.ball,
  comY: 0.42,
  bulk: [0.34, 0.34, 0.34],
  friction: 0.6,
  restitution: 0.75,
  // Mostly air: it soon loses its speed.
  linearDamping: 0.5,
  angularDamping: 0.4,
  colliders: () => [RAPIER.ColliderDesc.ball(0.42).setTranslation(0, 0.42, 0)],
  visual: () =>
    look(env, 'ball', [0.84, 0.84, 0.84], () =>
      // Six segments, like the slices of an orange, each its own colour.
      painted(BALL_COLORS.map((color, i): [THREE.BufferGeometry, number] => [at(new THREE.SphereGeometry(0.42, 2, 5, (i * Math.PI) / 3, Math.PI / 3), 0, 0.42, 0), color])),
    ),
});

/** A small loose bit: rubbish out of a can, a piece of gnome, a shard of glass. It scores nothing and shrinks away. */
export const bitSpec = (env: GadgetEnv, kind: PropSpec['kind'], material: string, color: number, half: [number, number, number], look3d?: THREE.Material): PropSpec => ({
  kind,
  material,
  points: 0,
  scoring: 'none',
  mass: M.bit,
  comY: 0,
  bulk: half,
  friction: 0.6,
  restitution: 0.3,
  life: 5,
  colliders: () => [RAPIER.ColliderDesc.cuboid(...half)],
  visual: () => {
    const P = env.props;
    const key = `bit-${half.join('x')}`;
    return P.mesh(P.geometry(key, () => new THREE.BoxGeometry(half[0] * 2, half[1] * 2, half[2] * 2)), look3d ?? env.mat(color));
  },
});

// ---------------------------------------------------------------- placing

export interface Stage {
  owner: object;
  /** Where a prop stands at (x, world z), `lift` metres off the surface, turned `yaw` about its own upright. */
  stand(x: number, z: number, yaw?: number, lift?: number): { position: THREE.Vector3; rotation: THREE.Quaternion };
  put(spec: PropSpec, x: number, z: number, yaw?: number, lift?: number, onScore?: (prop: Prop) => void, onShatter?: (prop: Prop, velocity: { x: number; y: number; z: number }) => void): Prop;
  /** Somewhere across the track that leaves `half` metres clear of the walls. */
  across(rng: Rng, half: number): number;
}

export function stage(b: Base): Stage {
  const { profile, props, halfWidth } = b.env;
  const owner = {};
  b.offs.push(() => props.removeUntouched(owner));
  const tilt = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const stand: Stage['stand'] = (x, z, yaw = 0, lift = 0) => {
    tilt.setFromAxisAngle(X_AXIS, Math.atan(profile.gradeAt(z)));
    const rotation = tilt.clone().multiply(turn.setFromAxisAngle(Y_AXIS, yaw));
    const position = new THREE.Vector3(0, lift, 0).applyQuaternion(tilt).add(scratch.set(x, profile.heightAt(z), z));
    return { position, rotation };
  };
  return {
    owner,
    stand,
    put(spec, x, z, yaw, lift, onScore, onShatter) {
      const { position, rotation } = stand(x, z, yaw, lift);
      return props.add(spec, position, rotation, { owner, onScore, onShatter });
    },
    across: (rng, half) => rng.range(-(halfWidth - 0.6 - half), halfWidth - 0.6 - half),
  };
}

/** Throw a handful of loose bits out from `from`, moving with `velocity`. */
export function scatter(b: Base, spec: PropSpec, count: number, from: THREE.Vector3 | { x: number; y: number; z: number }, velocity: { x: number; y: number; z: number }, spread: number, reach = 0.25): void {
  for (let i = 0; i < count; i++) {
    const r = b.rng;
    b.env.props.add(
      spec,
      { x: from.x + r.range(-reach, reach), y: from.y + r.range(0, reach * 2), z: from.z + r.range(-reach, reach) },
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r.range(0, 6), r.range(0, 6), 0)),
      {
        velocity: { x: velocity.x + r.range(-spread, spread), y: velocity.y + r.range(0, spread), z: velocity.z + r.range(-spread, spread) },
        spin: { x: r.range(-8, 8), y: r.range(-8, 8), z: r.range(-8, 8) },
      },
    );
  }
}

// ---------------------------------------------------------------- the obstacles

/** A rack of ten pins (sometimes two), point towards the vehicle. All ten down is a strike. */
const pins: Builder = (b) => {
  const s = stage(b);
  const spec = pinSpec(b.env);
  const gap = 0.62;
  const racks = b.rng.chance(0.3) ? 2 : 1;
  const first = racks === 2 ? b.rng.range(-3.2, -1.4) : s.across(b.rng, 1);
  for (let rack = 0; rack < racks; rack++) {
    const x = first + rack * b.rng.range(2.6, 4);
    const z = b.placement.z + 1 + rack * b.rng.range(0, 1.5);
    let down = 0;
    const fallen = (prop: Prop): void => {
      if (++down === 10) b.env.props.score('pin', OBSTACLE_TUNING.strike, prop.body.translation(), 'wood', 'STRIKE!');
    };
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i <= row; i++) s.put(spec, x + (i - row / 2) * gap, z + row * gap * 0.87, b.rng.range(0, 6), 0, fallen);
    }
  }
};

/** Traffic cones in one of a few roadworks patterns. */
const cones: Builder = (b) => {
  const s = stage(b);
  const spec = coneSpec(b.env);
  const z0 = b.placement.z + 0.5;
  const pattern = b.rng.pick(['row', 'chevron', 'slalom', 'lane'] as const);
  const spots: Array<[number, number]> = [];
  if (pattern === 'row') {
    const count = b.rng.int(5, 8);
    const x = s.across(b.rng, (count * 1.05) / 2);
    for (let i = 0; i < count; i++) spots.push([x + (i - (count - 1) / 2) * 1.05, z0 + 2 + b.rng.range(-0.1, 0.1)]);
  } else if (pattern === 'chevron') {
    const x = s.across(b.rng, 3);
    for (let i = -3; i <= 3; i++) spots.push([x + i * 0.9, z0 + 0.5 + Math.abs(i) * 1.1]);
  } else if (pattern === 'slalom') {
    const x = s.across(b.rng, 1);
    for (let i = 0; i < 7; i++) spots.push([x + (i % 2 ? 0.7 : -0.7), z0 + i * 1.3]);
  } else {
    const x = s.across(b.rng, 1.6);
    for (let i = 0; i < 5; i++) for (const side of [-1, 1]) spots.push([x + side * (1.5 - i * 0.28), z0 + i * 1.9]);
  }
  for (const [x, z] of spots) s.put(spec, x, z, b.rng.range(0, 6));
};

/** Metal trash cans with their lids on. A can that goes over spills its rubbish. */
const cans: Builder = (b) => {
  const s = stage(b);
  const can = canSpec(b.env);
  const lid = lidSpec(b.env);
  const rubbish = [0xffd23f, 0x7a5230, 0xf7f3e8, 0x3ddc84, 0xd62828].map((color) => bitSpec(b.env, 'can', 'soft', color, [0.09, 0.05, 0.12]));
  const count = b.rng.int(3, 5);
  const x = s.across(b.rng, (count * 0.9) / 2);
  for (let i = 0; i < count; i++) {
    const cx = x + (i - (count - 1) / 2) * 0.9 + b.rng.range(-0.08, 0.08);
    const cz = b.placement.z + 1.2 + (i % 2) * 0.8 + b.rng.range(-0.15, 0.15);
    s.put(can, cx, cz, b.rng.range(0, 6), 0, (prop) => {
      const from = prop.body.translation();
      const v = prop.body.linvel();
      for (let k = 0; k < 4; k++) scatter(b, b.rng.pick(rubbish), 1, { x: from.x, y: from.y + 0.5, z: from.z }, { x: v.x, y: v.y + 2, z: v.z }, 2.5);
    });
    s.put(lid, cx, cz, b.rng.range(0, 6), 0.885);
  }
};

/** A paddling pool heaped with jello cubes. Ploughing through it costs a little speed and sends cubes everywhere. */
const jello: Builder = (b) => {
  const T = OBSTACLE_TUNING.jello;
  const s = stage(b);
  const R = T.radius;
  const x = s.across(b.rng, R);
  const zc = b.placement.z + b.placement.length / 2;
  const centre = b.local({ x, y: b.env.profile.heightAt(zc), z: zc }, new THREE.Vector3());
  // The pool: looks only.
  const pool = new THREE.Group();
  pool.position.copy(centre);
  b.group.add(pool);
  b.mesh(new THREE.CylinderGeometry(R + 0.12, R + 0.05, 0.42, 18, 1, true), b.own(new THREE.MeshStandardMaterial({ color: 0x2a9df4, flatShading: true, side: THREE.DoubleSide })), 0, 0.21, 0, pool);
  b.mesh(new THREE.TorusGeometry(R + 0.1, 0.09, 5, 18).rotateX(Math.PI / 2), b.env.mat(0xf7f3e8), 0, 0.42, 0, pool);
  b.mesh(new THREE.CircleGeometry(R + 0.05, 18).rotateX(-Math.PI / 2), b.env.mat(0x8fd3ff), 0, 0.03, 0, pool);

  const specs = JELLO_COLORS.map((color) => jelloSpec(b.env, color));
  const step = 0.72;
  for (let layer = 0; layer < 2; layer++) {
    const reach = R - 0.45 - layer * 0.5;
    const shift = layer * step * 0.5;
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -3; gz <= 3; gz++) {
        const dx = gx * step + shift;
        const dz = gz * step + shift;
        if (Math.hypot(dx, dz) > reach || (layer === 1 && !b.rng.chance(0.6))) continue;
        s.put(b.rng.pick(specs), x + dx, zc + dz, b.rng.pick([0, Math.PI / 2]), 0.04 + layer * 0.54);
      }
    }
  }
  const entered = new Set<object>();
  return {
    fixedUpdate(dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        const inside = Math.hypot(p.x - centre.x, p.z - centre.z) < R + 0.6 && p.y - centre.y < 1.6 && p.y - centre.y > -1;
        if (!inside) {
          entered.delete(vehicle);
          continue;
        }
        const along = b.along(vehicle);
        if (along > T.keep) {
          const slow = Math.min(along - T.keep, along * T.drag * dt);
          for (const body of vehicle.bodies) {
            const m = body.mass();
            body.applyImpulse({ x: -b.forward.x * slow * m, y: -b.forward.y * slow * m, z: -b.forward.z * slow * m }, true);
          }
        }
        if (!entered.has(vehicle)) {
          entered.add(vehicle);
          const where = b.point(centre.x, centre.y + 0.5, centre.z);
          for (const color of JELLO_COLORS) b.env.fx.burst(where, { color, count: 4, speed: 7, size: 0.35, life: 0.9, up: 1 });
        }
      }
    },
  };
};

/** A stunt-show wall of empty cardboard boxes. */
const boxes: Builder = (b) => {
  const s = stage(b);
  const spec = boxSpec(b.env);
  const wide = b.rng.int(4, 6);
  const high = b.rng.int(3, 4);
  const x = s.across(b.rng, (wide * 0.6) / 2);
  const z = b.placement.z + 1.5;
  for (let row = 0; row < high; row++) {
    const count = wide - row;
    if (count < 1) break;
    for (let i = 0; i < count; i++) s.put(spec, x + (i - (count - 1) / 2) * 0.6, z, b.rng.range(-0.05, 0.05), row * 0.6);
  }
};

/** A neat row of garden gnomes. Hit hard, they shatter. */
const gnomes: Builder = (b) => {
  const s = stage(b);
  const spec = gnomeSpec(b.env);
  const shards = [0x2a6fdb, 0xd62828, 0xf7f3e8, 0xf2c09a].map((color) => bitSpec(b.env, 'gnome', 'ceramic', color, [0.07, 0.05, 0.09]));
  const count = b.rng.int(4, 7);
  const x = s.across(b.rng, (count * 0.75) / 2);
  const bow = b.rng.range(-0.25, 0.25);
  for (let i = 0; i < count; i++) {
    const offset = i - (count - 1) / 2;
    s.put(spec, x + offset * 0.75, b.placement.z + 1.5 + offset * offset * bow * 0.3, b.rng.range(-0.3, 0.3), 0, undefined, (prop, velocity) => {
      const from = prop.body.translation();
      const where = new THREE.Vector3(from.x, from.y + 0.45, from.z);
      b.env.fx.burst(where, { color: 0xf7f3e8, count: 5, speed: 5, size: 0.25, life: 0.5 });
      for (const shard of shards) scatter(b, shard, 2, where, { x: velocity.x * 0.8, y: velocity.y * 0.8 + 1.5, z: velocity.z * 0.8 }, 3);
    });
  }
};

/** A long snake of giant dominoes across the track: tip one and the rest follow, both ways. */
const dominoes: Builder = (b) => {
  const s = stage(b);
  const spec = dominoSpec(b.env);
  const side = b.rng.chance() ? 1 : -1;
  const reach = Math.min(3.4, b.env.halfWidth - 1.4);
  const z0 = b.placement.z + 0.8;
  const run = b.placement.length - 1.6;
  const path = (t: number): [number, number] => [side * reach * Math.cos(Math.PI * t), z0 + run * t];
  const spacing = 0.52;
  let [px, pz] = path(0);
  let since = spacing;
  for (let i = 1; i <= 400; i++) {
    const [x, z] = path(i / 400);
    since += Math.hypot(x - px, z - pz);
    if (since >= spacing) {
      since = 0;
      s.put(spec, x, z, Math.atan2(x - px, z - pz));
    }
    px = x;
    pz = z;
  }
};

/** A heap of beach balls: almost no weight, they bounce off down the hill. */
const balls: Builder = (b) => {
  const s = stage(b);
  const spec = ballSpec(b.env);
  const x = s.across(b.rng, 1.6);
  const z = b.placement.z + 2;
  const gap = 0.88;
  const yaw = (): number => b.rng.range(0, 6);
  // A hexagon of seven with a ring of extras, and three more sitting in the dips on top.
  s.put(spec, x, z, yaw());
  for (let i = 0; i < 6; i++) s.put(spec, x + Math.cos((i * Math.PI) / 3) * gap, z + Math.sin((i * Math.PI) / 3) * gap, yaw());
  for (let i = 0; i < 6; i++) if (b.rng.chance(0.6)) s.put(spec, x + Math.cos((i * Math.PI) / 3 + Math.PI / 6) * gap * 1.74, z + Math.sin((i * Math.PI) / 3 + Math.PI / 6) * gap * 1.74, yaw());
  for (let i = 0; i < 3; i++) s.put(spec, x + Math.cos((i * 2 * Math.PI) / 3 + Math.PI / 6) * gap * 0.58, z + Math.sin((i * 2 * Math.PI) / 3 + Math.PI / 6) * gap * 0.58, yaw(), 0.7);
};

/** A big pane of glass stood across one lane. It does not survive. */
const glass: Builder = (b) => {
  const T = OBSTACLE_TUNING.glass;
  const s = stage(b);
  const width = 2.8;
  const height = 1.8;
  const x = s.across(b.rng, width / 2);
  const z = 1.5;
  const material = b.env.props.material('glass', () => new THREE.MeshStandardMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.45, flatShading: true, roughness: 0.05, side: THREE.DoubleSide }));
  const stand = new THREE.Group();
  stand.position.set(x, 0, z);
  b.group.add(stand);
  const pane = b.mesh(new THREE.BoxGeometry(width, height, 0.05), material, 0, 0.3 + height / 2, 0, stand);
  // A glint across it, so it can be seen coming.
  const glint = b.mesh(new THREE.BoxGeometry(0.12, height * 0.8, 0.06), b.env.mat(0xffffff), -width * 0.2, 0.3 + height / 2, 0, stand);
  glint.rotation.z = -0.5;
  for (const side of [-1, 1]) {
    b.box(0.16, 0.34, 0.9, 0xff6b1a, side * (width / 2 - 0.25), 0.17, 0, stand);
    b.box(0.08, 0.5, 0.08, 0x2f3542, side * (width / 2 - 0.25), 0.5, 0, stand);
  }
  const shard = bitSpec(b.env, 'glass', 'glass', 0xbfe9ff, [0.2, 0.17, 0.02], material);
  let broken = false;
  void s;
  return {
    fixedUpdate(_dt, vehicles) {
      if (broken) return;
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (Math.abs(p.x - x) > width / 2 + 0.9 || Math.abs(p.z - z) > 1.1 || p.y > height + 1.2 || p.y < -1) continue;
        broken = true;
        pane.visible = false;
        glint.visible = false;
        const v = vehicle.velocity();
        const along = b.along(vehicle);
        for (const body of vehicle.bodies) {
          const m = body.mass() * along * T.slow;
          body.applyImpulse({ x: -b.forward.x * m, y: -b.forward.y * m, z: -b.forward.z * m }, true);
        }
        for (let i = 0; i < 5; i++) {
          for (let j = 0; j < 3; j++) {
            const from = b.point(x + ((i + 0.5) / 5 - 0.5) * width, 0.3 + ((j + 0.5) / 3) * height, z);
            scatter(b, shard, 1, from, { x: v.x * 0.75, y: v.y * 0.75 + 1, z: v.z * 0.75 }, 3.5, 0.1);
          }
        }
        const middle = b.point(x, 0.3 + height / 2, z);
        b.env.fx.burst(middle, { color: 0xe8f8ff, count: 10, speed: 9, size: 0.22, life: 0.6 });
        b.env.props.score('glass', OBSTACLE_TUNING.points.glass, middle, 'glass', 'SMASH!');
        return;
      }
    },
  };
};

/** Road works are built in construction.ts. */
export const OBSTACLES: Record<Exclude<ObstacleType, 'roadwork'>, Builder> = { pins, cones, cans, jello, boxes, gnomes, dominoes, balls, glass };
