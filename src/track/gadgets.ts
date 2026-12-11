/**
 * The track toys. Every gadget is built from one `Placement` and lives in
 * its own tilted space: x across, y out of the surface, z down the track,
 * with the origin on the surface where the gadget starts.
 *
 * Most gadgets find the vehicle by where it is (a box check each physics
 * step) rather than by colliders, so they work with any vehicle shape. The
 * solid ones (ramps, bumps, pinball bumpers, slicks) add real colliders.
 *
 * Pushes are given as a change of speed in m/s and scaled by each body's
 * mass, so a fridge and a cardboard box get the same kick. Every hit is
 * reported as `gadget:trigger` on the event bus.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { BodyTag, GameContext, Vec3, Vehicle } from '../core/contracts';
import type { Unsubscribe } from '../core/events';
import { createRng } from '../core/rng';
import type { Fx } from './fx';
import type { CrossingType, GadgetType, Placement } from './layout';
import { pets } from './critters';
import { roadwork } from './construction';
import { OBSTACLES } from './obstacles';
import { trolls } from './trolls';
import type { Profile } from './profile';
import type { PropWorld } from './props';
import { logShape } from './log';
import { addSurface, samples } from './solid';
import type { TapeWorld } from './tape';

/** Every number that decides how hard the toys push. Speeds in m/s, accelerations in m/s². */
export const GADGET_TUNING = {
  /**
   * Forward pushes are for getting a vehicle going, not for making a fast one
   * faster: they are full strength up to `easeFrom` m/s and fade to nothing
   * at `topSpeed`. This is what keeps vehicles on their wheels instead of
   * flying off every crest. Gravity can still take a slippery build past it.
   */
  easeFrom: 14,
  topSpeed: 30,
  booster: { boost: [8, 11] as const },
  ramp: { height: [0.45, 0.75] as const, assist: 4, minSpeed: 11 },
  bump: { height: [0.3, 0.48] as const, minSpeed: 7 },
  dynamite: { forward: [10, 15] as const, up: [2.5, 4] as const, spin: 4 },
  /** A belt `width` wide in one lane. Drags you up to `beltSpeed`, holds you to the belt sideways and turns you to face down the track at `turn` rad/s per radian off. */
  conveyor: { width: 3.4, beltSpeed: 30, grip: 4, maxAccel: 40, sideGrip: 5, turn: 5 },
  /** Straight up at `bounce` m/s plus `rebound` of the landing speed, tumbling by up to `tumble` rad/s. */
  trampoline: { bounce: 11, rebound: 0.8, forward: 4, tumble: 1.2 },
  fan: { push: 12, lift: 0 },
  /** A pipe `radius` across and `length` long; `mouth` is how far off its centre line still counts as lined up, `travel` the seconds spent inside, `shove` the sideways speed given to a vehicle that misses. */
  cannon: { radius: 1.9, length: 8, mouth: 1.3, travel: 0.6, speed: [32, 40] as const, elevation: 0.24, shove: 7 },
  /**
   * Erupts for `duration` s. Over the vent (within `direct` m of its middle) the vehicle is thrown
   * up at `launch` m/s; on the edge of the column (out to `reach` m) at `graze` m/s. `lift` holds it up while inside.
   */
  geyser: { launch: 19, graze: 7, direct: 1.5, reach: 3, lift: 10, forward: 8, duration: 1.6, wobble: 0.6 },
  bumper: { forward: 4, minSpeed: 9, side: 3, up: 1 },
  /** How hard a straightening gadget turns a vehicle to face down the track: rad/s per radian off, and at most. */
  straighten: { maxTurn: 7 },
  slick: { push: 3, spin: 1.5, glide: 2.9 },
  /**
   * The band stops any vehicle in `stop` seconds (it stretches further the faster you come in),
   * then throws it back up the track at `back` + `keep` of the arrival speed (at most `max`) and
   * `up` m/s into the air, tumbling by up to `flip` rad/s. Time runs at `slowmo` for `slowFor`
   * real seconds from when the vehicle is down to `slowAt` of its speed. `width` is the gap between
   * the posts; `centre` steers a caught vehicle into the pouch; `maxHold` lets go of one that sticks.
   */
  slingshot: { width: 3.4, stop: 0.8, back: 13, keep: 0.45, max: 24, up: 16, flip: 2.5, slowmo: 0.25, slowFor: 1.8, slowAt: 0.3, centre: 3, maxHold: 2.5 },
  barrel: { forward: 6, up: 1.5, radius: 8, fuse: 0.2, spin: 2 },
  /** Turns a wanted spin (rad/s) into a torque impulse: a rough radius of gyration squared, m². */
  spinInertia: 0.35,
};

export interface GadgetEnv {
  ctx: GameContext;
  profile: Profile;
  root: THREE.Group;
  fx: Fx;
  /** The loose props on this track (pins, cones ...). */
  props: PropWorld;
  halfWidth: number;
  /** Caution tape (tape.ts). Absent in some tests. */
  tape?: TapeWorld;
  /** The theme's road stands on supports, with no verge beside it. */
  raised?: boolean;
  /** A shared flat-shaded material. Do not dispose it. */
  mat(color: number, emissive?: number): THREE.MeshStandardMaterial;
}

