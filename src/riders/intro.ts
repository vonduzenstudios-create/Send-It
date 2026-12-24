/**
 * The walk-around: before every run the rider shows off the vehicle on the
 * start line, as proud as anyone has ever been of anything, while the camera
 * takes slow hero shots of it. Then they hop on and grab hold. The vehicle is
 * usually an abomination; that is the joke, so the film treats it like a
 * supercar launch.
 *
 * The vehicle is the star. The rider always stands beside it or behind it,
 * never between it and the camera, and the start pins are hidden while it
 * plays (src/ui/gate.ts).
 *
 * Shots (lengths in INTRO_TUNING):
 *   behold   low three-quarter hero shot, pushing in; the rider strolls up
 *            beside the back of it and strikes a pose, hands on hips.
 *   kick     close on a front wheel; the rider, behind it, kicks the tyre and nods.
 *   admire   low tracking shot along the side, from the back to the front;
 *            the rider at the back corner, gazing at it.
 *   stroll   high crane sweeping round while the rider walks the far side.
 *   wave     straight-on beauty shot; the rider beside it waves to the camera.
 *   climb    hops on; the run camera takes back over.
 *
 * Movements come from the Quaternius clips in `clips.glb` (Walk, Idle,
 * Kick_Right, Wave). The pride (hands on hips, chest out, chin up) and where
 * the head looks are laid over them in code. The camera is driven through
 * `CameraRig.direct`. Looks only: nothing here touches the run.
 */
import * as THREE from 'three';
import type { CameraShot, GameContext, RunInfo } from '../core/contracts';
import { createRng } from '../core/rng';
import type { Rng } from '../core/rng';
import type { Rider } from './rider';
import { fitClip, REALISTIC } from './skeleton';
import type { Proportions } from './skeleton';
import { aimBone, middleJoint, twistBone } from './rig';

/** Seconds per shot. Change these to change the pace; the total is about 13 s. */
export const INTRO_TUNING = {
  behold: 3.0,
  kick: 2.3,
  admire: 2.3,
  stroll: 2.6,
  wave: 2.0,
  climb: 0.9,
  /** Walking pace (m/s) if the stride cannot be measured from the Walk clip. */
  walk: 1.0,
  /** How quickly the camera follows its path (1/s): lower is floatier. */
  glide: 5,
} as const;

type ShotName = 'behold' | 'kick' | 'admire' | 'stroll' | 'wave' | 'climb';
const ORDER: ShotName[] = ['behold', 'kick', 'admire', 'stroll', 'wave', 'climb'];

const CAPTIONS: Record<ShotName, string[]> = {
  behold: ['Behold.', 'A masterpiece.', 'Built different.', 'Exactly as designed.', 'Peak engineering.', 'She’s a beauty.'],
  kick: ['Solid.', 'Seems fine.', 'Kicks the tyres.', 'Structurally sound. Probably.', 'Not even a wobble.'],
  admire: ['Look at that stance.', 'Hand-picked parts.', 'Mint condition.', 'Barely used.', 'Gorgeous.'],
  stroll: ['Look at those lines.', 'Aerodynamic.', 'Not one regret.', 'Pure craftsmanship.', 'Ahead of its time.'],
  wave: ['Nailed it.', 'Mom would be proud.', 'Ready.', 'Flawless.', 'Ten out of ten.'],
  climb: ['Here goes nothing.', 'Hold on tight.', 'Send it.'],
};

/** Every clip the intro uses, by its name in clips.glb. */
export const CLIP_NAMES = ['Walk', 'Idle', 'Kick_Right', 'Wave'] as const;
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
const _d = new THREE.Vector3();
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

export interface Pose {
  /** 0..1: hands on hips, chest out, chin up. Eased in and out by the actor. */
  pride: number;
  /** A point (world) to look at, turning the head and a little of the chest. */
  look?: THREE.Vector3 | null;
  /** A slow, satisfied nod. */
  nod?: boolean;
  /** 0..1: how scared the face looks. */
  panic?: number;
}

/** Plays clips on a rider standing on the ground, with the pride laid on top. */
export class Actor {
  /** Metres a second the Walk clip covers, measured from its feet, so they do not slide. */
  readonly walkSpeed: number;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  /** Every node as the cling pose expects it, so the clips leave nothing behind. */
  private readonly rest: NodePose[];
  private pride = 0;
  private lookYaw = 0;
  private lookPitch = 0;

