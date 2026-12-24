/**
 * One rider on one vehicle: takes where to sit (mount.ts) and how it is being
 * thrown about (motion.ts) and bends the character's bones to match. The
 * hands never let go; everything else is negotiable.
 */
import * as THREE from 'three';
import type { Mount, RiderSize } from './mount';
import { MOTION_TUNING, RiderMotion } from './motion';
import type { ChassisSample } from './motion';
import { aimBone, middleJoint, twistBone } from './rig';
import type { Rig } from './rig';

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

const _hips = new THREE.Vector3();
const _spine0 = new THREE.Vector3();
const _spine = new THREE.Vector3();
const _shoulder = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _side = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _joint = new THREE.Vector3();
const _thigh = new THREE.Vector3();
const _shin = new THREE.Vector3();
const _loose = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const _turn = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);

const at = (object: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 => out.setFromMatrixPosition(object.matrixWorld);

export class Rider {
  /** Add this to the scene. It follows the chassis by itself. */
  readonly group = new THREE.Group();
  readonly motion = new RiderMotion();
  readonly size: RiderSize;
  /** The scaled character inside `group`. The intro stands it on the ground by hand. */
  readonly body = new THREE.Group();
  /** Metres per model unit. */
  readonly scale: number;
  private mount: Mount | null = null;
  /** How far the shoulders may be from the point between the hands. */
  private armSpan = 1;
  /** Hips to shoulders, allowing for the hunch. */
  private trunk = 1;

  constructor(readonly rig: Rig, height: number) {
    this.scale = height / rig.height;
    this.size = { height, torso: rig.torso * this.scale, arm: rig.arm * this.scale, leg: rig.leg * this.scale, shoulder: rig.shoulder * this.scale, depth: rig.girth[1] * this.scale };
    this.group.name = 'rider';
    // Posed in the vehicle's space, then moved to the chassis by hand.
    this.group.matrixAutoUpdate = false;
    this.body.scale.setScalar(this.scale);
    this.body.add(rig.model);
    this.group.add(this.body);
    this.group.visible = false;
    this.motion.size = height;
  }

  /** Put the rider on a perch. Safe to call again when the vehicle's looks change. */
  sit(mount: Mount): void {
    const first = !this.mount;
    this.mount = mount;
    const { arm, shoulder, torso } = this.size;
    const spread = Math.abs(mount.grips[1].x - mount.grips[0].x) / 2 - shoulder;
    this.armSpan = Math.sqrt(Math.max(0.04 * arm * arm, 0.94 * arm * arm - spread * spread));
    // A hunched back brings the shoulders nearer the hips.
    this.trunk = torso * (1 - 0.22 * Math.abs(mount.curl));
    this.motion.rest.copy(mount.hips);
    this.motion.anchor.copy(mount.grips[0]).add(mount.grips[1]).multiplyScalar(0.5);
    this.motion.reach = this.trunk + this.armSpan;
    if (first) this.motion.reset();
    this.group.visible = true;
  }

  /** Whether it has a perch yet (the vehicle has been measured). */
  get seated(): boolean {
    return this.mount !== null;
  }

  kick(strength: number, side = 0): void {
    this.motion.kick(strength, side);
  }

  update(dt: number, chassis: ChassisSample & { position: { x: number; y: number; z: number } }): void {
    const mount = this.mount;
    if (!mount) return;
    const { rig, motion, size } = this;
    motion.step(dt, chassis);
    const panic = motion.panic;
    const lift = motion.lift;

    // ---- the trunk: hips where the springs put them, shoulders kept within reach of the hands
    rig.reset();
    rig.face.update(dt, motion);
    _hips.copy(mount.hips).add(motion.offset);
    _q0.setFromAxisAngle(X, mount.pitch);
    _spine0.copy(Y).applyQuaternion(_q0);
    _mid.copy(mount.grips[0]).add(mount.grips[1]).multiplyScalar(0.5);
    _shoulder.copy(_hips).addScaledVector(_spine0, this.trunk);
    // Lean towards the hands until they can reach, a bit at a time so the body never flips over to get there.
    for (let i = 0; i < 4; i++) {
      _a.copy(_shoulder).sub(_mid);
      if (_a.length() <= this.armSpan) break;
      _shoulder.copy(_mid).add(_a.setLength(this.armSpan));
      _shoulder.sub(_hips).setLength(this.trunk).add(_hips);
    }
    _spine.copy(_shoulder).sub(_hips).normalize();
    _q.setFromUnitVectors(_spine0, _spine).multiply(_q0);
    // Slid to one side: the body swings round the hands.
    _turn.setFromAxisAngle(_spine, (-1.6 * motion.offset.x) / size.height);
    _q.premultiply(_turn);
    // The player's weight shift: roll the body that way about the vehicle's long axis, ten degrees or so at most.
    _turn.setFromAxisAngle(Z, motion.lean * MOTION_TUNING.leanRoll);
    _q.premultiply(_turn);
    // And over the front (forward) or back towards the tail, about the vehicle's cross axis.
    _turn.setFromAxisAngle(X, motion.forward * MOTION_TUNING.forePitch);
    _q.premultiply(_turn);
    this.body.quaternion.copy(_q);
    this.body.position.copy(rig.hips).multiplyScalar(this.scale).applyQuaternion(_q).negate().add(_hips);
    this.group.matrix.identity();
    this.group.updateMatrixWorld(true);

    _side.copy(X).applyQuaternion(_q);
    const curl = (mount.curl + 0.18 * panic) / 3;
    twistBone(rig.bones.abdomen, _side, curl);
    twistBone(rig.bones.torso, _side, curl);
    twistBone(rig.bones.chest, _side, curl);

    // ---- the head: thrown back to see where this is going, shaking when it is going badly
    const nod = -(mount.headUp + 0.3 * panic + 0.5 * lift * (mount.kind === 'deck' ? 0.7 : 1)) / 2 + 0.35 * motion.jolt;
    twistBone(rig.bones.neck, _side, nod);
    twistBone(rig.bones.head, _side, nod);
    const look = Math.sin(motion.phase * 0.23) * 0.55 * (1 - panic) + Math.sin(motion.phase * 1.9) * 0.22 * panic;
    twistBone(rig.bones.head, _spine, look);

    // ---- arms: the hands stay on their grips whatever the body does
    for (const arm of rig.arms) {
      if (!arm.end) continue;
      const grip = mount.grips[arm.side < 0 ? 0 : 1];
      at(arm.upper, _a);
      at(arm.lower, _b);
      at(arm.end, _c);
      _pole.copy(mount.elbow);
      _pole.x *= arm.side;
      middleJoint(_a, grip, _a.distanceTo(_b), _b.distanceTo(_c), _pole, _joint);
      aimBone(arm.upper, _b, _joint.sub(_a).normalize());
      at(arm.lower, _b);
      at(arm.end, _c);
      aimBone(arm.lower, _c, _joint.copy(grip).sub(_b).normalize());
    }

    // ---- legs: braced at rest, trailing and kicking once the hips leave the seat
    for (const leg of rig.legs) {
      at(leg.upper, _a);
      at(leg.lower, _b);
      const thighLength = _a.distanceTo(_b);
      const shinLength = leg.shin * this.scale;
      const swing = leg.side * Math.PI * 0.5;
      if (mount.feet) {
        const foot = mount.feet[leg.side < 0 ? 0 : 1];
        // A scared rider's knees knock.
        _c.copy(foot);
        _c.y += 0.04 * size.height * panic * Math.max(0, Math.sin(motion.phase * 1.7 + swing));
        _pole.set(leg.side * 0.25, 0.8, 0.6);
        middleJoint(_a, _c, thighLength, shinLength, _pole, _joint);
        _thigh.copy(_joint).sub(_a).normalize();
        _shin.copy(_c).sub(_joint).normalize();
      } else {
        _thigh.set(leg.side * 0.1, -0.03, -1).normalize();
        _shin.set(leg.side * 0.1, 0, -1).normalize();
      }
      // On a deck the legs are out in the wind: they start to fly before the hips do.
      const free = mount.feet ? lift : Math.max(lift, 0.5 * motion.wind);
      if (free > 0) {
        // Free legs: along the pull, spread a little, pedalling in panic.
        _turn.setFromAxisAngle(_side, Math.sin(motion.phase + swing) * (0.25 + 0.6 * panic));
        _loose.copy(motion.dangle).addScaledVector(_side, leg.side * 0.2).normalize().applyQuaternion(_turn);
        _thigh.lerp(_loose, free).normalize();
        _turn.setFromAxisAngle(_side, 0.35 + (0.3 + 0.8 * panic) * (0.5 + 0.5 * Math.sin(motion.phase * 1.3 + swing * 1.7)));
        _shin.lerp(_loose.applyQuaternion(_turn), free).normalize();
      }
      aimBone(leg.upper, _b, _thigh);
      if (leg.end) {
        at(leg.lower, _b);
        at(leg.end, _c);
        aimBone(leg.lower, _c, _shin);
      }
      if (leg.foot?.parent) {
        _m.copy(leg.foot.parent.matrixWorld).invert().multiply(leg.lower.matrixWorld).multiply(leg.footOnShin);
        _m.decompose(leg.foot.position, leg.foot.quaternion, _scale);
        leg.foot.updateWorldMatrix(false, true);
      }
    }

    // ---- onto the vehicle
    _a.set(chassis.position.x, chassis.position.y, chassis.position.z);
    _q.set(chassis.rotation.x, chassis.rotation.y, chassis.rotation.z, chassis.rotation.w);
    this.group.matrix.compose(_a, _q, _one);
    this.group.updateMatrixWorld(true);
  }
}