export interface Gadget {
  readonly placement: Placement;
  fixedUpdate?(dt: number, vehicles: readonly Vehicle[]): void;
  update?(dt: number): void;
  dispose(): void;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const ZERO = { x: 0, y: 0, z: 0 };
const scratch = new THREE.Vector3();

const massOf = (vehicle: Vehicle): number => vehicle.bodies.reduce((sum, body) => sum + body.mass(), 0);

/**
 * Change the vehicle's speed by `dv` (world space, m/s). Every body gets the
 * same change, like a gust of wind, so wheels are not left behind for the
 * joints to drag along.
 */
export function kick(vehicle: Vehicle, dv: THREE.Vector3): void {
  for (const body of vehicle.bodies) {
    const m = body.mass();
    body.applyImpulse({ x: dv.x * m, y: dv.y * m, z: dv.z * m }, true);
  }
}

/** Set the vehicle tumbling by roughly `w` (world space, rad/s). */
export function spin(vehicle: Vehicle, w: THREE.Vector3): void {
  const k = massOf(vehicle) * GADGET_TUNING.spinInertia;
  vehicle.applyTorqueImpulse({ x: w.x * k, y: w.y * k, z: w.z * k });
}

const _q = new THREE.Quaternion();
const _f = new THREE.Vector3();
const _c = new THREE.Vector3();

/**
 * Turn the vehicle about the track's "up" so its nose points down the track,
 * at `rate` rad/s for every radian it is off (a vehicle going backwards is
 * spun right round). Only the yaw is touched; pitch and roll are left alone.
 */
function straighten(b: Base, vehicle: Vehicle, rate: number): void {
  const body = vehicle.chassis;
  const r = body.rotation();
  const nose = _f.set(0, 0, 1).applyQuaternion(_q.set(r.x, r.y, r.z, r.w));
  nose.addScaledVector(b.up, -nose.dot(b.up));
  if (nose.lengthSq() < 1e-4) return;
  nose.normalize();
  const off = Math.atan2(_c.crossVectors(nose, b.forward).dot(b.up), nose.dot(b.forward));
  const { maxTurn } = GADGET_TUNING.straighten;
  const want = Math.max(-maxTurn, Math.min(maxTurn, off * rate));
  const w = body.angvel();
  const change = want - (w.x * b.up.x + w.y * b.up.y + w.z * b.up.z);
  body.setAngvel({ x: w.x + b.up.x * change, y: w.y + b.up.y * change, z: w.z + b.up.z * change }, true);
}

/** A solid whose side view is the polygon `points` ([z, y] pairs), `width` wide, centred on x = 0. */
function prismGeometry(points: Array<[number, number]>, width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(width / 2, 0, 0);
  return geometry;
}

/** A gadget's tilted space, its fixed body and the helpers every toy uses. */
export function createBase(env: GadgetEnv, placement: Placement) {
  const { world } = env.ctx.physics;
  const y0 = env.profile.heightAt(placement.z);
  const y1 = env.profile.heightAt(placement.z + placement.length);
  const quat = new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.atan2(y0 - y1, placement.length));
  const inverse = quat.clone().invert();
  const origin = new THREE.Vector3(0, y0, placement.z);
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(origin.x, origin.y, origin.z).setRotation(quat));
  body.userData = { kind: 'gadget', gadget: placement.kind as GadgetType } satisfies BodyTag;
  const group = new THREE.Group();
  group.name = `gadget-${placement.kind}`;
  group.position.copy(origin);
  group.quaternion.copy(quat);
  env.root.add(group);

  const offs: Unsubscribe[] = [];
  const ownMaterials: THREE.Material[] = [];

  return {
    env,
    placement,
    rng: createRng(placement.seed),
    body,
    group,
    forward,
    up,
    offs,
    /** A world point in this gadget's space. */
    local: (p: Vec3, out: THREE.Vector3): THREE.Vector3 => out.set(p.x - origin.x, p.y - origin.y, p.z - origin.z).applyQuaternion(inverse),
    /** A direction given in this gadget's space, in world space. */
    dir: (x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 => out.set(x, y, z).applyQuaternion(quat),
    /** A point given in this gadget's space, in world space. */
    point: (x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 => out.set(x, y, z).applyQuaternion(quat).add(origin),
    /** Speed along the track, m/s. */
    along: (vehicle: Vehicle): number => {
      const v = vehicle.velocity();
      return v.x * forward.x + v.y * forward.y + v.z * forward.z;
    },
    /** A forward push in m/s, faded out for a vehicle that is already fast (see `easeFrom`). */
    ease(vehicle: Vehicle, push: number): number {
      const { easeFrom, topSpeed } = GADGET_TUNING;
      return push * Math.min(1, Math.max(0, (topSpeed - this.along(vehicle)) / (topSpeed - easeFrom)));
    },
    emit: (position: Vec3): void => env.ctx.bus.emit('gadget:trigger', { kind: placement.kind as GadgetType, position }),
    mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group): THREE.Mesh {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    },
    box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, parent: THREE.Object3D = group): THREE.Mesh {
      return this.mesh(new THREE.BoxGeometry(w, h, d), env.mat(color), x, y, z, parent);
    },
    /** A material only this gadget uses (freed with it). */
    own<M extends THREE.Material>(material: M): M {
      ownMaterials.push(material);
      return material;
    },
    dispose(): void {
      for (const off of offs) off();
      world.removeRigidBody(body);
      env.root.remove(group);
      group.traverse((child) => {
        if (child instanceof THREE.Mesh && !child.userData.sharedAsset) child.geometry.dispose();
      });
      for (const material of ownMaterials) material.dispose();
    },
  };
}

export type Base = ReturnType<typeof createBase>;
export type Builder = (b: Base) => Omit<Gadget, 'placement' | 'dispose'> | void;

/** True the first step a vehicle is inside; false while it stays or is out. */
function entering(): (vehicle: Vehicle, inside: boolean) => boolean {
  const present = new Set<Vehicle>();
  return (vehicle, inside) => {
    if (!inside) {
      present.delete(vehicle);
      return false;
    }
    if (present.has(vehicle)) return false;
    present.add(vehicle);
    return true;
  };
}

/** A ">" arrow lying on the surface, pointing down the track. */
function chevron(b: Base, width: number, color: number, parent: THREE.Object3D, z: number): THREE.Group {
  const arrow = new THREE.Group();
  for (const side of [-1, 1]) {
    const bar = b.box(width * 0.56, 0.05, 0.45, color, (side * width) / 4, 0, 0, arrow);
    bar.rotation.y = side * 0.6;
  }
  arrow.position.set(0, 0.07, z);
  parent.add(arrow);
  return arrow;
}

// ---------------------------------------------------------------- the toys

/** A glowing pad: an instant shove down the track. */
const booster: Builder = (b) => {
  const T = GADGET_TUNING.booster;
  const width = 6.5;
  const x = b.rng.range(-1.5, 1.5);
  const pad = new THREE.Group();
  pad.position.x = x;
  b.group.add(pad);
  b.box(width, 0.06, 4, 0xffd23f, 0, 0.03, 2, pad).material = b.env.mat(0xffd23f, 0x7a5200);
  const arrows = [0, 1, 2].map((i) => chevron(b, width * 0.7, 0xff6b1a, pad, 0.7 + i * 1.3));
  const enter = entering();
  let time = 0;
  return {
    fixedUpdate(_dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (!enter(vehicle, Math.abs(p.x - x) < width / 2 + 0.6 && p.z > -0.5 && p.z < 4.5 && p.y > -1 && p.y < 1.6)) continue;
        kick(vehicle, b.dir(0, 0, b.ease(vehicle, b.rng.range(...T.boost))));
        b.emit(vehicle.position());
        b.env.fx.burst(b.point(p.x, 0.3, p.z), { color: 0xffd23f, count: 6, speed: 6, size: 0.3 });
      }
    },
    update(dt) {
      time += dt;
      arrows.forEach((arrow, i) => (arrow.position.z = 0.5 + ((time * 2.5 + i * 1.1) % 3.3)));
    },
  };
};

