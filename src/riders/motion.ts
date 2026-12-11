/**
 * How a rider's body gets thrown about by the vehicle. No bones here, only
 * numbers: the hips are a weight on soft springs that feels every lump the
 * chassis goes over, floats up when the vehicle drops away, and is yanked
 * back when the arms go tight. rider.ts turns the result into a pose.
 *
 * Purely cosmetic: it reads the chassis and never pushes back on it.
 */
import * as THREE from 'three';

const GRAVITY = 9.81;

/** All tuning for how lively the rider is. Distances in metres for a rider of height 1. */
export const MOTION_TUNING = {
  /** Spring pulling lifted hips back down (1/s^2). Soft: only the arms are holding on. */
  liftSpring: 42,
  /** Extra pull that grows with height (per metre of rider), so only a real launch gets the rider into a handstand. */
  liftHarden: 900,
  /** Spring for hips pushed into the seat. Stiff, so they bounce off it. */
  seatSpring: 900,
  /** Spring for sliding sideways and fore-aft. */
  slideSpring: 70,
  /** Damping as a fraction of critical. Lower wobbles longer. */
  damping: 0.28,
  /** How much of a sideways or fore-aft shove reaches the hips. */
  slideGain: 0.45,
  /** How far the hips may slide across the seat, per metre of rider. */
  slideLimit: 0.13,
  /** How fast fear builds and fades (1/s). */
  panicRise: 7,
  panicFade: 0.9,
  /** Speed (m/s) at which the rider is fully terrified by speed alone. */
  panicSpeed: 30,
  /** Chassis accelerations above this (m/s^2) are treated as this: keeps a crash from firing the rider into orbit. */
  maxShove: 55,
  /** How far the hips shift at a full player lean (tilt steering), per metre of rider: sideways, and fore-aft. */
  leanShift: 0.07,
  foreShift: 0.07,
  /** How far the body rolls at a full sideways lean, and pitches at a full fore-aft one, in radians. */
  leanRoll: 0.18,
  forePitch: 0.2,
};

export interface ChassisSample {
  /** World rotation of the chassis. */
  rotation: { x: number; y: number; z: number; w: number };
  /** World linear and angular velocity. */
  velocity: { x: number; y: number; z: number };
  spin: { x: number; y: number; z: number };
  airborne: boolean;
}

