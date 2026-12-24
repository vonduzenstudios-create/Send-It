/**
 * Pets loose on the track: a dog, a cat, a duck with her ducklings or a
 * tortoise, pottering back and forth across the road.
 *
 * Each animal is a real rigid body (in the props' collision group, so the
 * wheels roll past it and the frame, hubs and junk hit it), walked about by
 * setting its velocity every step. When a vehicle comes at one it freezes
 * and stares, then maybe leaps out of the way (cats usually do, tortoises
 * never). One that is hit is simply let go: it tumbles off with whatever
 * the collision gave it, picks itself up, sees stars for a moment and runs
 * off the track. Nobody gets hurt; the vehicle loses the momentum it handed
 * over, which for a tortoise is quite a lot.
 *
 * The look of each animal (pet-art.ts) goes through `ctx.assets.visual`: name a model in
 * `PET_MODELS` to replace the code-drawn one (the legs then stop swinging,
 * the walk still bobs).
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { BodyTag, Vehicle } from '../core/contracts';
import { PROP_GROUPS } from '../core/physics';
import type { Rng } from '../core/rng';
import type { Base, Builder, GadgetEnv } from './gadgets';
import { drawCat, drawDog, drawDuck, drawTortoise, type Rig } from './pet-art';

export type PetKind = 'dog' | 'cat' | 'duck' | 'duckling' | 'tortoise';

/** A model from `public/models` for each animal (for example `'pets/dog'`), or null to draw it in code. */
export const PET_MODELS: Record<PetKind, string | null> = {
  dog: null,
  cat: null,
  duck: null,
  duckling: null,
  tortoise: null,
};

interface SpeciesSpec {
  /** Kilograms: what a vehicle has to shove. */
  mass: number;
  /** Half size of the collider box; its base is on the ground. */
  half: [number, number, number];
  /** Walking and running speed, m/s. */
  walk: number;
  run: number;
  /** Chance it gets out of the way of a vehicle coming straight at it. */
  dodge: number;
  /** Leap: sideways and upward speed, m/s. */
  leap: [number, number];
  /** Smash points for bowling it over, and what the HUD shouts. */
  points: number;
  shout: string;
  fur: number;
  /** Seconds of seeing stars after a tumble. */
  dazed: number;
}

export const PET_TUNING = {
  species: {
    dog: { mass: 22, half: [0.17, 0.3, 0.42], walk: 1.6, run: 5.5, dodge: 0.35, leap: [4.5, 3.5], points: 20, shout: 'WOOF!', fur: 0xc98b4a, dazed: 1.4 },
    cat: { mass: 4.5, half: [0.11, 0.23, 0.26], walk: 0.9, run: 6, dodge: 0.7, leap: [3.5, 5.5], points: 30, shout: 'MEOW!', fur: 0x3b3b46, dazed: 0.3 },
    duck: { mass: 1.6, half: [0.13, 0.2, 0.2], walk: 0.7, run: 2.2, dodge: 0.3, leap: [2, 4], points: 15, shout: 'QUACK!', fur: 0xf7f3e8, dazed: 1 },
    duckling: { mass: 0.3, half: [0.07, 0.1, 0.09], walk: 0.7, run: 2.4, dodge: 0.2, leap: [1.5, 2.5], points: 5, shout: 'PEEP!', fur: 0xffd23f, dazed: 0.8 },
    tortoise: { mass: 35, half: [0.3, 0.17, 0.4], walk: 0.25, run: 0.45, dodge: 0, leap: [0, 0], points: 40, shout: 'BONK!', fur: 0x6b8f3a, dazed: 2.5 },
  } satisfies Record<PetKind, SpeciesSpec>,
  /** How often each kind of crossing turns up. */
  weights: { dog: 3, cat: 3, ducks: 2, tortoise: 1 },
  /** A walking animal counts as hit once its speed is knocked this far (m/s) off what it was walking at. */
  hitAt: 1.5,
  /** Extra spin on a hit, rad/s, so a tumble looks like a tumble. */
  tumbleSpin: 7,
  /** It notices a vehicle this many seconds away, and decides whether to leap this many seconds away. */
  noticeAt: 1.6,
  leapAt: 0.32,
  /** A dog that was missed chases after the vehicle this often. */
  chase: 0.5,
  /** How far up and down the track they wander from their spot, metres. */
  roam: 2.5,
};

