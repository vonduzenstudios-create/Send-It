/**
 * The walk-around: before every run the rider strolls round the vehicle on
 * the start line, as proud as anyone has ever been of anything, while the
 * camera cuts between hero angles and close-ups of the wheels. Then they
 * hop on and grab hold. The vehicle is usually an abomination; that is the
 * joke, so nothing here plays it for laughs except the pride.
 *
 * Shots (lengths in INTRO_TUNING):
 *   behold   walks in, stops, hands on hips, chest out. Low hero angle.
 *   kick     kicks a tyre. Close on the wheel.
 *   inspect  crouches to a wheel and gives it a pat. Worm's-eye view.
 *   stroll   walks the length of it. Crane shot sweeping round.
 *   wave     waves at the camera in front of it. Head-on.
 *   climb    hops on; the run camera takes back over.
 *
 * Movements come from the Quaternius clips in `clips.glb` (Walk, Idle,
 * Kick_Right, Interact, Wave); the pride (hands on hips, chest out, chin up)
 * is laid over them in code. The camera is driven through
 * `CameraRig.direct`. Looks only: nothing here touches the run.
 */
import * as THREE from 'three';
import type { CameraShot, GameContext, RunInfo } from '../core/contracts';
import { createRng } from '../core/rng';
import type { Rng } from '../core/rng';
import type { Rider } from './rider';
import { aimBone, middleJoint, twistBone } from './rig';

/** Seconds per shot. Change these to change the pace; the total is about 7 s. */
export const INTRO_TUNING = {
  behold: 1.8,
  kick: 1.3,
  inspect: 1.2,
  stroll: 1.4,
  wave: 1.1,
  climb: 0.6,
  /** Walking pace, m/s. */
  walk: 1.15,
} as const;

type ShotName = 'behold' | 'kick' | 'inspect' | 'stroll' | 'wave' | 'climb';
const ORDER: ShotName[] = ['behold', 'kick', 'inspect', 'stroll', 'wave', 'climb'];

const CAPTIONS: Record<ShotName, string[]> = {
  behold: ['Behold.', 'A masterpiece.', 'Built different.', 'Exactly as designed.', 'Peak engineering.', 'She’s a beauty.'],
  kick: ['Solid.', 'Seems fine.', 'Kicks the tyres.', 'Structurally sound. Probably.', 'Not even a wobble.'],
  inspect: ['Quality wheels.', 'Hand-picked.', 'Mint condition.', 'Barely used.', 'Top of the line.'],
  stroll: ['Look at those lines.', 'Aerodynamic.', 'Not one regret.', 'Pure craftsmanship.', 'Ahead of its time.'],
  wave: ['Nailed it.', 'Mom would be proud.', 'Ready.', 'Flawless.', 'Ten out of ten.'],
  climb: ['Here goes nothing.', 'Hold on tight.', 'Send it.'],
};

/** Every clip the intro uses, by its name in clips.glb. */
export const CLIP_NAMES = ['Walk', 'Idle', 'Kick_Right', 'Interact', 'Wave'] as const;
type ClipName = (typeof CLIP_NAMES)[number];

export function introLength(): number {
  return ORDER.reduce((sum, name) => sum + INTRO_TUNING[name], 0);
}