/** A curved launch ramp (the Toy Car Kit's hill piece) with a little run-up push so nothing stalls on it. */
const ramp: Builder = (b) => {
  const T = GADGET_TUNING.ramp;
  const length = 7;
  const width = b.env.halfWidth * 2;
  const x = 0;
  const height = b.rng.range(...T.height);
  // The same curve as the model: gentle at first, steep at the lip.
  const curve = (t: number): number => height * t * t * t;
  // Starts a few centimetres under the track, so a wreck sliding along the
  // ground rides up onto it instead of hitting a step.
  addSurface(b.env.ctx.physics.world, b.body, [-1, ...samples(0, length, length / 8)], (z) => curve(Math.max(0, z) / length) - 0.05, { halfWidth: width / 2, friction: 0.3, thickness: 0.4 });

  // The model's surface starts 8% up its box and ends 97.5% up it.
  const boxHeight = height * 1.12;
  const visual = b.env.ctx.assets.visual(
    'kenney-toy-car-kit/track-wide-straight-hill-beginning',
    () => {
      const points: Array<[number, number]> = [];
      for (let i = 0; i <= 8; i++) points.push([(i / 8) * length, curve(i / 8) - boxHeight * 0.42]);
      points.push([length, -boxHeight * 0.42 - 0.25], [0, -boxHeight * 0.42 - 0.25]);
      return new THREE.Mesh(prismGeometry(points, width).translate(0, 0, -length / 2), b.env.mat(0xff8a3c));
    },
    { size: [width, boxHeight, length] },
  );
  visual.position.set(x, boxHeight * 0.42, length / 2);
  b.group.add(visual);
  for (const side of [-1, 1]) b.box(0.3, 0.3, 0.3, 0x3c6ee0, x + (side * width) / 2, height - 0.2, length - 0.3);
  const arrows = [0, 1].map((i) => chevron(b, Math.min(width, 6) * 0.6, 0xffffff, b.group, -3 + i * 1.4));
  for (const arrow of arrows) arrow.position.x = x;

  const enter = entering();
  return {
    fixedUpdate(_dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (!enter(vehicle, Math.abs(p.x - x) < width / 2 && p.z > -3 && p.z < length && p.y > -1 && p.y < 3)) continue;
        // Rollers in the run-up: nothing arrives too slow to make the jump.
        const speed = b.along(vehicle);
        if (speed > -2) kick(vehicle, b.dir(0, 0, Math.max(b.ease(vehicle, T.assist), T.minSpeed - speed)));
        b.emit(vehicle.position());
      }
    },
  };
};

/** A hump across the whole track (the Toy Car Kit's bump piece): free air for anything going fast. */
const bump: Builder = (b) => {
  const length = 8;
  const width = b.env.halfWidth * 2;
  const height = b.rng.range(...GADGET_TUNING.bump.height);
  const curve = (t: number): number => (height * (1 - Math.cos(t * Math.PI * 2))) / 2;
  // Buried lead-in and run-off, so the hump has no exposed edge at either end.
  const surface = (z: number): number => curve(Math.min(1, Math.max(0, z / length))) - 0.05;
  addSurface(b.env.ctx.physics.world, b.body, [-1, ...samples(0, length, 0.5), length + 1], surface, { halfWidth: width / 2, friction: 0.3, thickness: 0.4 });
  // The model's surface starts 12% up its box and peaks 75% up it.
  const boxHeight = height * 1.6;
  const visual = b.env.ctx.assets.visual(
    'kenney-toy-car-kit/track-wide-straight-bump-up',
    () => {
      const points: Array<[number, number]> = [];
      for (let i = 0; i <= 12; i++) points.push([(i / 12) * length - length / 2, curve(i / 12) - boxHeight * 0.375]);
      points.push([length / 2, -boxHeight * 0.375 - 0.25], [-length / 2, -boxHeight * 0.375 - 0.25]);
      return new THREE.Mesh(prismGeometry(points, width), b.env.mat(0xff8a3c));
    },
    { size: [width, boxHeight, length] },
  );
  visual.position.set(0, boxHeight * 0.375, length / 2);
  b.group.add(visual);
  const enter = entering();
  return {
    fixedUpdate(_dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (!enter(vehicle, p.z > -1 && p.z < length && p.y > -1 && p.y < 3)) continue;
        // A nudge for anything too slow to get over the top.
        const speed = b.along(vehicle);
        if (speed > -2 && speed < GADGET_TUNING.bump.minSpeed) kick(vehicle, b.dir(0, 0, GADGET_TUNING.bump.minSpeed - speed));
        b.emit(vehicle.position());
      }
    },
  };
};

/** A pile of dynamite. Goes off once and throws the vehicle forward, up and tumbling. */
const dynamite: Builder = (b) => {
  const T = GADGET_TUNING.dynamite;
  const x = b.rng.range(-2.2, 2.2);
  const pile = new THREE.Group();
  pile.position.set(x, 0, 2);
  b.group.add(pile);
  b.box(1.5, 0.8, 1.1, 0xb5651d, 0, 0.4, 0, pile);
  b.box(1.54, 0.25, 1.14, 0xffd23f, 0, 0.45, 0, pile);
  for (let i = 0; i < 7; i++) {
    const stick = b.mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 6), b.env.mat(0xd62828), b.rng.range(-1.6, 1.6), 0.14 + (i % 3) * 0.2, b.rng.range(-0.9, 0.9), pile);
    stick.rotation.set(0, b.rng.range(0, Math.PI), Math.PI / 2);
  }
  for (let i = 0; i < 3; i++) {
    b.mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 6), b.env.mat(0xd62828), -0.3 + i * 0.3, 1.3, 0, pile);
    b.box(0.04, 0.3, 0.04, 0x222222, -0.3 + i * 0.3, 1.9, 0, pile);
  }
  let spent = false;
  return {
    fixedUpdate(_dt, vehicles) {
      if (spent) return;
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (Math.abs(p.x - x) > 3.2 || p.z < 0.3 || p.z > 3.7 || p.y < -1 || p.y > 2.6) continue;
        spent = true;
        pile.visible = false;
        kick(vehicle, b.dir(b.rng.range(-1.5, 1.5), b.rng.range(...T.up), b.ease(vehicle, b.rng.range(...T.forward))));
        spin(vehicle, b.dir(b.rng.range(0.4, 1) * T.spin, b.rng.range(-0.4, 0.4) * T.spin, b.rng.range(-0.4, 0.4) * T.spin));
        b.emit(vehicle.position());
        const at = b.point(x, 0.8, 2);
        b.env.fx.burst(at, { color: 0xff7b00, count: 12, speed: 13, size: 0.9 });
        b.env.fx.burst(at, { color: 0xffd23f, count: 8, speed: 8, size: 0.6 });
        b.env.fx.burst(at, { color: 0x555555, count: 8, speed: 5, size: 1.1, life: 1.3, up: 1.2 });
        return;
      }
    },
  };
};

/**
 * A fast conveyor belt down one lane. Only a vehicle lucky enough to roll onto
 * it gets the ride: it is dragged up to belt speed, held to the belt and
 * turned to face straight down the track, however it arrived.
 */