const S = PET_TUNING.species;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

// ---------------------------------------------------------------- drawing

/**
 * An animal's look. Its colours come from `rng`, which also times its first
 * steps, so keep the number of draws here as it is; anything new about its
 * looks comes from the fork.
 */
function draw(env: GadgetEnv, kind: PetKind, rng: Rng): Rig {
  const looks = rng.fork('looks');
  switch (kind) {
    case 'dog': {
      const fur = rng.pick([0xd0914f, 0x8f5c2e, 0xecd9b2, 0x3a3432]);
      return drawDog(env, fur, rng.pick([0xfbf6ea, 0x5a3a1e, 0x1f1b1a]), looks);
    }
    case 'cat': {
      const fur = rng.pick([0x43434f, 0xf59a42, 0xdcdcd4, 0x94887a]);
      return drawCat(env, fur, fur === 0xdcdcd4 ? 0xfbf6ea : rng.pick([0xfbf6ea, fur]), looks);
    }
    case 'tortoise':
      return drawTortoise(env, rng.pick([0x6f9a3c, 0x8a6432, 0x9aa53e]));
    default:
      return drawDuck(env, kind === 'duckling', looks);
  }
}

// ---------------------------------------------------------------- one animal

type Mood = 'wander' | 'pause' | 'stare' | 'leap' | 'chase' | 'tumble' | 'getup' | 'dazed' | 'flee' | 'gone';

interface Pet {
  kind: PetKind;
  spec: SpeciesSpec;
  body: RAPIER.RigidBody;
  visual: THREE.Group;
  rig: Rig;
  mood: Mood;
  timer: number;
  yaw: number;
  speed: number;
  target: THREE.Vector2;
  /** For ducklings: who it follows. */
  leader: Pet | null;
  /** What it was told to move at last step, to spot being hit. */
  wanted: THREE.Vector3;
  driving: boolean;
  scored: boolean;
  /** Pose before the last physics step, to draw between steps. */
  before: THREE.Vector3;
  beforeQ: THREE.Quaternion;
  gait: number;
  /** The vehicle it is watching or chasing. */
  watching: Vehicle | null;
  decided: Set<Vehicle>;
  /** Seconds it has been walking into something without getting anywhere. */
  stuck: number;
  fade: number;
  blink: number;
  rise: THREE.Quaternion;
}

function heightOf(b: Base, z: number): number {
  return b.env.profile.heightAt(z);
}

/** The pose of something standing on the road at (x, z) facing `yaw`. */
function standing(b: Base, z: number, yaw: number, out: THREE.Quaternion): THREE.Quaternion {
  const tilt = _q2.setFromAxisAngle(X_AXIS, Math.atan(b.env.profile.gradeAt(z)));
  return out.copy(tilt).multiply(_q.setFromAxisAngle(Y_AXIS, yaw));
}

function makePet(b: Base, kind: PetKind, x: number, z: number, yaw: number, group: THREE.Group): Pet {
  const spec: SpeciesSpec = S[kind];
  const { world } = b.env.ctx.physics;
  const y = heightOf(b, z) + 0.03;
  const rotation = standing(b, z, yaw, new THREE.Quaternion());
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(rotation)
      .setLinearDamping(0.1)
      .setAngularDamping(0.6)
      .setCanSleep(false)
      .setCcdEnabled(spec.mass > 3),
  );
  body.userData = { kind: 'prop', prop: 'pet' } satisfies BodyTag;
  const [hx, hy, hz] = spec.half;
  world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(hx * 0.8, hy * 0.8, hz * 0.8, Math.min(hx, hy, hz) * 0.2)
      .setTranslation(0, hy, 0)
      .setMass(spec.mass)
      .setFriction(0.5)
      .setRestitution(0.35)
      .setCollisionGroups(PROP_GROUPS),
    body,
  );
  body.lockRotations(true, true);
  const rng = b.rng.fork(`pet-${kind}-${x.toFixed(2)}`);
  const rig = draw(b.env, kind, rng);
  const box = new THREE.Box3().setFromObject(rig.root);
  const size = box.getSize(new THREE.Vector3());
  const visual = b.env.ctx.assets.visual(PET_MODELS[kind], () => rig.root, { size: [size.x, size.y, size.z], anchor: 'bottom' });
  group.add(visual);
  const pet: Pet = {
    kind,
    spec,
    body,
    visual,
    rig,
    mood: 'pause',
    timer: rng.range(0, 1.2),
    yaw,
    speed: 0,
    target: new THREE.Vector2(x, z),
    leader: null,
    wanted: new THREE.Vector3(),
    driving: true,
    scored: false,
    before: new THREE.Vector3(x, y, z),
    beforeQ: rotation.clone(),
    gait: rng.range(0, 6),
    watching: null,
    decided: new Set(),
    stuck: 0,
    fade: 1,
    blink: Math.abs(x * 7.3) % 3,
    rise: new THREE.Quaternion(),
  };
  return pet;
}