// ---------------------------------------------------------------- the actor

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const _right = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _hips = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _joint = new THREE.Vector3();
const _target = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const at = (object: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 => out.setFromMatrixPosition(object.matrixWorld);

interface NodePose {
  node: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

const snapshot = (model: THREE.Object3D): NodePose[] => {
  const out: NodePose[] = [];
  model.traverse((node) => {
    if (node !== model) out.push({ node, position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() });
  });
  return out;
};
const restore = (poses: NodePose[]): void => {
  for (const pose of poses) {
    pose.node.position.copy(pose.position);
    pose.node.quaternion.copy(pose.quaternion);
    pose.node.scale.copy(pose.scale);
  }
};

/** Plays clips on a rider standing on the ground, with the pride laid on top. */
export class Actor {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  /** Every node as the cling pose expects it, so the clips leave nothing behind. */
  private readonly rest: NodePose[];

  constructor(readonly rider: Rider, clips: THREE.AnimationClip[]) {
    this.rest = snapshot(rider.rig.model);
    this.mixer = new THREE.AnimationMixer(rider.rig.model);
    for (const clip of clips) {
      // Scale tracks never change on these rigs and would fight the model's own scale.
      const tracks = clip.tracks.filter((track) => !track.name.endsWith('.scale'));
      this.actions.set(clip.name, this.mixer.clipAction(new THREE.AnimationClip(clip.name, clip.duration, tracks)));
    }
  }

  /** Every clip the intro needs is there. */
  get complete(): boolean {
    return CLIP_NAMES.every((name) => this.actions.has(name));
  }

  play(name: ClipName, options: { fade?: number; once?: boolean; speed?: number } = {}): void {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset();
    next.setLoop(options.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = true;
    next.timeScale = options.speed ?? 1;
    next.play();
    const fade = options.fade ?? 0.2;
    if (this.current && fade > 0) this.current.crossFadeTo(next, fade, false);
    else this.current?.stop();
    this.current = next;
  }

  /** Puts every node back as the cling pose expects it. */
  reset(): void {
    this.mixer.stopAllAction();
    this.current = null;
    restore(this.rest);
  }

  /**
   * Stands the rider at `feet` (world) facing `yaw` (radians, 0 = +Z), plays
   * the clips on, then lays on `pride` (0..1: hands on hips, chest out, chin up).
   */
  pose(dt: number, feet: THREE.Vector3, yaw: number, pride: number, clock: number): void {
    const { rider } = this;
    const { rig, body, group } = rider;
    restore(this.rest);
    rig.reset();
    this.mixer.update(dt);
    group.matrix.identity();
    body.position.copy(feet);
    body.quaternion.setFromAxisAngle(Y, yaw);
    group.updateMatrixWorld(true);
    if (pride <= 0) return;

    const { height, shoulder } = rider.size;
    _right.copy(X).applyQuaternion(body.quaternion);
    _fwd.copy(Z).applyQuaternion(body.quaternion);
    // Chest out, chin up, and a slow satisfied nod.
    twistBone(rig.bones.chest, _right, -0.16 * pride);
    twistBone(rig.bones.neck, _right, -0.12 * pride);
    twistBone(rig.bones.head, _right, (-0.14 + 0.07 * Math.sin(clock * 5.5)) * pride);

    // Fists on hips, elbows out.
    at(rig.bones.hips, _hips);
    for (const arm of rig.arms) {
      if (!arm.end) continue;
      at(arm.upper, _a);
      at(arm.lower, _b);
      at(arm.end, _c);
      _target
        .copy(_hips)
        .addScaledVector(_right, arm.side * shoulder * 1.2)
        .addScaledVector(Y, 0.035 * height)
        .addScaledVector(_fwd, -0.015 * height);
      _target.lerp(_c, 1 - pride);
      _pole.copy(_right).multiplyScalar(arm.side).addScaledVector(_fwd, -0.7);
      middleJoint(_a, _target, _a.distanceTo(_b), _b.distanceTo(_c), _pole, _joint);
      aimBone(arm.upper, _b, _joint.sub(_a).normalize());
      at(arm.lower, _b);
      at(arm.end, _c);
      aimBone(arm.lower, _c, _joint.copy(_target).sub(_b).normalize());
    }
  }

  /** World pose of the body right now, for blending into the cling pose. */
  bodyWorld(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    this.rider.body.updateWorldMatrix(true, false);
    this.rider.body.matrixWorld.decompose(position, quaternion, _s);
  }

  takeSnapshot(): NodePose[] {
    return snapshot(this.rider.rig.model);
  }
}

// ---------------------------------------------------------------- the film

interface Wheel {
  position: THREE.Vector3;
  /** Half its size across the vehicle (tyre width). */
  halfWidth: number;
  radius: number;
}

export interface IntroHooks {
  /** Pose the rider clinging to the vehicle, as a run does. */
  cling(dt: number): void;
}

const shot = (position: THREE.Vector3, target: THREE.Vector3, fov: number, glide = 12): CameraShot => ({
  position: { x: position.x, y: position.y, z: position.z },
  target: { x: target.x, y: target.y, z: target.z },
  fov,
  glide,
});

const turnTowards = (from: number, to: number, rate: number): number => {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * Math.min(1, rate);
};
const yawOf = (dx: number, dz: number): number => Math.atan2(dx, dz);
const smooth = (k: number): number => k * k * (3 - 2 * k);

export class Intro {
  /** True once the rider is on and the camera given back. */
  done = false;
  private index = -1;
  private time = 0;
  private clock = 0;
  private yaw = 0;
  private kicked = false;
  private readonly rng: Rng;
  private readonly side: number;
  private readonly feet = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly box = new THREE.Box3();
  private readonly centre = new THREE.Vector3();
  private readonly half = new THREE.Vector3();
  private wheels: Wheel[] = [];
  private wheel: Wheel | null = null;
  private outward = 1;
  // The climb: where the body and every bone were when the hop began.
  private hop: { nodes: NodePose[]; position: THREE.Vector3; quaternion: THREE.Quaternion } | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly run: RunInfo,
    private readonly actor: Actor,
    private readonly hooks: IntroHooks,
  ) {
    this.rng = createRng(run.build.seed ^ run.trackSeed).fork('intro');
    this.side = this.rng.chance() ? 1 : -1;
  }

  start(): void {
    this.ctx.bus.emit('intro:start', { seconds: introLength() });
    this.next();
  }

  /** Cut to the end: rider on, camera back. */
  skip(): void {
    if (this.done) return;
    this.finish(true);
  }

  update(dt: number): void {
    if (this.done) return;
    if (this.run.launched || this.ctx.game.run !== this.run) {
      this.finish(true);
      return;
    }
    this.time += dt;
    this.clock += dt;
    const name = ORDER[this.index];
    if (name && this.time >= INTRO_TUNING[name]) {
      if (name === 'climb') {
        this.finish(false);
        return;
      }
      this.next();
    }
    this.act(dt);
  }

  private finish(skipped: boolean): void {
    this.done = true;
    this.actor.reset();
    this.hooks.cling(0);
    this.actor.rider.motion.reset();
    this.ctx.game.camera.direct?.(null, skipped);
    this.ctx.bus.emit('intro:end', { skipped });
  }

  private ground(z: number): number {
    return this.run.track.heightAt(z);
  }

  /** Measured again at every cut: models can arrive after the vehicle does. */
  private measure(): void {
    const object = this.run.vehicle.object;
    object.updateWorldMatrix(true, true);
    this.box.setFromObject(object);
    if (this.box.isEmpty()) {
      const p = this.run.vehicle.position();
      this.box.setFromCenterAndSize(new THREE.Vector3(p.x, p.y, p.z), new THREE.Vector3(1.4, 0.8, 2));
    }
    this.box.getCenter(this.centre);
    this.box.getSize(this.half).multiplyScalar(0.5);
    const wheels: Wheel[] = [];
    const wheelBox = new THREE.Box3();
    object.traverse((child) => {
      if (child.name !== 'wheel') return;
      wheelBox.setFromObject(child);
      if (wheelBox.isEmpty()) return;
      const size = wheelBox.getSize(new THREE.Vector3());
      wheels.push({ position: wheelBox.getCenter(new THREE.Vector3()), halfWidth: size.x / 2, radius: size.y / 2 });
    });
    if (!wheels.length) {
      // Nothing drawn as a wheel yet: use the bottom corners.
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          wheels.push({
            position: new THREE.Vector3(this.centre.x + sx * this.half.x, this.box.min.y + 0.25, this.centre.z + sz * this.half.z * 0.7),
            halfWidth: 0.1,
            radius: 0.25,
          });
        }
      }
    }
    this.wheels = wheels;
  }

  /** The wheel furthest out on one side, at the front or the back. */
  private pickWheel(side: number, front: boolean): Wheel {
    const onSide = this.wheels.filter((w) => Math.sign(w.position.x - this.centre.x) === side);
    const pool = onSide.length ? onSide : this.wheels;
    return pool.reduce((best, w) => {
      const score = (front ? w.position.z : -w.position.z) + Math.abs(w.position.x - this.centre.x) * 0.3;
      const bestScore = (front ? best.position.z : -best.position.z) + Math.abs(best.position.x - this.centre.x) * 0.3;
      return score > bestScore ? w : best;
    });
  }

  /** Keeps a spot on the track, clear of the barriers. */
  private onTrack(v: THREE.Vector3): THREE.Vector3 {
    const limit = this.run.track.halfWidth - 0.3;
    v.x = THREE.MathUtils.clamp(v.x, -limit, limit);
    v.y = this.ground(v.z);
    return v;
  }

  private next(): void {
    this.index++;
    this.time = 0;
    const name = ORDER[this.index];
    if (!name) return;
    this.measure();
    this.ctx.bus.emit('intro:shot', { caption: this.rng.pick(CAPTIONS[name]) });
    const { actor, side, centre, half, box } = this;
    const front = box.max.z;
    const flank = centre.x + side * half.x;

    switch (name) {
      case 'behold': {
        // In from the front corner to beside the front wheel, then stop and take it all in.
        this.onTrack(this.to.set(flank + side * 0.8, 0, front - half.z * 0.45));
        this.onTrack(this.from.copy(this.to).add(_a.set(side * 0.45, 0, 0.55)));
        this.feet.copy(this.from);
        this.yaw = yawOf(this.to.x - this.from.x, this.to.z - this.from.z);
        actor.play('Walk', { fade: 0 });
        break;
      }
      case 'kick': {
        this.wheel = this.pickWheel(side, true);
        this.outward = Math.sign(this.wheel.position.x - centre.x) || side;
        const w = this.wheel.position;
        this.onTrack(this.feet.set(w.x + this.outward * (this.wheel.halfWidth + 0.62), 0, w.z - 0.05));
        this.yaw = yawOf(-this.outward, 0);
        this.kicked = false;
        actor.play('Idle', { fade: 0 });
        break;
      }
      case 'inspect': {
        this.wheel = this.pickWheel(-side, false);
        this.outward = Math.sign(this.wheel.position.x - centre.x) || -side;
        const w = this.wheel.position;
        this.onTrack(this.feet.set(w.x + this.outward * (this.wheel.halfWidth + 0.5), 0, w.z + 0.15));
        this.yaw = yawOf(-this.outward, -0.15);
        actor.play('Interact', { fade: 0, speed: 0.9 });
        break;
      }
      case 'stroll': {
        const x = flank + side * 0.7;
        this.onTrack(this.from.set(x, 0, box.min.z - 0.2));
        this.onTrack(this.to.set(x, 0, box.min.z - 0.2 + INTRO_TUNING.walk * INTRO_TUNING.stroll));
        this.feet.copy(this.from);
        this.yaw = 0;
        actor.play('Walk', { fade: 0 });
        break;
      }
      case 'wave': {
        this.onTrack(this.feet.set(centre.x + side * Math.min(half.x * 0.5 + 0.3, 1.4), 0, front + 1.05));
        this.yaw = yawOf(-side * 0.25, 1);
        actor.play('Wave', { fade: 0 });
        break;
      }
      case 'climb': {
        // Back to the run camera's own shot, gliding, while they hop on.
        this.ctx.game.camera.direct?.(null);
        actor.play('Idle', { fade: 0.1 });
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        actor.bodyWorld(position, quaternion);
        this.hop = { nodes: actor.takeSnapshot(), position, quaternion };
        break;
      }
    }
  }

  private act(dt: number): void {
    const name = ORDER[this.index];
    if (!name) return;
    const t = this.time;
    const length = INTRO_TUNING[name];
    const k = Math.min(1, t / length);
    const { actor, side, centre, half, box, feet } = this;
    const front = box.max.z;
    const gy = this.ground(centre.z);
    const r = Math.max(half.x, half.z, 0.6);
    const camera = this.ctx.game.camera;
    const cut = t === dt || t < 1e-6;

    switch (name) {
      case 'behold': {
        const walking = feet.distanceTo(this.to) > 0.02;
        if (walking) {
          _a.copy(this.to).sub(feet);
          const step = Math.min(_a.length(), INTRO_TUNING.walk * dt);
          feet.addScaledVector(_a.normalize(), step);
          feet.y = this.ground(feet.z);
          if (feet.distanceTo(this.to) <= 0.02) actor.play('Idle', { fade: 0.25 });
        }
        const pride = walking ? 0 : Math.min(1, (t - this.arrival()) / 0.3);
        if (!walking) {
          // Turn to the audience, mostly, still half an eye on the masterpiece.
          const eye = this.ctx.camera.position;
          const toCamera = yawOf(eye.x - feet.x, eye.z - feet.z);
          const toVehicle = yawOf(centre.x - feet.x, centre.z - feet.z);
          this.yaw = turnTowards(this.yaw, toCamera + 0.3 * Math.atan2(Math.sin(toVehicle - toCamera), Math.cos(toVehicle - toCamera)), dt * 9);
        }
        actor.pose(dt, feet, this.yaw, Math.max(0, pride), this.clock);
        // Low, from out past the rider's shoulder: the rider in front, the creation filling the frame behind.
        _c.copy(this.to).lerp(centre, 0.4);
        _c.y = gy + 0.75;
        _b.set(side * 0.75, 0, 0.66).normalize();
        _b.multiplyScalar(this.fit(2 * r + 0.8, 52) * 0.85).add(_c);
        _b.y = this.ground(_b.z) + 0.45;
        _b.lerp(_c, 0.16 * smooth(k));
        camera.direct?.(shot(_b, _c, 52), cut);
        break;
      }
      case 'kick': {
        const wheel = this.wheel!;
        const w = wheel.position;
        // A beat of looking, then the boot.
        if (t > 0.25 && !this.kicked) {
          this.kicked = true;
          actor.play('Kick_Right', { fade: 0.12, once: true, speed: 1.1 });
          this.kickAt = t + 0.38;
        }
        if (this.kickAt > 0 && t >= this.kickAt) {
          this.kickAt = 0;
          this.ctx.bus.emit('vehicle:impact', { strength: 0.22, position: { x: w.x, y: w.y, z: w.z }, material: 'rubber' });
        }
        actor.pose(dt, feet, this.yaw, 0, this.clock);
        // Low and in front of the wheel, the rider's boot beside it.
        const hw = wheel.halfWidth;
        _c.set(w.x + this.outward * (hw + 0.3), w.y + 0.3, w.z);
        _b.set(this.outward * 0.4, 0, 1).normalize().multiplyScalar(this.fit(1.5, 58) * (1 - 0.1 * smooth(k))).add(_c);
        _b.y = Math.max(this.ground(_b.z) + 0.12, w.y + 0.1);
        camera.direct?.(shot(_b, _c, 58), cut);
        break;
      }
      case 'inspect': {
        const w = this.wheel!.position;
        actor.pose(dt, feet, this.yaw, 0, this.clock);
        // Worm's-eye, from behind the wheel: the wheel big in front, the rider towering over it.
        const hw = this.wheel!.halfWidth;
        _c.set(w.x + this.outward * (hw * 0.5 + 0.25), w.y + 0.5 + 0.1 * k, w.z);
        _b.set(this.outward * 0.55, 0, -1).normalize().multiplyScalar(this.fit(1.3, 62)).add(_c);
        _b.y = this.ground(_b.z) + 0.16;
        camera.direct?.(shot(_b, _c, 62), cut);
        break;
      }
      case 'stroll': {
        feet.lerpVectors(this.from, this.to, k);
        feet.y = this.ground(feet.z);
        actor.pose(dt, feet, this.yaw, 0, this.clock);
        // A crane shot swinging round from behind to the side.
        const radius = 2 * r + 3;
        const angle = side * THREE.MathUtils.lerp(2.5, 1.35, smooth(k));
        _b.set(centre.x + Math.sin(angle) * radius, 0, centre.z + Math.cos(angle) * radius);
        _b.y = this.ground(_b.z) + radius * 0.55 + 1;
        _c.set(centre.x, centre.y + 0.2, centre.z);
        camera.direct?.(shot(_b, _c, 55, 14), cut);
        break;
      }
      case 'wave': {
        actor.pose(dt, feet, this.yaw, 0, this.clock);
        // Head-on and low: the rider in front, the creation looming behind.
        _b.set(centre.x - side * 0.5, 0, front + 3.8 + r * 0.6);
        _b.y = this.ground(_b.z) + 0.85;
        _c.set(feet.x * 0.6 + centre.x * 0.4, gy + 0.75, front + 0.4);
        _b.lerp(_c, 0.12 * smooth(k));
        camera.direct?.(shot(_b, _c, 50), cut);
        break;
      }
      case 'climb': {
        const hop = this.hop!;
        // Work out where the cling pose puts everything, then blend from the ground to there with a little jump.
        this.actor.reset();
        this.hooks.cling(dt);
        const e = smooth(k);
        const rider = actor.rider;
        rider.body.updateWorldMatrix(true, false);
        _m.copy(rider.body.matrixWorld);
        _m.decompose(_a, _q, _s);
        _a.lerp(hop.position, 1 - e);
        _a.y += Math.sin(Math.PI * k) * 0.45 * rider.size.height;
        _q.slerp(hop.quaternion, 1 - e);
        for (const pose of hop.nodes) {
          pose.node.position.lerp(pose.position, 1 - e);
          pose.node.quaternion.slerp(pose.quaternion, 1 - e);
        }
        rider.group.matrix.identity();
        rider.body.position.copy(_a);
        rider.body.quaternion.copy(_q);
        rider.group.updateMatrixWorld(true);
        break;
      }
    }
  }

  private kickAt = 0;

  /** How far back a camera with this vertical fov must stand to fit `width` metres across the screen. */
  private fit(width: number, fov: number): number {
    const aspect = this.ctx.camera.aspect || 0.5;
    const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * aspect);
    return width / 2 / Math.tan(across / 2);
  }

  /** When the walk-in ends, from the start of the shot. */
  private arrival(): number {
    return this.from.distanceTo(this.to) / INTRO_TUNING.walk;
  }
}
