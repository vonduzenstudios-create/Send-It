/**
 * Loose props: the things on the track that are there to be smashed through.
 * Every one is a real rigid body, so a vehicle gives up real momentum to
 * send it flying: a fridge on wheels barely notices a rack of bowling pins,
 * a cardboard box on castors is nearly stopped by it.
 *
 * Props stand frozen (fixed bodies) until a vehicle is about to reach their
 * obstacle, then the whole obstacle is let loose at once. So a stack stands
 * still on a slope until someone arrives, and costs nothing until then.
 * (Rapier will not keep a new body asleep, so "born asleep" is not an option.)
 * Once loose they belong to this file, not to the obstacle that made them:
 * they are dropped one by one when they are far behind, so nothing pops out
 * of sight next to the vehicle.
 *
 * Wheels do not see props (see `SOLID_ONLY` in core/physics.ts); the
 * vehicle's frame, hubs and junk hit them.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { BodyTag, GameContext, SmashKind, Vec3, Vehicle } from '../core/contracts';
import { PROP_GROUPS } from '../core/physics';

export const PROP_TUNING = {
  /** A standing prop counts as knocked over once it leans further than this (cosine of the angle) ... */
  toppled: 0.6,
  /** ... or has been carried this far from where it stood (metres). */
  carried: 1.2,
  /** An obstacle is let loose when a vehicle is this close to its edge (metres), plus `armAhead` seconds of its speed. */
  armWithin: 2.5,
  armAhead: 0.12,
  /** Hits this close together (seconds) build a combo. */
  comboWindow: 1.6,
  /** The multiplier is 2 from this many hits in a row, 3 and 4 from the next two. */
  comboSteps: [6, 15, 30] as const,
  /** Props this far behind the vehicle are dropped. */
  keepBehind: 95,
  /** At most this many props may be loose (woken) at once; the ones furthest behind go first. */
  maxLoose: 170,
};

export interface PropSpec {
  kind: SmashKind;
  /** Picks the sound. */
  material: string;
  /** Points when it is knocked over, moved or broken. 0 for bits and pieces. */
  points: number;
  /** `topple`: leans over or is carried off. `move`: pushed `distance` metres. `none`: never scores. */
  scoring: 'topple' | 'move' | 'none';
  distance?: number;
  mass: number;
  /** Centre of mass above the base, and the half size of a box that turns about as easily as the prop does. */
  comY: number;
  bulk: [number, number, number];
  friction: number;
  restitution: number;
  linearDamping?: number;
  angularDamping?: number;
  /** Shapes, placed relative to the middle of the prop's base. */
  colliders(): RAPIER.ColliderDesc[];
  /** What it looks like, standing on the origin. Use `PropWorld.geometry` so copies share one geometry. */
  visual(): THREE.Object3D;
  /** Breaks when its speed changes by this much in one step (m/s). */
  shatterAt?: number;
  /** Jelly: the visual quivers while it moves. */
  wobble?: boolean;
  /** Seconds a loose bit lasts before it shrinks away. */
  life?: number;
}

export interface Prop {
  readonly spec: PropSpec;
  readonly body: RAPIER.RigidBody;
  readonly visual: THREE.Object3D;
  scored: boolean;
  /** Let loose: a moving body, no longer frozen in place. */
  loose: boolean;
  /** Removed from the world. */
  gone: boolean;
}

interface Entry extends Prop {
  owner: object | null;
  home: THREE.Vector3;
  up: THREE.Vector3;
  last: THREE.Vector3;
  age: number;
  phase: number;
  onScore?: (prop: Prop) => void;
  onShatter?: (prop: Prop, velocity: Vec3) => void;
}

export interface AddOptions {
  /** The obstacle it is part of. Its props are let loose together; `removeUntouched(owner)` drops them if they never were. */
  owner?: object;
  /** Start it loose and moving. Props with no owner always start loose. */
  velocity?: Vec3;
  spin?: Vec3;
  onScore?: (prop: Prop) => void;
  onShatter?: (prop: Prop, velocity: Vec3) => void;
}