  constructor(readonly rider: Rider, clips: THREE.AnimationClip[]) {
    this.rest = snapshot(rider.rig.model);
    this.mixer = new THREE.AnimationMixer(rider.rig.model);
    const model = rider.rig.model;
    const proportions = (model.userData.proportions as Proportions | undefined) ?? REALISTIC;
    for (const clip of clips) this.actions.set(clip.name, this.mixer.clipAction(fitClip(clip, model, proportions)));
    this.walkSpeed = this.measureWalk();
  }

  /** Every clip the intro needs is there. */
  get complete(): boolean {
    return CLIP_NAMES.every((name) => this.actions.has(name));
  }

  /** Feet slide unless the body moves as fast as the clip's planted foot goes backwards. */
  private measureWalk(): number {
    const walk = this.actions.get('Walk');
    const { rider } = this;
    const leg = rider.rig.legs[0];
    const foot = leg.foot ?? leg.end ?? leg.lower;
    if (!walk) return INTRO_TUNING.walk;
    rider.group.matrix.identity();
    rider.body.position.set(0, 0, 0);
    rider.body.quaternion.identity();
    walk.play();
    let min = Infinity;
    let max = -Infinity;
    const duration = walk.getClip().duration;
    for (let i = 0; i < 32; i++) {
      this.mixer.setTime((i / 32) * duration);
      rider.group.updateMatrixWorld(true);
      const z = at(foot, _a).z;
      min = Math.min(min, z);
      max = Math.max(max, z);
    }
    this.reset();
    // Each foot is planted for half the cycle and travels the whole range while it is.
    const speed = (max - min) / (duration / 2);
    return Number.isFinite(speed) && speed > 0.4 && speed < 2.5 ? speed : INTRO_TUNING.walk;
  }

  play(name: ClipName, options: { fade?: number; once?: boolean; speed?: number } = {}): void {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset();
    next.setLoop(options.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = true;
    next.timeScale = options.speed ?? 1;
    next.setEffectiveWeight(1);
    next.play();
    const fade = options.fade ?? 0.35;
    if (this.current && fade > 0) this.current.crossFadeTo(next, fade, false);
    else this.current?.stop();
    this.current = next;
  }

  /** Seconds left in the clip playing, if it is `name`, else 0. */
  remaining(name: ClipName): number {
    const action = this.actions.get(name);
    if (!action || action !== this.current) return 0;
    return Math.max(0, (action.getClip().duration - action.time) / Math.max(0.01, action.timeScale));
  }

  /** Puts every node back as the cling pose expects it. */
  reset(): void {
    this.mixer.stopAllAction();
    this.current = null;
    this.pride = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    restore(this.rest);
  }

  /** A cut: start the new shot's pose without easing in from the last one. */
  snap(pride: number): void {
    this.pride = pride;
    this.lookYaw = 0;
    this.lookPitch = 0;
  }

  /** Stands the rider at `feet` (world) facing `yaw` (radians, 0 = +Z) and poses them. */
  pose(dt: number, feet: THREE.Vector3, yaw: number, pose: Pose, clock: number): void {
    const { rider } = this;
    const { rig, body, group } = rider;
    restore(this.rest);
    rig.reset();
    this.mixer.update(dt);
    rig.face.update(dt, { panic: pose.panic ?? 0 });
    group.matrix.identity();
    body.position.copy(feet);
    body.quaternion.setFromAxisAngle(Y, yaw);
    group.updateMatrixWorld(true);

    const ease = 1 - Math.exp(-dt * 4);
    this.pride += (pose.pride - this.pride) * ease;
    const { height, shoulder } = rider.size;
    _right.copy(X).applyQuaternion(body.quaternion);
    _fwd.copy(Z).applyQuaternion(body.quaternion);

    // Where to look: the head (and a little of the chest) turn towards it, within what a neck can do.
    let wantYaw = 0;
    let wantPitch = 0;
    if (pose.look) {
      at(rig.bones.head, _a);
      _b.copy(pose.look).sub(_a);
      const toward = Math.atan2(_b.x, _b.z) - yaw;
      wantYaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(toward), Math.cos(toward)), -1.1, 1.1);
      wantPitch = THREE.MathUtils.clamp(Math.atan2(_b.y, Math.hypot(_b.x, _b.z)), -0.6, 0.35);
    }
    this.lookYaw += (wantYaw - this.lookYaw) * ease;
    this.lookPitch += (wantPitch - this.lookPitch) * ease;