const conveyor: Builder = (b) => {
  const T = GADGET_TUNING.conveyor;
  const length = b.placement.length;
  const width = T.width;
  const x = b.rng.range(-1, 1) * (b.env.halfWidth - width / 2 - 0.5);
  const belt = new THREE.Group();
  belt.position.x = x;
  b.group.add(belt);
  b.box(width, 0.08, length, 0x2f3542, 0, 0.04, length / 2, belt);
  for (const side of [-1, 1]) b.box(0.3, 0.3, length + 0.6, 0xe84545, (side * (width + 0.3)) / 2, 0.15, length / 2, belt);
  for (const z of [0, length]) {
    const roller = b.mesh(new THREE.CylinderGeometry(0.25, 0.25, width, 8), b.env.mat(0x9aa5b1), 0, 0, z, belt);
    roller.rotation.z = Math.PI / 2;
  }
  const stripes = Array.from({ length: 9 }, (_, i) => chevron(b, width * 0.8, 0xf9f871, belt, i * 2));
  const enter = entering();
  const across = new THREE.Vector3();
  let travel = 0;
  return {
    fixedUpdate(dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        const dx = p.x - x;
        const inside = Math.abs(dx) < width / 2 + 0.3 && p.z > 0 && p.z < length && p.y > -1 && p.y < 1.5;
        if (enter(vehicle, inside)) b.emit(vehicle.position());
        if (!inside) continue;
        const accel = Math.min(T.maxAccel, (T.beltSpeed - b.along(vehicle)) * T.grip);
        const v = vehicle.velocity();
        b.dir(1, 0, 0, across);
        const sideways = v.x * across.x + v.y * across.y + v.z * across.z;
        // Held to the belt: sideways drift dies away, and a vehicle near an edge is drawn back to the middle.
        const side = Math.max(-20, Math.min(20, (-sideways - dx * 2) * T.sideGrip)) * dt;
        kick(vehicle, b.dir(side, 0, Math.max(0, accel) * dt));
        straighten(b, vehicle, T.turn);
      }
    },
    update(dt) {
      travel += dt * 12;
      stripes.forEach((stripe, i) => (stripe.position.z = 0.4 + ((travel + i * 2) % (length - 0.8))));
    },
  };
};

/** A sunken trampoline: turns any landing into a bigger bounce, and bounces rolling vehicles too. */
const trampoline: Builder = (b) => {
  const T = GADGET_TUNING.trampoline;
  const width = 6;
  const length = 4.6;
  const x = b.rng.range(-1.8, 1.8);
  const bed = new THREE.Group();
  bed.position.set(x, 0, length / 2);
  b.group.add(bed);
  b.box(width, 0.12, length, 0x2f6fde, 0, 0.06, 0, bed);
  const sheet = b.box(width - 1, 0.1, length - 1, 0x1b1b2f, 0, 0.11, 0, bed);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.5, 0.2, 0.5, 0xffd23f, (sx * (width - 0.5)) / 2, 0.1, (sz * (length - 0.5)) / 2, bed);
  const enter = entering();
  let wobble = 0;
  return {
    fixedUpdate(_dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (!enter(vehicle, Math.abs(p.x - x) < width / 2 && p.z > 0 && p.z < length && p.y > -1 && p.y < 1.3)) continue;
        const v = vehicle.velocity();
        const falling = Math.max(0, -(v.x * b.up.x + v.y * b.up.y + v.z * b.up.z));
        kick(vehicle, b.dir(0, T.bounce + falling * (1 + T.rebound), b.ease(vehicle, T.forward)));
        spin(vehicle, b.dir(b.rng.range(-T.tumble, T.tumble), 0, b.rng.range(-T.tumble / 2, T.tumble / 2)));
        b.emit(vehicle.position());
        wobble = 1;
      }
    },
    update(dt) {
      wobble = Math.max(0, wobble - dt * 1.8);
      sheet.position.y = 0.11 + Math.sin(wobble * 18) * wobble * 0.35;
    },
  };
};

/** A wind tunnel: two giant fans and a row of hoops. Blows the vehicle along and makes it floaty. */
const fan: Builder = (b) => {
  const T = GADGET_TUNING.fan;
  const length = b.placement.length;
  const hw = b.env.halfWidth;
  const rotors: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const tower = new THREE.Group();
    tower.position.set(side * (hw + 2.4), 0, 0.5);
    tower.rotation.y = -side * 0.55;
    b.group.add(tower);
    b.box(0.7, 3, 0.7, 0x57606f, 0, 1.5, 0, tower);
    const cage = b.mesh(new THREE.TorusGeometry(2.6, 0.22, 5, 10), b.env.mat(0xe84545), 0, 4.2, 0.2, tower);
    cage.name = 'cage';
    const rotor = new THREE.Group();
    rotor.position.set(0, 4.2, 0.2);
    for (let i = 0; i < 4; i++) {
      const blade = b.box(0.9, 2.3, 0.08, 0xf1f2f6, 0, 1.2, 0, rotor);
      blade.position.set(Math.sin((i * Math.PI) / 2) * 1.2, Math.cos((i * Math.PI) / 2) * 1.2, 0);
      blade.rotation.set(0, 0.35, (-i * Math.PI) / 2);
    }
    b.mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 8), b.env.mat(0x2f3542), 0, 0, 0, rotor).rotation.x = Math.PI / 2;
    tower.add(rotor);
    rotors.push(rotor);
  }
  for (let z = 5, i = 0; z < length; z += 6, i++) {
    // Each hoop sits on the real surface, so the tunnel follows a curve in the track.
    const at = b.local({ x: 0, y: b.env.profile.heightAt(b.placement.z + z), z: b.placement.z + z }, new THREE.Vector3());
    b.mesh(new THREE.TorusGeometry(hw + 1.2, 0.3, 5, 14), b.env.mat(i % 2 ? 0xf1f2f6 : 0x3fa7d6), 0, at.y + 0.8, at.z);
  }
  const streaks = Array.from({ length: 10 }, () => {
    const streak = b.box(0.07, 0.07, 2.2, 0xffffff, b.rng.range(-hw + 0.5, hw - 0.5), b.rng.range(0.6, 4.5), 0);
    streak.userData.offset = b.rng.range(0, length);
    return streak;
  });
  const enter = entering();
  let time = 0;
  return {
    fixedUpdate(dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        const inside = Math.abs(p.x) < hw + 1 && p.z > 0 && p.z < length && p.y > -3 && p.y < 7;
        if (enter(vehicle, inside)) b.emit(vehicle.position());
        if (inside) kick(vehicle, b.dir(0, T.lift * dt, b.ease(vehicle, T.push) * dt));
      }
    },
    update(dt) {
      time += dt;
      for (const rotor of rotors) rotor.rotation.z -= dt * 14;
      for (const streak of streaks) streak.position.z = (streak.userData.offset + time * 30) % length;
    },
  };
};

/**
 * A cannon pipe lying along one side of the track. Roll into the open end and it
 * carries the vehicle through and fires it out of the far end. Miss the mouth and
 * the pipe shoulders the vehicle aside into the open lane, so it only works for a
 * vehicle that is lined up. It senses rather than blocks: a solid pipe stops a
 * heavy vehicle dead.
 */