export interface PropWorld {
  add(spec: PropSpec, position: Vec3, rotation: THREE.Quaternion, options?: AddOptions): Prop;
  remove(prop: Prop): void;
  removeUntouched(owner: object): void;
  /** Award points for something that is not a prop falling over (a pane of glass, a bonus). */
  score(kind: SmashKind, points: number, position: Vec3, material: string, shout?: string): void;
  /** A geometry shared by every copy of a prop; freed with the track. */
  geometry(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry;
  /** A material shared the same way. */
  material<M extends THREE.Material>(key: string, make: () => M): M;
  /** A mesh of shared geometry. Safe from the chunk and gadget clean-up. */
  mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x?: number, y?: number, z?: number): THREE.Mesh;
  fixedUpdate(dt: number, vehicles: readonly Vehicle[]): void;
  update(dt: number, focusZ: number): void;
  readonly count: number;
  dispose(): void;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

export function createPropWorld(ctx: GameContext, parent: THREE.Object3D): PropWorld {
  const { world } = ctx.physics;
  const T = PROP_TUNING;
  const group = new THREE.Group();
  group.name = 'props';
  parent.add(group);
  const entries = new Set<Entry>();
  /** Obstacles still frozen in place. */
  const clusters = new Map<object, { entries: Entry[]; centre: THREE.Vector3; radius: number }>();
  const geometries = new Map<string, THREE.BufferGeometry>();
  const materials = new Map<string, THREE.Material>();
  let clock = 0;
  let combo = 0;
  let lastScore = -Infinity;
  let looseCount = 0;
  let phase = 0;

  function sync(entry: Entry): void {
    const t = entry.body.translation();
    const r = entry.body.rotation();
    entry.visual.position.set(t.x, t.y, t.z);
    entry.visual.quaternion.set(r.x, r.y, r.z, r.w);
  }

  function remove(prop: Prop): void {
    const entry = prop as Entry;
    if (entry.gone) return;
    entry.gone = true;
    if (entry.loose) looseCount--;
    entries.delete(entry);
    world.removeRigidBody(entry.body);
    group.remove(entry.visual);
  }

  function score(kind: SmashKind, points: number, position: Vec3, material: string, shout?: string): void {
    combo = clock - lastScore <= T.comboWindow ? combo + 1 : 1;
    lastScore = clock;
    const multiplier = 1 + T.comboSteps.filter((step) => combo >= step).length;
    ctx.bus.emit('smash:score', { kind, points: points * multiplier, multiplier, position: { x: position.x, y: position.y, z: position.z }, material, ...(shout ? { shout } : {}) });
  }

  function award(entry: Entry): void {
    entry.scored = true;
    if (entry.spec.points > 0) score(entry.spec.kind, entry.spec.points, entry.body.translation(), entry.spec.material);
    entry.onScore?.(entry);
  }

  return {
    add(spec, position, rotation, options = {}) {
      const moving = options.velocity !== undefined || !options.owner;
      const [bx, by, bz] = spec.bulk;
      const desc = (moving ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.fixed())
        .setTranslation(position.x, position.y, position.z)
        .setRotation(rotation)
        .setLinearDamping(spec.linearDamping ?? 0.05)
        .setAngularDamping(spec.angularDamping ?? 0.2)
        .setAdditionalMassProperties(
          spec.mass,
          { x: 0, y: spec.comY, z: 0 },
          { x: (spec.mass / 3) * (by * by + bz * bz), y: (spec.mass / 3) * (bx * bx + bz * bz), z: (spec.mass / 3) * (bx * bx + by * by) },
          { x: 0, y: 0, z: 0, w: 1 },
        );
      if (options.velocity) desc.setLinvel(options.velocity.x, options.velocity.y, options.velocity.z);
      if (options.spin) desc.setAngvel(options.spin);
      const body = world.createRigidBody(desc);
      body.userData = { kind: 'prop', prop: spec.kind } satisfies BodyTag;
      for (const collider of spec.colliders()) {
        world.createCollider(collider.setDensity(0).setFriction(spec.friction).setRestitution(spec.restitution).setCollisionGroups(PROP_GROUPS), body);
      }
      const visual = spec.visual();
      group.add(visual);
      const entry: Entry = {
        spec,
        body,
        visual,
        scored: spec.scoring === 'none',
        loose: moving,
        gone: false,
        owner: options.owner ?? null,
        home: new THREE.Vector3(position.x, position.y, position.z),
        up: new THREE.Vector3(0, 1, 0).applyQuaternion(rotation),
        last: new THREE.Vector3(options.velocity?.x ?? 0, options.velocity?.y ?? 0, options.velocity?.z ?? 0),
        age: 0,
        phase: (phase += 1.7),
        onScore: options.onScore,
        onShatter: options.onShatter,
      };
      if (moving) looseCount++;
      else {
        let cluster = clusters.get(options.owner!);
        if (!cluster) clusters.set(options.owner!, (cluster = { entries: [], centre: new THREE.Vector3(), radius: -1 }));
        cluster.entries.push(entry);
        cluster.radius = -1;
      }
      entries.add(entry);
      sync(entry);
      return entry;
    },
    remove,
    removeUntouched(owner) {
      for (const entry of clusters.get(owner)?.entries ?? []) if (!entry.loose) remove(entry);
      clusters.delete(owner);
    },
    score,
    geometry(key, make) {
      let geometry = geometries.get(key);
      if (!geometry) geometries.set(key, (geometry = make()));
      return geometry;
    },
    material<M extends THREE.Material>(key: string, make: () => M): M {
      let material = materials.get(key) as M | undefined;
      if (!material) materials.set(key, (material = make()));
      return material;
    },
    mesh(geometry, material, x = 0, y = 0, z = 0) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.userData.sharedAsset = true;
      return mesh;
    },
    fixedUpdate(dt, vehicles) {
      clock += dt;
      for (const [owner, cluster] of clusters) {
        if (cluster.radius < 0) {
          cluster.centre.set(0, 0, 0);
          for (const entry of cluster.entries) cluster.centre.add(entry.home);
          cluster.centre.divideScalar(cluster.entries.length);
          cluster.radius = Math.max(...cluster.entries.map((entry) => entry.home.distanceTo(cluster.centre)));
        }
        for (const vehicle of vehicles) {
          const p = vehicle.position();
          const v = vehicle.velocity();
          const reach = cluster.radius + T.armWithin + Math.hypot(v.x, v.y, v.z) * T.armAhead;
          if (_v.set(p.x, p.y, p.z).distanceTo(cluster.centre) > reach) continue;
          for (const entry of cluster.entries) {
            if (entry.gone) continue;
            entry.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
            entry.loose = true;
            looseCount++;
          }
          clusters.delete(owner);
          break;
        }
      }
      for (const entry of [...entries]) {
        const { body, spec } = entry;
        if (!entry.loose) continue;
        if (body.isSleeping()) continue;
        const v = body.linvel();
        if (spec.life !== undefined) {
          entry.age += dt;
          if (entry.age > spec.life) {
            remove(entry);
            continue;
          }
        }
        if (spec.shatterAt !== undefined && _v.set(v.x, v.y, v.z).sub(entry.last).length() > spec.shatterAt) {
          if (!entry.scored) award(entry);
          entry.onShatter?.(entry, v);
          remove(entry);
          continue;
        }
        entry.last.set(v.x, v.y, v.z);
        if (entry.scored) continue;
        const t = body.translation();
        const carried = _v.set(t.x, t.y, t.z).sub(entry.home).length();
        if (spec.scoring === 'move') {
          if (carried > (spec.distance ?? 0.6)) award(entry);
        } else {
          const r = body.rotation();
          const lean = _v.set(0, 1, 0).applyQuaternion(_q.set(r.x, r.y, r.z, r.w)).dot(entry.up);
          if (lean < T.toppled || carried > T.carried) award(entry);
        }
      }
    },
    update(dt, focusZ) {
      const behind = focusZ - T.keepBehind;
      for (const entry of [...entries]) {
        if (!entry.loose) continue;
        const t = entry.body.translation();
        if (t.z < behind || !Number.isFinite(t.y)) {
          remove(entry);
          continue;
        }
        if (entry.body.isSleeping()) continue;
        sync(entry);
        if (entry.spec.wobble) {
          const v = entry.body.linvel();
          const shake = Math.min(1, Math.hypot(v.x, v.y, v.z) / 4) * 0.22 * Math.sin(clock * 22 + entry.phase);
          entry.visual.scale.set(1 - shake * 0.5, 1 + shake, 1 - shake * 0.5);
        }
        if (entry.spec.life !== undefined) {
          const left = entry.spec.life - entry.age;
          if (left < 0.5) entry.visual.scale.setScalar(Math.max(0.01, left / 0.5));
        }
      }
      if (looseCount > T.maxLoose) {
        const loose = [...entries].filter((entry) => entry.loose).sort((a, b) => a.body.translation().z - b.body.translation().z);
        for (let i = 0; i < loose.length && looseCount > T.maxLoose; i++) remove(loose[i]!);
      }
      void dt;
    },
    get count() {
      return entries.size;
    },
    dispose() {
      for (const entry of [...entries]) remove(entry);
      clusters.clear();
      parent.remove(group);
      for (const geometry of geometries.values()) geometry.dispose();
      for (const material of materials.values()) material.dispose();
      geometries.clear();
      materials.clear();
    },
  };
}