    const pride = this.pride;
    const nod = pose.nod ? 0.07 * Math.sin(clock * 3) : 0;
    // Chest out, chin up, eyes on the target.
    twistBone(rig.bones.chest, _right, -0.15 * pride);
    twistBone(rig.bones.chest, Y, 0.25 * this.lookYaw);
    twistBone(rig.bones.neck, Y, 0.3 * this.lookYaw);
    twistBone(rig.bones.head, Y, 0.45 * this.lookYaw);
    _d.copy(X).applyQuaternion(_q.setFromAxisAngle(Y, yaw + this.lookYaw));
    twistBone(rig.bones.neck, _d, -0.4 * this.lookPitch - 0.06 * pride);
    twistBone(rig.bones.head, _d, -0.5 * this.lookPitch - 0.1 * pride + nod);
    if (pride < 0.01) return;

    // Fists on hips (however wide the hips are), elbows out.
    const hip = Math.max(shoulder * 1.2, rig.girth[0] * rider.scale * 0.95 + 0.03 * height);
    at(rig.bones.hips, _hips);
    for (const arm of rig.arms) {
      if (!arm.end) continue;
      at(arm.upper, _a);
      at(arm.lower, _b);
      at(arm.end, _c);
      _target
        .copy(_hips)
        .addScaledVector(_right, arm.side * hip)
        .addScaledVector(Y, 0.035 * height)
        .addScaledVector(_fwd, -0.015 * height);
      // Short arms cannot reach the hips with a bend in them: the waist will do.
      _target.y = Math.max(_target.y, _a.y - 0.74 * (_a.distanceTo(_b) + _b.distanceTo(_c)));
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
  /** This rider's own line for the last beauty shot. */
  boast?: string;
}

const shot = (position: THREE.Vector3, target: THREE.Vector3, fov: number): CameraShot => ({
  position: { x: position.x, y: position.y, z: position.z },
  target: { x: target.x, y: target.y, z: target.z },
  fov,
  glide: INTRO_TUNING.glide,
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
  private kickAt = -1;
  private readonly rng: Rng;
  private readonly side: number;
  private readonly feet = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly box = new THREE.Box3();
  private readonly centre = new THREE.Vector3();
  private readonly half = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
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
    // A long frame (a hitch, a tab switch) should not jump the film.
    const step = Math.min(dt, 1 / 20);
    this.time += step;
    this.clock += step;
    const name = ORDER[this.index];
    if (name && this.time >= INTRO_TUNING[name]) {
      if (name === 'climb') {
        this.finish(false);
        return;
      }
      this.next();
    }
    this.act(step);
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
    const score = (w: Wheel): number => (front ? w.position.z : -w.position.z) + Math.abs(w.position.x - this.centre.x) * 0.3;
    return pool.reduce((best, w) => (score(w) > score(best) ? w : best));
  }

  /** Keeps a spot on the track, clear of the barriers. */
  private onTrack(v: THREE.Vector3): THREE.Vector3 {
    const limit = this.run.track.halfWidth - 0.3;
    v.x = THREE.MathUtils.clamp(v.x, -limit, limit);
    v.y = this.ground(v.z);
    return v;
  }

  /** How far back a camera with this vertical fov must stand to fit `width` metres across the screen. */
  private fit(width: number, fov: number): number {
    const aspect = this.ctx.camera.aspect || 0.5;
    const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * aspect);
    return width / 2 / Math.tan(across / 2);
  }

  /** Walks `feet` towards `this.to`; true while still walking. */
  private walk(dt: number): boolean {
    _a.copy(this.to).sub(this.feet);
    _a.y = 0;
    const left = _a.length();
    if (left <= 0.02) return false;
    const stride = this.actor.walkSpeed * dt;
    this.feet.addScaledVector(_a.normalize(), Math.min(left, stride));
    this.feet.y = this.ground(this.feet.z);
    this.yaw = turnTowards(this.yaw, yawOf(_a.x, _a.z), dt * 6);
    if (left - stride <= 0.02) this.actor.play('Idle', { fade: 0.45 });
    return true;
  }