const cannon: Builder = (b) => {
  const T = GADGET_TUNING.cannon;
  const hw = b.env.halfWidth;
  const R = T.radius;
  const side = b.rng.chance() ? 1 : -1;
  const x = side * (hw - R - 0.3);
  const mouthZ = 3;
  const sin = Math.sin(T.elevation);
  const cos = Math.cos(T.elevation);
  const exitZ = mouthZ + cos * T.length;
  const aim = b.dir(0, sin, cos);
  /** Nose along the barrel, wheels down: how every vehicle leaves the pipe. */
  const facing = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(b.dir(1, 0, 0), b.dir(0, cos, -sin), aim));
  const turning = new THREE.Quaternion();
  /** Height of the middle of the pipe at `z`. */
  const axisY = (z: number): number => R + ((z - mouthZ) / cos) * sin;

  const iron = b.own(new THREE.MeshStandardMaterial({ color: 0x3d4451, flatShading: true, side: THREE.DoubleSide }));
  const barrel = new THREE.Group();
  barrel.position.set(x, axisY(mouthZ) + (sin * T.length) / 2, mouthZ + (cos * T.length) / 2);
  barrel.rotation.x = Math.PI / 2 - T.elevation;
  b.group.add(barrel);
  // In the barrel's space +y runs from the mouth to the muzzle.
  b.mesh(new THREE.CylinderGeometry(R, R, T.length, 12, 1, true), iron, 0, 0, 0, barrel);
  b.mesh(new THREE.CylinderGeometry(R, R + 0.7, 1.2, 12, 1, true), iron, 0, -T.length / 2 - 0.6, 0, barrel);
  for (const [y, r, color] of [[T.length / 2, R + 0.05, 0xffd23f], [0, R + 0.05, 0x57606f], [-T.length / 2, R + 0.05, 0x57606f], [-T.length / 2 - 1.2, R + 0.75, 0xffd23f]] as const) {
    b.mesh(new THREE.TorusGeometry(r, 0.22, 5, 12), b.env.mat(color), 0, y, 0, barrel).rotation.x = Math.PI / 2;
  }
  // Trestles under the raised end, and arrows on the ground leading into the mouth.
  for (const z of [mouthZ + T.length * 0.45, mouthZ + T.length * 0.9]) {
    const h = axisY(z) - R;
    if (h > 0.1) b.box(R * 1.6, h, 0.5, 0x8d5524, x, h / 2, z);
  }
  const arrows = [0, 1].map((i) => chevron(b, T.mouth * 2, 0xffd23f, b.group, i * 1.3));
  for (const arrow of arrows) arrow.position.x = x;

  const loaded = new Map<Vehicle, number>();
  const cooling = new Map<Vehicle, number>();
  const push = new THREE.Vector3();
  let recoil = 0;
  let time = 0;
  return {
    fixedUpdate(dt, vehicles) {
      for (const vehicle of vehicles) {
        const cool = cooling.get(vehicle) ?? 0;
        if (cool > 0) cooling.set(vehicle, cool - dt);
        const p = b.local(vehicle.position(), scratch);
        const dx = p.x - x;
        const inside = loaded.get(vehicle);
        if (inside !== undefined) {
          if (p.z < exitZ && inside < T.travel * 2) {
            // Carried up the middle of the pipe at a steady pace.
            loaded.set(vehicle, inside + dt);
            const pace = T.length / T.travel;
            b.dir(-dx * 6, (axisY(p.z) - p.y) * 6 + sin * pace, cos * pace, push);
            for (const body of vehicle.bodies) {
              body.setLinvel({ x: push.x, y: push.y, z: push.z }, true);
              body.setAngvel(ZERO, true);
            }
            // Swung round to face out of the muzzle while it travels, whichever way it went in.
            const r = vehicle.chassis.rotation();
            turning.set(r.x, r.y, r.z, r.w).slerp(facing, Math.min(1, dt * 10));
            vehicle.chassis.setRotation(turning, true);
            continue;
          }
          loaded.delete(vehicle);
          cooling.set(vehicle, 2.5);
          const speed = b.rng.range(...T.speed);
          // Fired straight: nose first, wheels down, no tumble.
          vehicle.chassis.setRotation(facing, true);
          for (const body of vehicle.bodies) {
            body.setLinvel({ x: aim.x * speed, y: aim.y * speed, z: aim.z * speed }, true);
            body.setAngvel(ZERO, true);
          }
          b.emit(vehicle.position());
          const muzzle = b.point(x, axisY(exitZ), exitZ);
          b.env.fx.burst(muzzle, { color: 0xff7b00, count: 18, speed: 18, size: 1.2 });
          b.env.fx.burst(muzzle, { color: 0xffd23f, count: 8, speed: 24, size: 0.6 });
          b.env.fx.burst(muzzle, { color: 0xdddddd, count: 16, speed: 8, size: 1.6, life: 1.8 });
          recoil = 1;
          continue;
        }
        if (cool > 0 || p.y < -1 || p.y > R * 2 + 0.3) continue;
        const linedUp = Math.abs(dx) < T.mouth;
        if (linedUp && p.z > mouthZ - 1 && p.z < mouthZ + 1.5 && b.along(vehicle) > 0.2) {
          loaded.set(vehicle, 0);
          continue;
        }
        // Not lined up: shouldered aside, towards the open lane.
        const reach = R + 1;
        if (p.z < 0 || p.z > exitZ + 0.6 || Math.abs(dx) > reach || (linedUp && p.z < mouthZ + 1.5)) continue;
        const depth = Math.min(1, Math.max(0.3, (reach + side * dx) / reach));
        const v = vehicle.velocity();
        const sideways = -side * (v.x * b.dir(1, 0, 0, push).x + v.y * push.y + v.z * push.z);
        const want = T.shove * depth - sideways;
        if (want > 0) kick(vehicle, b.dir(-side * Math.min(want, 40 * dt), 0, 0, push));
      }
    },
    update(dt) {
      time += dt;
      recoil = Math.max(0, recoil - dt * 2.5);
      barrel.scale.setScalar(1 + Math.sin(recoil * Math.PI) * 0.1);
      arrows.forEach((arrow, i) => (arrow.position.z = (time * 2 + i * 1.3) % 2.6));
    },
  };
};

/**
 * A geyser: erupts as the vehicle arrives. Roll right over the vent and the
 * column throws it high into the air; clip the edge and it only gets a lift.
 */