const _q = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _r = new THREE.Vector3();
const _acc = new THREE.Vector3();
const _felt = new THREE.Vector3();
const _dev = new THREE.Vector3();
const _d = new THREE.Vector3();

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class RiderMotion {
  /** Where the hips are, relative to their resting spot, in the vehicle's own space. */
  readonly offset = new THREE.Vector3();
  readonly speed = new THREE.Vector3();
  /** Unit vector the loose legs trail along, in the vehicle's own space. */
  readonly dangle = new THREE.Vector3(0, -1, 0);
  /** 0 calm .. 1 screaming. */
  panic = 0;
  /** 0 sat down .. 1 hips well clear of the seat, hanging on by the hands. */
  lift = 0;
  /** Keeps running; drives kicking legs and the shakes. */
  phase = 0;
  /** 0 still .. 1 fast enough for the legs to stream out behind. */
  wind = 0;
  /** A quick nod after a jolt, decaying. */
  jolt = 0;
  /** The player's weight shift from tilt steering: -1 left .. +1 right as the player sees it, and -1 back .. +1 forward. Set from outside. */
  lean = 0;
  forward = 0;

  /** Resting hips and the point between the hands, vehicle space. Set by the rider when it finds its perch. */
  readonly rest = new THREE.Vector3();
  readonly anchor = new THREE.Vector3();
  /** Furthest the hips can get from the anchor before the arms are straight. */
  reach = 1;
  /** Rider height in metres; scales the limits. */
  size = 1;

  private readonly prevVelocity = new THREE.Vector3();
  private readonly shove = new THREE.Vector3();
  private primed = false;

  /** Forget the past, e.g. when the rider is put on a new vehicle. */
  reset(): void {
    this.offset.set(0, 0, 0);
    this.speed.set(0, 0, 0);
    this.dangle.set(0, -1, 0);
    this.shove.set(0, 0, 0);
    this.panic = this.lift = this.jolt = this.wind = 0;
    this.primed = false;
  }

  /** A sudden jolt: an impact, a blast, a flick of the god finger. `strength` 0..1, `side` -1..1. */
  kick(strength: number, side = 0): void {
    const s = Math.min(1, Math.max(0, strength));
    this.speed.y += (0.4 + 1.5 * s) * this.size;
    this.speed.x += side * 1.2 * s * this.size;
    this.panic = Math.min(1, this.panic + 0.35 + 0.5 * s);
    this.jolt = Math.min(1, this.jolt + 0.4 + 0.6 * s);
  }

  step(dt: number, chassis: ChassisSample): void {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    const T = MOTION_TUNING;
    _q.set(chassis.rotation.x, chassis.rotation.y, chassis.rotation.z, chassis.rotation.w).normalize();
    _qInv.copy(_q).invert();
    _v.set(chassis.velocity.x, chassis.velocity.y, chassis.velocity.z);
    _w.set(chassis.spin.x, chassis.spin.y, chassis.spin.z);
    if (!Number.isFinite(_v.lengthSq() + _w.lengthSq() + _q.lengthSq())) return;

    // What the chassis is doing to the rider: its change of speed, plus being slung outwards when it spins.
    if (!this.primed) {
      this.prevVelocity.copy(_v);
      this.primed = true;
    }
    _acc.copy(_v).sub(this.prevVelocity).divideScalar(dt).clampLength(0, T.maxShove);
    this.prevVelocity.copy(_v);
    this.shove.lerp(_acc, 1 - Math.exp(-dt * 25));
    _r.copy(this.rest).applyQuaternion(_q);
    _d.copy(_w).cross(_r);
    _d.crossVectors(_w, _d).clampLength(0, T.maxShove); // w x (w x r)

    // The pull the rider feels, in the vehicle's space. Sat still on the level it is plain gravity.
    _felt.set(0, -GRAVITY, 0).sub(this.shove).sub(_d).applyQuaternion(_qInv);
    _dev.copy(_felt);
    _dev.y += GRAVITY;

    const speed = _v.length();
    this.wind = smoothstep(4, 20, speed);
    const scared = Math.min(1, speed / T.panicSpeed + (chassis.airborne ? 0.55 : 0) + _w.length() / 5 + Math.max(0, _dev.y) / 25);
    this.panic += (scared - this.panic) * (1 - Math.exp(-dt * (scared > this.panic ? T.panicRise : T.panicFade)));
    this.jolt *= Math.exp(-dt * 5);
    this.phase += dt * (7 + 9 * this.panic);

    const size = this.size;
    const slideLimit = T.slideLimit * size;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    const o = this.offset;
    const s = this.speed;
    const slideDamp = 2 * T.damping * Math.sqrt(T.slideSpring);
    const liftDamp = 2 * T.damping * Math.sqrt(T.liftSpring);
    for (let i = 0; i < steps; i++) {
      // The shakes: terror on a spring.
      const shake = this.panic * 5 * Math.sin(this.phase * 4.3 + i);
      // The player's lean: right on screen is -X in the vehicle's space.
      const leanX = -this.lean * T.leanShift * size;
      s.x += (_dev.x * T.slideGain - T.slideSpring * (o.x - leanX) - slideDamp * s.x) * h;
      s.z += (_dev.z * T.slideGain - T.slideSpring * (o.z - this.forward * T.foreShift * size) - slideDamp * s.z) * h;
      const spring = o.y > 0 ? T.liftSpring : T.seatSpring;
      const up = Math.max(0, o.y) / size;
      s.y += (_dev.y + shake - spring * o.y - T.liftHarden * up * up * up * size - liftDamp * s.y) * h;
      o.addScaledVector(s, h);

      // The seat is solid.
      const floor = -0.02 * size;
      if (o.y < floor) {
        o.y = floor;
        if (s.y < 0) s.y *= -0.25;
      }
      const slide = Math.hypot(o.x, o.z);
      if (slide > slideLimit) {
        o.x *= slideLimit / slide;
        o.z *= slideLimit / slide;
        s.x *= 0.5;
        s.z *= 0.5;
      }
      // Arms at full stretch: the hips can go no further from the hands.
      _d.copy(this.rest).add(o).sub(this.anchor);
      const far = _d.length();
      if (far > this.reach && far > 1e-6) {
        _d.multiplyScalar(1 / far);
        o.addScaledVector(_d, this.reach - far);
        const outward = s.dot(_d);
        if (outward > 0) s.addScaledVector(_d, -1.3 * outward);
      }
    }
    this.lift = smoothstep(0.02 * size, 0.16 * size, o.y);

    // Loose legs hang the way the pull goes, and stream out behind at speed.
    _d.copy(_felt).multiplyScalar(1 / GRAVITY);
    if (speed > 0.5) {
      _v.applyQuaternion(_qInv).multiplyScalar(-Math.min(1, speed / 25) * 0.9 / speed);
      _d.add(_v);
    }
    _d.y -= 0.15;
    if (_d.lengthSq() > 1e-6) {
      this.dangle.lerp(_d.normalize(), 1 - Math.exp(-dt * 7));
      if (this.dangle.lengthSq() > 1e-6) this.dangle.normalize();
      else this.dangle.set(0, -1, 0);
    }
  }
}