  private next(): void {
    this.index++;
    this.time = 0;
    const name = ORDER[this.index];
    if (!name) return;
    this.measure();
    this.ctx.bus.emit('intro:shot', { caption: name === 'wave' && this.hooks.boast ? this.hooks.boast : this.rng.pick(CAPTIONS[name]) });
    const { actor, side, centre, half, box } = this;
    const flank = centre.x + side * half.x;
    const walkFor = (seconds: number): number => actor.walkSpeed * seconds;

    switch (name) {
      case 'behold': {
        // Up from behind, stopping at the back corner: further from the camera than the vehicle, never in front of it.
        this.onTrack(this.to.set(flank + side * 0.65, 0, box.min.z - 0.2));
        this.onTrack(this.from.copy(this.to).add(_a.set(0, 0, -walkFor(1.3))));
        this.feet.copy(this.from);
        this.yaw = 0;
        actor.play('Walk', { fade: 0 });
        actor.snap(0);
        break;
      }
      case 'kick': {
        // Behind a front wheel, so the camera in front sees the wheel first.
        this.wheel = this.pickWheel(side, true);
        this.outward = Math.sign(this.wheel.position.x - centre.x) || side;
        const w = this.wheel.position;
        this.onTrack(this.feet.set(w.x + this.outward * (this.wheel.halfWidth + 0.62), 0, w.z - 0.55));
        this.yaw = yawOf(w.x - this.feet.x, w.z - this.feet.z);
        this.kickAt = -1;
        actor.play('Idle', { fade: 0 });
        actor.snap(0);
        break;
      }
      case 'admire': {
        // At the back corner, gazing along it.
        this.onTrack(this.feet.set(flank + side * 0.75, 0, box.min.z - 0.55));
        this.yaw = yawOf(centre.x - this.feet.x, centre.z - this.feet.z);
        actor.play('Idle', { fade: 0 });
        actor.snap(1);
        break;
      }
      case 'stroll': {
        // Along the far side, so the vehicle is between the camera and the rider.
        const x = centre.x - side * (half.x + 0.75);
        this.onTrack(this.from.set(x, 0, box.min.z - 0.3));
        this.onTrack(this.to.set(x, 0, box.min.z - 0.3 + walkFor(INTRO_TUNING.stroll + 0.5)));
        this.feet.copy(this.from);
        this.yaw = 0;
        actor.play('Walk', { fade: 0 });
        actor.snap(0);
        break;
      }
      case 'wave': {
        // At the back corner, turned to the camera over the top of it.
        this.onTrack(this.feet.set(flank + side * 0.6, 0, box.min.z - 0.15));
        this.yaw = yawOf(-side * 0.2, 1);
        actor.play('Wave', { fade: 0 });
        actor.snap(0);
        break;
      }
      case 'climb': {
        // Back to the run camera's own shot, gliding, while they hop on.
        this.ctx.game.camera.direct?.(null);
        actor.play('Idle', { fade: 0.2 });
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
    const k = Math.min(1, t / INTRO_TUNING[name]);
    const e = smooth(k);
    const { actor, side, centre, half, box, feet, look } = this;
    const front = box.max.z;
    const gy = this.ground(centre.z);
    const r = Math.max(half.x, half.z, 0.6);
    const camera = this.ctx.game.camera;
    const cut = t <= dt + 1e-6;
    /** Camera height: a little above the ground under it, never lower than the vehicle's own base, so a downhill camera does not look up from a pit. */
    const eye = (z: number, lift: number): number => Math.max(this.ground(z) + 0.3, gy + lift);
    const middle = (out: THREE.Vector3): THREE.Vector3 => out.set(centre.x, Math.max(gy + 0.5, centre.y), centre.z);

    switch (name) {
      case 'behold': {
        const walking = this.walk(dt);
        if (!walking) {
          // Turn to the audience, mostly, still half an eye on the masterpiece.
          const lens = this.ctx.camera.position;
          this.yaw = turnTowards(this.yaw, yawOf(lens.x - feet.x, lens.z - feet.z) - side * 0.35, dt * 3);
        }
        actor.pose(dt, feet, this.yaw, { pride: walking ? 0 : 1, look: walking ? middle(look) : null, nod: !walking }, this.clock);
        // Low three-quarter from the front: all of the vehicle and the rider beside it, pushing in slowly.
        middle(_c);
        _c.x += side * 0.55;
        _b.set(side * 0.6, 0, 1).normalize();
        _b.multiplyScalar(this.fit(2 * half.x + 2.4, 40) * (1.0 - 0.12 * e)).add(_c);
        _b.y = eye(_b.z, 0.55 + 0.15 * e);
        camera.direct?.(shot(_b, _c, 40), cut);
        break;
      }
      case 'kick': {
        const w = this.wheel!.position;
        if (t > 0.5 && this.kickAt < 0) {
          actor.play('Kick_Right', { fade: 0.2, once: true });
          this.kickAt = t + 0.42;
        }
        if (this.kickAt > 0 && t >= this.kickAt) {
          this.kickAt = 0;
          this.ctx.bus.emit('vehicle:impact', { strength: 0.2, position: { x: w.x, y: w.y, z: w.z }, material: 'rubber' });
        }
        const kicked = this.kickAt === 0 && actor.remaining('Kick_Right') < 0.25;
        if (kicked) actor.play('Idle', { fade: 0.4 });
        actor.pose(dt, feet, this.yaw, { pride: kicked ? 1 : 0, look: w, nod: kicked }, this.clock);
        // Low, in front of the wheel and a little outside: the wheel and the nose of the vehicle fill it.
        _c.set(w.x + this.outward * 0.12, w.y + 0.35, w.z - 0.2);
        _b.set(this.outward * 0.55, 0, 1).normalize().multiplyScalar(this.fit(2.2, 50) * (1 - 0.08 * e)).add(_c);
        _b.y = Math.max(eye(_b.z, 0.3), w.y + 0.15);
        camera.direct?.(shot(_b, _c, 50), cut);
        break;
      }
      case 'admire': {
        actor.pose(dt, feet, this.yaw, { pride: 1, look: middle(look), nod: true }, this.clock);
        // Low along the side, gliding from the back to the front, the whole length in frame.
        const away = Math.max(1.8, this.fit(2 * half.z + 1.2, 48) * 0.8);
        // Kept over the track: past the barrier the bank would be in the way.
        const limit = this.run.track.halfWidth - 0.4;
        _b.set(THREE.MathUtils.clamp(centre.x + side * (half.x + away), -limit, limit), 0, centre.z + THREE.MathUtils.lerp(-0.8, 0.8, e) * (half.z + 0.4));
        _b.y = eye(_b.z, 0.5);
        _c.set(centre.x, gy + 0.45, centre.z + THREE.MathUtils.lerp(-0.3, 0.3, e) * half.z);
        camera.direct?.(shot(_b, _c, 48), cut);
        break;
      }
      case 'stroll': {
        this.walk(dt);
        actor.pose(dt, feet, this.yaw, { pride: 0, look: middle(look) }, this.clock);
        // A high crane swinging round the near side, the rider glimpsed beyond.
        const radius = this.fit(2 * r + 1.4, 50) * 0.75 + 1;
        const angle = side * THREE.MathUtils.lerp(2.2, 1.2, e);
        _b.set(centre.x + Math.sin(angle) * radius, 0, centre.z + Math.cos(angle) * radius);
        _b.y = this.ground(_b.z) + radius * 0.5 + 1;
        camera.direct?.(shot(_b, middle(_c), 50), cut);
        break;
      }
      case 'wave': {
        actor.pose(dt, feet, this.yaw, { pride: 0 }, this.clock);
        // Straight on and low, centred on the vehicle, the rider waving from behind its shoulder.
        middle(_c);
        _c.x += side * 0.2;
        _b.set(centre.x - side * 0.2, 0, front + this.fit(2 * half.x + 1.8, 38) * (1.0 - 0.1 * e));
        _b.y = eye(_b.z, 0.75);
        camera.direct?.(shot(_b, _c, 38), cut);
        break;
      }
      case 'climb': {
        const hop = this.hop!;
        // Work out where the cling pose puts everything, then blend from the ground to there with a little jump.
        actor.reset();
        this.hooks.cling(dt);
        const rider = actor.rider;
        rider.body.updateWorldMatrix(true, false);
        _m.copy(rider.body.matrixWorld);
        _m.decompose(_a, _q, _s);
        _a.lerp(hop.position, 1 - e);
        _a.y += Math.sin(Math.PI * k) * 0.4 * rider.size.height;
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
}