const geyser: Builder = (b) => {
  const T = GADGET_TUNING.geyser;
  const x = b.rng.range(-2.5, 2.5);
  const ventZ = 3;
  const vent = new THREE.Group();
  vent.position.set(x, 0, ventZ);
  b.group.add(vent);
  for (let i = 0; i < 7; i++) {
    const rock = b.mesh(new THREE.IcosahedronGeometry(b.rng.range(0.45, 0.8), 0), b.env.mat(0x8d99ae), Math.cos(i * 0.9) * 2.1, 0.15, Math.sin(i * 0.9) * 2.1, vent);
    rock.rotation.set(i, i * 2, 0);
  }
  b.mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.1, 8), b.env.mat(0x48cae4), 0, 0.06, 0, vent);
  const column = b.mesh(new THREE.CylinderGeometry(0.9, 1.5, 1, 7), b.env.mat(0xcaf0f8, 0x23606e), 0, 0, 0, vent);
  column.visible = false;
  let erupting = 0;
  let cooldown = 0;
  let spray = 0;
  const pushed = new Set<Vehicle>();
  return {
    fixedUpdate(dt, vehicles) {
      cooldown = Math.max(0, cooldown - dt);
      erupting = Math.max(0, erupting - dt);
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        const dx = Math.abs(p.x - x);
        if (erupting <= 0 && cooldown <= 0 && dx < T.reach + 0.4 && p.z > ventZ - 5 && p.z < ventZ + 2 && p.y < 4) {
          erupting = T.duration;
          cooldown = T.duration + 2.5;
          pushed.clear();
        }
        if (erupting > 0 && dx < T.reach && Math.abs(p.z - ventZ) < 2.5 && p.y > -1 && p.y < 20) {
          if (!pushed.has(vehicle)) {
            pushed.add(vehicle);
            // One big throw on the way in: full height over the vent, fading to a lift at the edge.
            const centred = dx < T.direct ? 1 : 1 - (dx - T.direct) / (T.reach - T.direct);
            const want = T.graze + (T.launch - T.graze) * (dx < T.direct ? 1 : centred * 0.4);
            const v = vehicle.velocity();
            const rising = v.x * b.up.x + v.y * b.up.y + v.z * b.up.z;
            kick(vehicle, b.dir(0, Math.max(0, want - rising), 0));
            spin(vehicle, b.dir(b.rng.range(-1, 1) * T.wobble, 0, b.rng.range(-1, 1) * T.wobble));
            b.emit(vehicle.position());
            b.env.fx.burst(b.point(x, 0.5, ventZ), { color: 0xe6fbff, count: 14, speed: 10, size: 0.7, life: 1.2, up: 1 });
          }
          kick(vehicle, b.dir(0, T.lift * dt, b.ease(vehicle, T.forward) * dt));
        }
      }
    },
    update(dt) {
      column.visible = erupting > 0;
      if (erupting <= 0) return;
      const rise = Math.min(1, (T.duration - erupting) * 5) * Math.min(1, erupting * 4);
      column.scale.set(1, 18 * rise + 0.01, 1);
      column.position.y = (18 * rise) / 2;
      spray -= dt;
      if (spray <= 0) {
        spray = 0.07;
        b.env.fx.burst(b.point(x, 17 * rise + 0.5, ventZ), { color: 0xe6fbff, count: 3, speed: 6, size: 0.5, life: 0.8, up: 0.8 });
      }
    },
  };
};

/**
 * A pinball bumper: one post standing somewhere on the track (now and then a
 * pair) that punches whatever comes within reach sideways and onward. It
 * senses rather than blocks: a solid post stops a heavy vehicle dead, or pins
 * it on a slope for good.
 */
const bumper: Builder = (b) => {
  const T = GADGET_TUNING.bumper;
  const hw = b.env.halfWidth;
  const count = b.rng.chance(0.3) ? 2 : 1;
  const first = b.rng.range(-1, 1) * (hw - 1.3);
  let clock = 0;
  const caps: Array<{ cap: THREE.Mesh; pulse: number }> = [];
  for (let i = 0; i < count; i++) {
    const z = b.placement.z + 1.5 + i * 2.6;
    // A second post stands off to one side of the first, leaving the rest of the track open.
    const px = i === 0 ? first : first + (first > 0 ? -1 : 1) * b.rng.range(2.4, 3.2);
    const at = b.local({ x: px, y: b.env.profile.heightAt(z), z }, new THREE.Vector3());
    const collider = b.env.ctx.physics.world.createCollider(
      RAPIER.ColliderDesc.cylinder(1, 1.5).setTranslation(at.x, at.y + 1, at.z).setSensor(true),
      b.body,
    );
    b.mesh(new THREE.CylinderGeometry(0.8, 0.9, 1.1, 10), b.env.mat(0xf1f2f6), at.x, at.y + 0.55, at.z);
    b.mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.2, 10), b.env.mat(0xffd23f, 0x6b5200), at.x, at.y + 0.7, at.z);
    const entry = { cap: b.mesh(new THREE.CylinderGeometry(0.6, 1.05, 0.45, 10), b.env.mat(0xe84545), at.x, at.y + 1.32, at.z), pulse: 0 };
    caps.push(entry);
    let lastHit = -1;
    b.offs.push(
      b.env.ctx.physics.onCollision(collider, (other, started) => {
        const tag = other.parent()?.userData as BodyTag | undefined;
        if (!started || tag?.kind !== 'vehicle' || clock - lastHit < 0.3) return;
        lastHit = clock;
        const { vehicle } = tag;
        const p = b.local(vehicle.position(), scratch);
        const away = Math.abs(p.x - at.x) > 0.15 ? Math.sign(p.x - at.x) : -Math.sign(at.x || 1);
        kick(vehicle, b.dir(away * T.side, T.up, Math.max(b.ease(vehicle, T.forward), T.minSpeed - b.along(vehicle))));
        spin(vehicle, b.dir(0, away * 3, 0));
        b.emit(vehicle.position());
        b.env.fx.burst(b.point(at.x, at.y + 1, at.z), { color: 0xffd23f, count: 5, speed: 7, size: 0.3 });
        entry.pulse = 1;
      }),
    );
  }
  return {
    fixedUpdate(dt) {
      clock += dt;
    },
    update(dt) {
      for (const entry of caps) {
        entry.pulse = Math.max(0, entry.pulse - dt * 4);
        entry.cap.scale.setScalar(1 + entry.pulse * 0.5);
      }
    },
  };
};

/**
 * A log lying half sunk across one lane. It is really there for the wheels
 * (a tall, sharp lump in the road, see log.ts) but has no collider: a vehicle
 * that hits it with one side thumps over, trips and twists, and rolls on.
 */