// ---------------------------------------------------------------- the crossing

/** A few animals wandering across the road. */
export const pets: Builder = (b) => {
  const T = PET_TUNING;
  const { halfWidth } = b.env;
  const { world } = b.env.ctx.physics;
  const group = new THREE.Group();
  group.name = 'pets';
  b.env.root.add(group);
  const edge = halfWidth - 0.6;
  const zc = b.placement.z + b.placement.length / 2;
  const roll = b.rng.next() * (T.weights.dog + T.weights.cat + T.weights.ducks + T.weights.tortoise);
  const which = roll < T.weights.dog ? 'dog' : roll < T.weights.dog + T.weights.cat ? 'cat' : roll < T.weights.dog + T.weights.cat + T.weights.ducks ? 'ducks' : 'tortoise';
  const side = b.rng.chance() ? 1 : -1;
  const list: Pet[] = [];
  if (which === 'ducks') {
    // Mother duck leads a line of ducklings from one side of the road to the other.
    const x0 = side * b.rng.range(edge * 0.4, edge);
    const mother = makePet(b, 'duck', x0, zc, side > 0 ? -Math.PI / 2 : Math.PI / 2, group);
    list.push(mother);
    let leader = mother;
    for (let i = 0, n = b.rng.int(3, 5); i < n; i++) {
      const baby = makePet(b, 'duckling', x0 + side * 0.38 * (i + 1), zc + b.rng.range(-0.05, 0.05), mother.yaw, group);
      baby.leader = leader;
      leader = baby;
      list.push(baby);
    }
  } else {
    const count = which === 'dog' && b.rng.chance(0.3) ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const x = b.rng.range(-edge, edge);
      list.push(makePet(b, which, x, zc + b.rng.range(-1.5, 1.5), b.rng.range(0, Math.PI * 2), group));
    }
  }

  /** Somewhere new to potter to: mostly across the road and back. */
  const nextTarget = (pet: Pet): void => {
    const p = pet.body.translation();
    const across = -Math.sign(p.x || side) * b.rng.range(0.3, 1) * edge;
    pet.target.set(across, zc + b.rng.range(-T.roam, T.roam));
  };
  for (const pet of list) if (!pet.leader) nextTarget(pet);

  const drive = (pet: Pet, vx: number, vz: number, dt: number): void => {
    const p = pet.body.translation();
    const wantY = heightOf(b, p.z) + 0.03;
    const vy = Math.max(-6, Math.min(6, ((wantY - p.y) / dt) * 0.5));
    pet.wanted.set(vx, vy, vz);
    pet.body.setLinvel(pet.wanted, true);
    pet.body.setRotation(standing(b, p.z, pet.yaw, _q), true);
    pet.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    pet.driving = true;
  };

  /** Turn towards `heading` and walk at up to `speed`. */
  const walk = (pet: Pet, heading: number, speed: number, dt: number, turnRate = 5): void => {
    let d = heading - pet.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    pet.yaw += Math.max(-turnRate * dt, Math.min(turnRate * dt, d));
    const facing = Math.max(0, Math.cos(d));
    pet.speed += (speed * facing - pet.speed) * Math.min(1, dt * 6);
    drive(pet, Math.sin(pet.yaw) * pet.speed, Math.cos(pet.yaw) * pet.speed, dt);
  };

  const letGo = (pet: Pet, mood: Mood): void => {
    pet.mood = mood;
    pet.driving = false;
    pet.timer = 0;
  };

  const bonk = (pet: Pet): void => {
    letGo(pet, 'tumble');
    pet.body.lockRotations(false, true);
    const r = b.rng;
    const w = pet.body.angvel();
    pet.body.setAngvel({ x: w.x + r.range(-1, 1) * T.tumbleSpin, y: w.y + r.range(-1, 1) * T.tumbleSpin, z: w.z + r.range(-1, 1) * T.tumbleSpin }, true);
    const p = pet.body.translation();
    b.env.fx.burst(_v.set(p.x, p.y + pet.spec.half[1], p.z), { color: pet.kind === 'tortoise' ? 0xd9c27a : pet.spec.fur, count: 6, speed: 4, size: 0.22, life: 0.6, up: 1 });
    if (!pet.scored) {
      pet.scored = true;
      b.env.props.score('pet', pet.spec.points, p, pet.kind === 'tortoise' ? 'ceramic' : 'soft', pet.spec.shout);
    }
  };

  const nearestThreat = (pet: Pet, vehicles: readonly Vehicle[]): { vehicle: Vehicle; eta: number; offset: number } | null => {
    const p = pet.body.translation();
    let best: { vehicle: Vehicle; eta: number; offset: number } | null = null;
    for (const vehicle of vehicles) {
      const q = vehicle.position();
      const v = vehicle.velocity();
      const dz = p.z - q.z;
      if (dz < -1 || v.z < 1) continue;
      const eta = Math.max(0, dz - 1) / v.z;
      const offset = p.x - (q.x + v.x * eta);
      if (Math.abs(q.y - p.y) > 4) continue;
      if (!best || eta < best.eta) best = { vehicle, eta, offset };
    }
    return best;
  };

  const removed = new Set<Pet>();
  const removeBody = (pet: Pet): void => {
    if (removed.has(pet)) return;
    removed.add(pet);
    world.removeRigidBody(pet.body);
  };
  // Freed with the gadget.
  b.offs.push(() => {
    for (const pet of list) removeBody(pet);
    b.env.root.remove(group);
  });

  return {
    fixedUpdate(dt, vehicles) {
      for (const pet of list) {
        if (pet.mood === 'gone') continue;
        const { body, spec } = pet;
        const p = body.translation();
        pet.before.set(p.x, p.y, p.z);
        const r = body.rotation();
        pet.beforeQ.set(r.x, r.y, r.z, r.w);
        if (!Number.isFinite(p.y) || p.y < heightOf(b, p.z) - 30) {
          pet.mood = 'gone';
          continue;
        }
        pet.timer += dt;
        // Hit while it was being walked: let physics have it.
        if (pet.driving) {
          const v = body.linvel();
          if (_v.set(v.x, v.y, v.z).sub(pet.wanted).length() > T.hitAt + 9.81 * dt) {
            bonk(pet);
            continue;
          }
          // Walking into something (a parked vehicle, a wreck): give up and go another way, never shove it along.
          const want = Math.hypot(pet.wanted.x, pet.wanted.z);
          pet.stuck = want > 0.15 && Math.hypot(v.x, v.z) < want * 0.5 ? pet.stuck + dt : 0;
          if (pet.stuck > 0.25) {
            pet.stuck = 0;
            pet.speed = 0;
            pet.yaw += Math.PI;
            pet.mood = pet.mood === 'flee' ? 'flee' : 'pause';
            pet.timer = -0.5;
            if (pet.mood === 'pause' && !pet.leader) nextTarget(pet);
          }
        }
        const threat = pet.mood === 'tumble' || pet.mood === 'leap' ? null : nearestThreat(pet, vehicles);
        if (threat && threat.eta < T.noticeAt && Math.abs(threat.offset) < 3 && (pet.mood === 'wander' || pet.mood === 'pause')) {
          pet.mood = 'stare';
          pet.watching = threat.vehicle;
          pet.timer = 0;
        }
        if (threat && threat.eta < T.leapAt && !pet.decided.has(threat.vehicle) && pet.mood !== 'tumble') {
          pet.decided.add(threat.vehicle);
          if (Math.abs(threat.offset) < 1.6 && b.rng.chance(spec.dodge)) {
            // Out of the way: a leap to the side it is already on.
            const away = Math.sign(threat.offset) || (p.x > 0 ? 1 : -1);
            const dir = Math.abs(p.x + away * 1.5) > halfWidth - 0.3 ? -away : away;
            letGo(pet, 'leap');
            pet.wanted.set(dir * spec.leap[0], spec.leap[1], 0);
            body.setLinvel(pet.wanted, true);
            pet.driving = false;
            pet.yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
            continue;
          }
        }
        switch (pet.mood) {
          case 'pause':
            drive(pet, 0, 0, dt);
            pet.speed = 0;
            if (pet.timer > 0.6 && !pet.leader) {
              pet.mood = 'wander';
              pet.timer = 0;
              nextTarget(pet);
            } else if (pet.leader && pet.leader.mood === 'wander') pet.mood = 'wander';
            break;
          case 'wander': {
            if (pet.leader) {
              // Follow the one in front, a little behind it.
              const l = pet.leader.body.translation();
              const back = 0.32;
              const tx = l.x - Math.sin(pet.leader.yaw) * back;
              const tz = l.z - Math.cos(pet.leader.yaw) * back;
              const dx = tx - p.x;
              const dz = tz - p.z;
              const far = Math.hypot(dx, dz);
              const leaderGone = pet.leader.mood === 'gone' || pet.leader.mood === 'flee' || pet.leader.mood === 'tumble' || pet.leader.mood === 'dazed';
              if (leaderGone) {
                pet.mood = 'flee';
                pet.timer = 0;
                break;
              }
              walk(pet, far > 0.05 ? Math.atan2(dx, dz) : pet.yaw, Math.min(spec.run, far * 3), dt, 8);
              if (pet.leader.mood === 'pause' || pet.leader.mood === 'stare') pet.mood = 'pause';
              break;
            }
            const dx = pet.target.x - p.x;
            const dz = pet.target.y - p.z;
            if (Math.hypot(dx, dz) < 0.3) {
              pet.mood = 'pause';
              pet.timer = -b.rng.range(0, pet.kind === 'tortoise' ? 0.5 : 1.8);
              break;
            }
            walk(pet, Math.atan2(dx, dz), spec.walk, dt, pet.kind === 'tortoise' ? 0.8 : 4);
            break;
          }
          case 'stare': {
            // Frozen to the spot, turning to face the thing coming at it.
            const q = pet.watching?.position();
            if (q) walk(pet, Math.atan2(q.x - p.x, q.z - p.z), 0, dt, 6);
            if (!threat || threat.eta > T.noticeAt * 1.5 || (q && q.z > p.z + 2)) {
              const missed = pet.watching;
              pet.timer = 0;
              if (pet.kind === 'dog' && missed && q && q.z > p.z && b.rng.chance(T.chase)) pet.mood = 'chase';
              else pet.mood = pet.leader ? 'wander' : 'pause';
            }
            break;
          }
          case 'chase': {
            // Barking after the vehicle that nearly got it, then giving up.
            const q = pet.watching?.position();
            if (!q || pet.timer > 2.6) {
              pet.mood = 'flee';
              pet.timer = 0;
              break;
            }
            const gap = Math.hypot(q.x - p.x, q.z - p.z);
            walk(pet, Math.atan2(Math.max(-edge, Math.min(edge, q.x)) - p.x, q.z - p.z), gap < 3 ? 0 : spec.run * 1.2, dt, 6);
            break;
          }
          case 'leap': {
            const v = body.linvel();
            const ground = heightOf(b, p.z) + 0.03;
            if (pet.timer > 0.15 && v.y <= 0.5 && p.y <= ground + 0.08) {
              pet.mood = 'flee';
              pet.timer = 0;
              drive(pet, v.x * 0.5, 0, dt);
            }
            break;
          }
          case 'tumble': {
            const v = body.linvel();
            const ground = heightOf(b, p.z);
            const slow = Math.hypot(v.x, v.y, v.z) < 0.8;
            if ((slow && pet.timer > 0.5) || (pet.timer > 3 && p.y < ground + 0.8)) {
              // Picks itself up.
              pet.mood = 'getup';
              pet.timer = 0;
              const rr = body.rotation();
              pet.rise.set(rr.x, rr.y, rr.z, rr.w);
              const nose = _v.set(0, 0, 1).applyQuaternion(pet.rise);
              pet.yaw = Math.atan2(nose.x, nose.z);
              body.lockRotations(true, true);
            }
            break;
          }
          case 'getup': {
            const t = Math.min(1, pet.timer / 0.45);
            const upright = standing(b, p.z, pet.yaw, new THREE.Quaternion());
            const wantY = heightOf(b, p.z) + 0.03;
            body.setRotation(_q.copy(pet.rise).slerp(upright, t), true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            body.setLinvel({ x: 0, y: ((wantY - p.y) / dt) * 0.3, z: 0 }, true);
            if (t >= 1) {
              pet.mood = 'dazed';
              pet.timer = 0;
            }
            break;
          }
          case 'dazed':
            drive(pet, 0, 0, dt);
            pet.speed = 0;
            if (pet.timer > spec.dazed) {
              pet.mood = 'flee';
              pet.timer = 0;
            }
            break;
          case 'flee': {
            // Off the road, the shortest way, and gone.
            const out = Math.sign(p.x) || side;
            walk(pet, Math.atan2(out, 0.4), spec.run, dt, 7);
            if (Math.abs(p.x) > halfWidth - 0.4 || pet.timer > 8) {
              pet.mood = 'gone';
              pet.fade = 1;
            }
            break;
          }
        }
      }
    },
    update(dt) {
      const alpha = b.env.ctx.physics.alpha;
      for (const pet of list) {
        const { visual, rig, body } = pet;
        if (pet.mood === 'gone') {
          if (pet.fade > 0) {
            // Hops over the barrier: shrinks away rather than popping.
            pet.fade -= dt * 3;
            visual.scale.setScalar(Math.max(0.001, pet.fade));
            visual.position.y += dt * 2;
            if (pet.fade <= 0) {
              visual.visible = false;
              removeBody(pet);
            }
          }
          continue;
        }
        const t = body.translation();
        const r = body.rotation();
        visual.position.copy(pet.before).lerp(_v.set(t.x, t.y, t.z), alpha);
        visual.quaternion.copy(pet.beforeQ).slerp(_q.set(r.x, r.y, r.z, r.w), alpha);
        // Legs, head, tail.
        const pace = pet.mood === 'tumble' ? 3 : pet.speed;
        pet.gait += dt * (pet.kind === 'tortoise' ? 4 : 7 + pace * 3.5) * Math.min(1, pace * 2 + (pet.mood === 'tumble' ? 1 : 0));
        const swing = pet.mood === 'tumble' ? 1.1 : Math.min(0.7, pace * 0.35);
        rig.legs.forEach((leg, i) => {
          const phase = i === 0 || i === 3 ? 0 : Math.PI;
          leg.rotation.x = Math.sin(pet.gait + phase) * swing;
        });
        const bob = Math.abs(Math.sin(pet.gait)) * Math.min(0.03, pace * 0.01);
        rig.root.position.y = bob;
        if (rig.tail) rig.tail.rotation.y = Math.sin(pet.gait * (pet.kind === 'dog' ? 2.5 : 0.6) + 1) * (pet.kind === 'dog' ? 0.6 : 0.25);
        if (rig.head) {
          rig.head.rotation.x = pet.mood === 'pause' && pet.kind !== 'tortoise' ? 0.35 + Math.sin(pet.gait * 0.5) * 0.1 : pet.mood === 'stare' ? -0.15 : 0;
          // A tortoise pulls its head in when hit.
          if (pet.kind === 'tortoise') rig.head.scale.setScalar(pet.mood === 'tumble' || pet.mood === 'getup' || pet.mood === 'dazed' ? 0.25 : 1);
        }
        if (pet.kind === 'tortoise') for (const leg of rig.legs) leg.scale.setScalar(pet.mood === 'tumble' || pet.mood === 'getup' || pet.mood === 'dazed' ? 0.2 : 1);
        // A blink now and then; eyes screwed shut in a tumble.
        pet.blink = (pet.blink + dt) % 3.4;
        if (rig.eyes) rig.eyes.scale.y = pet.mood === 'tumble' || (pet.blink < 0.12 && pet.mood !== 'stare') ? 0.12 : pet.mood === 'stare' ? 1.25 : 1;
        // Cartoon squash on a hit, and stars once it is up again.
        rig.stars.visible = pet.mood === 'dazed' && pet.kind !== 'cat';
        if (rig.stars.visible) rig.stars.rotation.y += dt * 5;
        if (pet.mood === 'stare' && pet.kind === 'cat') rig.root.scale.set(1.08, 1.18, 1);
        else rig.root.scale.set(1, 1, 1);
      }
    },
  };
};