const log: Builder = (b) => {
  const shape = logShape(b.placement, b.env.halfWidth);
  const at = b.local({ x: shape.x, y: b.env.profile.heightAt(shape.z), z: shape.z }, new THREE.Vector3());
  const radius = shape.height * 1.25;
  const wood = new THREE.Group();
  // Drawn standing a little proud of the lump the wheels feel, so it reads as a log from the camera.
  wood.position.set(at.x, at.y + shape.height * 0.55, at.z);
  wood.rotation.y = shape.yaw;
  b.group.add(wood);
  const lie = (mesh: THREE.Mesh): THREE.Mesh => ((mesh.rotation.z = Math.PI / 2), mesh);
  lie(b.mesh(new THREE.CylinderGeometry(radius, radius * 1.08, shape.length, 7), b.env.mat(0x7a4a24), 0, 0, 0, wood));
  for (const end of [-1, 1]) lie(b.mesh(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.04, 7), b.env.mat(0xd9a066), (end * shape.length) / 2, 0, 0, wood));
  // A broken-off branch stub, for character.
  b.mesh(new THREE.CylinderGeometry(radius * 0.3, radius * 0.22, 0.45, 5), b.env.mat(0x6b3f1d), shape.length * 0.2, radius * 0.9, 0, wood);
  const enter = entering();
  return {
    fixedUpdate(_dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (enter(vehicle, Math.abs(p.x - at.x) < shape.length / 2 + 0.8 && Math.abs(p.z - at.z) < 1 && p.y < 2.5)) b.emit(vehicle.position());
      }
    },
  };
};

/**
 * An oil spill or a sheet of ice. While the vehicle is on it, it is pushed
 * along its own direction of travel just hard enough to cancel the track's
 * grip, so it glides without slowing; it also gets a shove and a spin-out.
 * (Done as a push, not as a slippery sheet: a sheet lying on the track
 * leaves an edge that wrecks catch on.)
 */
const slick: Builder = (b) => {
  const T = GADGET_TUNING.slick;
  const length = b.placement.length;
  const width = b.env.halfWidth * 2;
  const ice = b.rng.chance(0.5);
  const glossy = b.own(new THREE.MeshStandardMaterial({ color: ice ? 0xbfe9ff : 0x1d1a2b, flatShading: true, roughness: 0.15, metalness: ice ? 0.1 : 0.6 }));
  b.mesh(new THREE.BoxGeometry(width - 0.6, 0.05, length), glossy, 0, 0.03, length / 2);
  for (let i = 0; i < 9; i++) {
    const blob = b.mesh(new THREE.CylinderGeometry(1, 1, 0.03, ice ? 5 : 8), b.env.mat(ice ? 0xffffff : 0x3a2f5b), b.rng.range(-width / 2 + 1.4, width / 2 - 1.4), 0.065, b.rng.range(1.5, length - 1.5));
    blob.scale.set(b.rng.range(0.5, 1.2), 1, b.rng.range(0.5, 1.4));
    blob.rotation.y = b.rng.range(0, 3);
  }
  const enter = entering();
  const glide = new THREE.Vector3();
  return {
    fixedUpdate(dt, vehicles) {
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        const inside = p.z > 0 && p.z < length && p.y > -1 && p.y < 1.5;
        if (enter(vehicle, inside)) {
          kick(vehicle, b.dir(0, 0, b.ease(vehicle, T.push)));
          spin(vehicle, b.dir(0, (b.rng.chance() ? 1 : -1) * b.rng.range(0.5, 1) * T.spin, 0));
          b.emit(vehicle.position());
        }
        if (!inside || vehicle.isAirborne()) continue;
        const v = vehicle.velocity();
        glide.set(v.x, v.y, v.z);
        if (glide.lengthSq() > 0.25) kick(vehicle, glide.normalize().multiplyScalar(T.glide * dt));
      }
    },
  };
};

/**
 * A small slingshot: a band strung between two posts across one lane. A vehicle
 * that runs into it is caught and the band stretches like a real elastic,
 * soaking up all the speed it came in with until it stands still. At full
 * stretch the game drops into slow motion (`time:slowmo`) and the band lets
 * go, flinging the vehicle high into the air back up the track, the way it
 * came, often onto whatever it already passed. The band snaps as it fires, so
 * the vehicle rolls back down through the bare posts and a run cannot loop.
 * `gadget:catch` is sent when the band grabs (the camera and audio wind up on
 * it); `gadget:trigger` when it fires.
 */
const slingshot: Builder = (b) => {
  const T = GADGET_TUNING.slingshot;
  const hw = b.env.halfWidth;
  const half = T.width / 2;
  const x = b.rng.range(-(hw - half - 0.6), hw - half - 0.6);
  const bandY = 0.8;
  const bandZ = 1;
  const postTop = 2.3;
  for (const side of [-1, 1]) {
    const post = b.mesh(new THREE.CylinderGeometry(0.2, 0.32, postTop, 7), b.env.mat(0x8d5524), x + side * half, postTop / 2, bandZ);
    post.rotation.z = -side * 0.12;
    b.mesh(new THREE.IcosahedronGeometry(0.34, 0), b.env.mat(0xffd23f), x + side * (half + 0.14), postTop + 0.1, bandZ);
  }
  const rubber = b.env.mat(0xe84545);
  // Each half of the band runs from its post to its own end; they meet in the pouch until the band snaps.
  const bands = [-1, 1].map((side) => ({
    side,
    mesh: b.mesh(new THREE.BoxGeometry(0.16, 0.3, 1), rubber),
    end: new THREE.Vector3(x, bandY, bandZ),
  }));
  const pouch = b.mesh(new THREE.BoxGeometry(0.7, 0.5, 0.25), b.env.mat(0x5a3a22));
  const rest = new THREE.Vector3(x, bandY, bandZ);
  const from = new THREE.Vector3();
  const span = new THREE.Vector3();
  const target = new THREE.Vector3();
  const layBands = (): void => {
    for (const { side, mesh, end } of bands) {
      from.set(x + side * half, bandY, bandZ);
      span.copy(end).sub(from);
      mesh.position.copy(from).addScaledVector(span, 0.5);
      mesh.scale.z = Math.max(0.01, span.length());
      // Thins as it stretches, like rubber.
      const thin = 1 / Math.sqrt(Math.max(1, span.length() / half));
      mesh.scale.x = mesh.scale.y = thin;
      mesh.quaternion.setFromUnitVectors(Z_AXIS, span.normalize());
    }
  };
  layBands();
  pouch.position.copy(rest);

  /** Spring rate (1/s²) that brings any vehicle to a stop in `T.stop` seconds. */
  const omega = Math.PI / (2 * T.stop);
  const k = omega * omega;
  let held: { vehicle: Vehicle; time: number; speed: number; slowed: boolean } | null = null;
  let spent = false;
  /** Seconds since the band snapped, for the halves whipping back. */
  let since = 0;
  const catchPoint = new THREE.Vector3();

  const fire = (vehicle: Vehicle, arrival: number): void => {
    const speed = b.along(vehicle);
    const back = Math.min(T.max, T.back + arrival * T.keep);
    // Back up the track and high into the air, whatever is left of the old speed replaced.
    const v = vehicle.velocity();
    const upNow = v.x * b.up.x + v.y * b.up.y + v.z * b.up.z;
    kick(vehicle, b.dir(0, Math.max(0, T.up - upNow), -speed - back));
    // A lazy backward somersault for the camera.
    spin(vehicle, b.dir(b.rng.range(-1, 1) * T.flip, b.rng.range(-0.5, 0.5), 0));
    b.emit(vehicle.position());
    b.env.fx.burst(b.point(x, bandY, bandZ), { color: 0xe84545, count: 10, speed: 9, size: 0.35 });
    held = null;
    spent = true;
  };

  return {
    fixedUpdate(dt, vehicles) {
      if (spent) return;
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        if (!held) {
          const speed = b.along(vehicle);
          if (speed > 0.5 && Math.abs(p.x - x) < half && p.z > bandZ - 0.5 && p.z < bandZ + 2.5 && p.y > -1 && p.y < 2.5) {
            held = { vehicle, time: 0, speed, slowed: false };
            b.env.ctx.bus.emit('gadget:catch', { kind: 'slingshot', position: b.point(x, bandY, bandZ, catchPoint), seconds: T.stop });
          }
          continue;
        }
        if (held.vehicle !== vehicle) continue;
        held.time += dt;
        const stretch = Math.max(0, p.z - bandZ);
        const speed = b.along(vehicle);
        // Nearly at full stretch: time slows right down for the release.
        if (!held.slowed && (speed < held.speed * T.slowAt || held.time > T.stop * 0.8)) {
          held.slowed = true;
          b.env.ctx.bus.emit('time:slowmo', { scale: T.slowmo, seconds: T.slowFor });
        }
        if (speed > 0 && held.time < T.maxHold) {
          // The elastic pulls back harder the further it is stretched, and steers the vehicle into the pouch.
          kick(vehicle, b.dir((x - p.x) * T.centre * dt, 0, -k * stretch * dt));
          continue;
        }
        fire(vehicle, held.speed);
        return;
      }
    },
    update(dt) {
      if (!spent) {
        if (held) {
          const p = b.local(held.vehicle.renderPosition?.() ?? held.vehicle.position(), target);
          target.set(p.x, Math.max(0.35, Math.min(bandY + 1, p.y)), Math.max(bandZ, p.z + 0.4));
        } else target.copy(rest);
        const blend = 1 - Math.exp(-dt * (held ? 30 : 14));
        for (const band of bands) band.end.lerp(target, blend);
        pouch.position.copy(bands[0]!.end);
      } else {
        since += dt;
        // The two halves whip back past their posts, then hang limp from them.
        for (const { side, end } of bands) {
          if (since < 0.3) end.lerp(target.set(x + side * half * 0.3, bandY + 1.2, bandZ - 3), 1 - Math.exp(-dt * 18));
          else end.lerp(target.set(x + side * (half - 0.15), 0.15, bandZ + 0.1), 1 - Math.exp(-dt * 5));
        }
        pouch.position.lerp(target.set(x, 0.12, bandZ + 0.6), 1 - Math.exp(-dt * 6));
      }
      layBands();
    },
  };
};

/** A row of propane barrels: touch one and the whole chain goes off down the track, each blast shoving the vehicle on. */
const barrel: Builder = (b) => {
  const T = GADGET_TUNING.barrel;
  const count = b.rng.int(4, 6);
  const side = b.rng.chance() ? 1 : -1;
  let clock = 0;
  let lit = false;
  const barrels = Array.from({ length: count }, (_, i) => {
    const z = b.placement.z + 2 + i * 5.2;
    const at = b.local({ x: (i % 2 ? side : -side) * b.rng.range(1.2, 3.4), y: b.env.profile.heightAt(z), z }, new THREE.Vector3());
    const tank = new THREE.Group();
    tank.position.copy(at);
    b.group.add(tank);
    b.mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.3, 8), b.env.mat(i % 2 ? 0xf1f2f6 : 0xe84545), 0, 0.75, 0, tank);
    b.mesh(new THREE.IcosahedronGeometry(0.6, 0), b.env.mat(i % 2 ? 0xf1f2f6 : 0xe84545), 0, 1.4, 0, tank);
    b.mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.25, 8), b.env.mat(0xffd23f), 0, 0.8, 0, tank);
    b.mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 6), b.env.mat(0x2f3542), 0, 2.05, 0, tank);
    return { at, tank, time: Infinity, gone: false };
  });
  const offset = new THREE.Vector3();
  return {
    fixedUpdate(dt, vehicles) {
      clock += dt;
      if (!lit) {
        for (const vehicle of vehicles) {
          const p = b.local(vehicle.position(), scratch);
          const first = barrels.findIndex(({ at }) => Math.abs(p.x - at.x) < 2.6 && Math.abs(p.z - at.z) < 2.6 && p.y - at.y > -1 && p.y - at.y < 3);
          if (first < 0) continue;
          lit = true;
          barrels.forEach((entry, i) => (entry.time = clock + Math.abs(i - first) * T.fuse));
          break;
        }
        if (!lit) return;
      }
      for (const entry of barrels) {
        if (entry.gone || entry.time > clock) continue;
        entry.gone = true;
        entry.tank.visible = false;
        const where = b.point(entry.at.x, entry.at.y + 0.8, entry.at.z);
        b.env.fx.burst(where, { color: 0xff7b00, count: 9, speed: 11, size: 0.8 });
        b.env.fx.burst(where, { color: 0x666666, count: 5, speed: 4, size: 1, life: 1.2, up: 1.2 });
        let reported = false;
        for (const vehicle of vehicles) {
          const p = b.local(vehicle.position(), scratch);
          const distance = offset.copy(p).sub(entry.at).length();
          if (distance > T.radius) continue;
          const power = 1 - (0.5 * distance) / T.radius;
          kick(vehicle, b.dir(-Math.sign(entry.at.x) * 0.8 * power, T.up * power, b.ease(vehicle, T.forward) * power));
          spin(vehicle, b.dir(b.rng.range(-1, 1) * T.spin, b.rng.range(-1, 1) * T.spin, b.rng.range(-1, 1) * T.spin));
          b.emit(vehicle.position());
          reported = true;
        }
        if (!reported) b.emit({ x: where.x, y: where.y, z: where.z });
      }
    },
  };
};

const BUILDERS: Record<GadgetType, Builder> = { booster, ramp, bump, dynamite, conveyor, trampoline, fan, cannon, geyser, bumper, log, slick, slingshot, barrel };

export function buildGadget(env: GadgetEnv, placement: Placement): Gadget {
  const base = createBase(env, placement);
  // Looked up here, not when the file loads: obstacles.ts and this file import each other.
  const crossings: Record<CrossingType, Builder> = { pets, trolls };
  const builder =
    placement.kind === 'roadwork'
      ? roadwork
      : placement.kind in BUILDERS
        ? BUILDERS[placement.kind as GadgetType]
        : placement.kind in crossings
          ? crossings[placement.kind as CrossingType]
          : OBSTACLES[placement.kind as keyof typeof OBSTACLES];
  const behaviour = builder(base) ?? {};
  return { placement, ...behaviour, dispose: () => base.dispose() };
}
