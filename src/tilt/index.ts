/**
 * TILT AREA: throw your weight about.
 *
 * Tilting the phone shifts the rider's weight. Left or right makes the rider
 * lean that way, loads that side's springs and steers gently that way (the
 * nose turns and the tyres follow, with a little sideways push). Lifting the
 * phone upright leans back and lifts the nose; laying it flatter leans
 * forward and digs the nose in. It is meant to be felt, not to drive: physics,
 * gadgets and luck still decide the run. On a desktop the arrow keys or WASD
 * do the same.
 *
 * Input is read from DeviceOrientation, turned into "how far is the phone
 * rolled and pitched from how it was held when the pins dropped", passed
 * through a dead zone and smoothed. iOS only hands out orientation after a
 * permission prompt that must come from a tap, so the first tap anywhere
 * (with tilt steering on) asks.
 *
 * Everyone else reads the result from the `steer:lean` event.
 */
import * as THREE from 'three';
import type { GameContext, System } from '../core/contracts';

export const TILT_TUNING = {
  /** Phone roll (degrees) that gives a full lean at sensitivity 1. Small: a very sensitive control. */
  fullLeanDegrees: 9,
  /** Roll (degrees) ignored around the calibrated neutral, so a steady hand reads as zero. */
  deadZoneDegrees: 0.6,
  /** Lifting or laying the phone flat (degrees) for a full shift back or forward. Hands bob more this way, so it is a bit less touchy. */
  fullPitchDegrees: 12,
  pitchDeadZoneDegrees: 1.5,
  /** How quickly the lean follows the phone (1/s). Lower is smoother and lazier. */
  follow: 7,
  /** Keyboard lean ramps in and out at this rate (1/s). */
  keyRate: 3,
  /** Turn of the vehicle's nose at full lean, in rad/s of added yaw per second. */
  yawAccel: 1.4,
  /** The lean stops adding turn once the vehicle already turns this fast that way (rad/s). */
  maxYawRate: 0.4,
  /** And stops once the nose points this far off straight down the hill (radians). */
  maxHeading: 0.5,
  /** Sideways push at full lean, in m/s^2 (about 0.1 g). */
  sideAccel: 1,
  /** Steering fades in between these speeds (m/s): no turning on the spot at the gate. */
  minSpeed: 1.5,
  fullSpeed: 6,
  /**
   * Weight shift. Leaning back lifts the nose (towards a wheelie), forward digs it in, and
   * sideways loads that side's springs. Done as a change of spin, like gadgets, so it feels the
   * same on a cardboard box as on a fridge: `backAccel`, `forwardAccel` and `rollAccel` (rad/s^2) at full lean,
   * pushing until the vehicle sits that many degrees off the road (`maxBack`, `maxForward`,
   * `maxRoll`). The suspension pushes back, so the angle actually reached is less. Only with
   * wheels on the ground.
   */
  backAccel: 14,
  forwardAccel: 6,
  rollAccel: 6,
  maxBack: 14,
  maxForward: 4,
  maxRoll: 7,
};

const DEG = Math.PI / 180;
const _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _shift = new THREE.Vector3();
const _side = new THREE.Vector3();

/** -1..1 from an angle relative to neutral, after the dead zone. */
function shape(degrees: number, deadZone: number, fullDegrees: number, sensitivity: number): number {
  const magnitude = Math.max(0, Math.abs(degrees) - deadZone);
  const full = Math.max(1, fullDegrees / Math.max(0.1, sensitivity));
  return Math.sign(degrees) * Math.min(1, magnitude / full);
}

/** -1..1 lean from a roll angle relative to neutral, after the dead zone. */
export function leanFromRoll(rollDegrees: number, sensitivity: number): number {
  return shape(rollDegrees, TILT_TUNING.deadZoneDegrees, TILT_TUNING.fullLeanDegrees, sensitivity);
}

/** -1 (back) .. +1 (forward) from a pitch change relative to neutral: lifting the phone upright leans back. */
export function forwardFromPitch(pitchDegrees: number, sensitivity: number): number {
  const back = shape(pitchDegrees, TILT_TUNING.pitchDeadZoneDegrees, TILT_TUNING.fullPitchDegrees, sensitivity);
  return back === 0 ? 0 : -back;
}

/** Gravity in the screen's frame (x right, y up the screen, z out of it), up to scale. */
function screenGravity(beta: number, gamma: number, screenAngle: number): [number, number, number] {
  const b = beta * DEG;
  const g = gamma * DEG;
  const x = -Math.cos(b) * Math.sin(g);
  const y = Math.sin(b);
  const z = Math.cos(b) * Math.cos(g);
  const a = screenAngle * DEG;
  return [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a), z];
}

/**
 * Roll of the screen, in degrees, positive when its right edge dips. Worked
 * out from where gravity points in the screen's own frame, so it stays
 * sensible however upright the phone is held (raw `gamma` flips near vertical).
 */
export function screenRoll(beta: number, gamma: number, screenAngle = 0): number {
  const [sx, sy, z] = screenGravity(beta, gamma, screenAngle);
  return -Math.atan2(sx, Math.hypot(sy, z)) / DEG;
}

/** How upright the screen stands, in degrees: 0 lying flat face up, 90 standing upright. */
export function screenPitch(beta: number, gamma: number, screenAngle = 0): number {
  const [, sy, z] = screenGravity(beta, gamma, screenAngle);
  return Math.atan2(sy, z) / DEG;
}

type Permission = 'unknown' | 'asking' | 'granted' | 'denied';

/** One input axis: phone, keys and a test override, smoothed. */
class Axis {
  value = 0;
  key = 0;
  keyTarget = 0;
  held: number | null = null;
  phone: number | null = null;

  step(dt: number, live: boolean): void {
    const T = TILT_TUNING;
    this.key += THREE.MathUtils.clamp(this.keyTarget - this.key, -T.keyRate * dt, T.keyRate * dt);
    let target = this.key;
    if (this.phone !== null && this.keyTarget === 0 && Math.abs(this.phone) > Math.abs(target)) target = this.phone;
    if (this.held !== null) target = this.held;
    if (!live) target = 0;
    this.value += (target - this.value) * (1 - Math.exp(-T.follow * dt));
    if (Math.abs(this.value) < 1e-4) this.value = 0;
  }
}

export interface TiltControl extends System {
  /** The current smoothed lean, -1 left .. +1 right. */
  readonly lean: number;
  /** The current smoothed weight shift, -1 back .. +1 forward. */
  readonly forward: number;
  /**
   * Force the input to a value (-1..1), or null to go back to the phone and keys. For tests and
   * debugging. `forward` is optional and left as it is when not given.
   */
  hold(lean: number | null, forward?: number | null): void;
}

export function createTiltControl(ctx: GameContext): TiltControl {
  const { bus, game } = ctx;
  const side = new Axis();
  const fore = new Axis();
  const sent = { lean: 0, forward: 0 };
  let roll: number | null = null;
  let pitch: number | null = null;
  let neutral: { roll: number; pitch: number } | null = null;
  const keys = { left: false, right: false, up: false, down: false };
  let permission: Permission = 'unknown';
  let listening = false;

  const hasWindow = typeof window !== 'undefined';
  const freeCamera = (): boolean => {
    try {
      return game.camera.mode === 'free';
    } catch {
      return false; // not created yet
    }
  };

  const onOrientation = (event: DeviceOrientationEvent): void => {
    if (event.beta === null || event.gamma === null) return;
    const angle = typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
    roll = screenRoll(event.beta, event.gamma, angle);
    pitch = screenPitch(event.beta, event.gamma, angle);
    if (neutral === null) neutral = { roll, pitch };
  };

  const listen = (): void => {
    if (listening || !hasWindow) return;
    listening = true;
    window.addEventListener('deviceorientation', onOrientation);
  };

  /** iOS 13+ wants a tap before it hands out orientation; everyone else just sends it. */
  const ask = (): void => {
    if (!hasWindow || permission !== 'unknown' || !game.settings.tiltSteer) return;
    const Orientation = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } })
      .DeviceOrientationEvent;
    if (!Orientation) {
      permission = 'denied';
      return;
    }
    if (typeof Orientation.requestPermission !== 'function') {
      permission = 'granted';
      listen();
      return;
    }
    permission = 'asking';
    Orientation.requestPermission().then(
      (answer) => {
        permission = answer === 'granted' ? 'granted' : 'denied';
        if (permission === 'granted') listen();
      },
      () => (permission = 'unknown'), // not inside a tap after all: try again on the next one
    );
  };

  /** However the phone is held now is "sitting still". */
  const calibrate = (): void => {
    neutral = roll !== null && pitch !== null ? { roll, pitch } : null;
    side.value = fore.value = 0;
  };

  if (hasWindow) {
    // Any tap will do: Play, the build yard, or pulling the pin.
    window.addEventListener('touchend', ask, { capture: true });
    window.addEventListener('click', ask, { capture: true });
    if (game.settings.tiltSteer && permission === 'unknown') {
      // Android and desktop need no prompt; start reading at once.
      const Orientation = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent;
      if (Orientation && typeof Orientation.requestPermission !== 'function') ask();
    }
    const setKey = (event: KeyboardEvent, down: boolean): void => {
      if (event.target instanceof HTMLInputElement) return;
      const k = event.key.toLowerCase();
      // The free camera flies on the same keys; leave them to it there.
      if (down && freeCamera()) return;
      if (k === 'arrowleft' || k === 'a') keys.left = down;
      else if (k === 'arrowright' || k === 'd') keys.right = down;
      else if (k === 'arrowup' || k === 'w') keys.up = down;
      else if (k === 'arrowdown' || k === 's') keys.down = down;
      else return;
      side.keyTarget = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      fore.keyTarget = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    };
    window.addEventListener('keydown', (event) => setKey(event, true));
    window.addEventListener('keyup', (event) => setKey(event, false));
    window.addEventListener('blur', () => {
      keys.left = keys.right = keys.up = keys.down = false;
      side.keyTarget = fore.keyTarget = 0;
    });
  }

  bus.on('run:ready', calibrate);
  bus.on('run:launch', calibrate);
  bus.on('settings:change', ({ settings }) => {
    if (settings.tiltSteer) ask(); // turned on from the settings screen: that toggle was a tap
  });

  return {
    get lean() {
      return side.value;
    },
    get forward() {
      return fore.value;
    },
    hold(lean, forward) {
      side.held = lean === null ? null : THREE.MathUtils.clamp(lean, -1, 1);
      if (forward !== undefined) fore.held = forward === null ? null : THREE.MathUtils.clamp(forward, -1, 1);
    },
    fixedUpdate(dt) {
      const T = TILT_TUNING;
      const run = game.run;
      const live = game.state === 'run' && !!run && !run.result;

      // ---- read the input
      const phone = game.settings.tiltSteer && roll !== null && pitch !== null && neutral !== null;
      const sensitivity = game.settings.tiltSensitivity;
      side.phone = phone ? leanFromRoll(roll! - neutral!.roll, sensitivity) : null;
      fore.phone = phone ? forwardFromPitch(pitch! - neutral!.pitch, sensitivity) : null;
      side.step(dt, live);
      fore.step(dt, live);
      const lean = side.value;
      const forward = fore.value;
      const moved = Math.abs(lean - sent.lean) > 0.005 || Math.abs(forward - sent.forward) > 0.005;
      const settled = lean === 0 && forward === 0 && (sent.lean !== 0 || sent.forward !== 0);
      if (moved || settled) {
        sent.lean = lean;
        sent.forward = forward;
        bus.emit('steer:lean', { lean, forward });
      }

      if (!live || !run || !run.launched || (lean === 0 && forward === 0)) return;
      const vehicle = run.vehicle;
      if (vehicle.isAirborne()) return;
      const chassis = vehicle.chassis;
      const r = chassis.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      _up.set(0, 1, 0).applyQuaternion(_q);
      // On its side or roof: nobody is shifting any weight.
      if (_up.y < 0.4) return;

      // ---- weight shift: spin the vehicle a little the way the rider's weight went, within limits.
      const track = run.track;
      const z = vehicle.position().z;
      const roadPitch = Math.atan(track.heightAt(z) - track.heightAt(z + 1)); // downhill, radians
      _fwd.set(0, 0, 1).applyQuaternion(_q);
      _side.set(1, 0, 0).applyQuaternion(_q);
      const noseUp = (Math.asin(THREE.MathUtils.clamp(_fwd.y, -1, 1)) + roadPitch) / DEG; // degrees above the road
      const rollRight = Math.asin(THREE.MathUtils.clamp(_side.y, -1, 1)) / DEG; // +X side up = leaning to the player's right
      let pitchKick = 0;
      if (forward < 0 && noseUp < T.maxBack) pitchKick = forward * T.backAccel; // nose up: negative about +X
      if (forward > 0 && noseUp > -T.maxForward) pitchKick = forward * T.forwardAccel;
      let rollKick = 0;
      if (lean > 0 && rollRight < T.maxRoll) rollKick = lean * T.rollAccel; // right side down: positive about +Z
      if (lean < 0 && rollRight > -T.maxRoll) rollKick = lean * T.rollAccel;
      if (pitchKick !== 0 || rollKick !== 0) {
        const w = chassis.angvel();
        _shift.set(pitchKick * dt, 0, rollKick * dt).applyQuaternion(_q);
        chassis.setAngvel({ x: w.x + _shift.x, y: w.y + _shift.y, z: w.z + _shift.z }, true);
      }

      // ---- steering: the nose turns gently the way the rider leans, and the tyres follow it.
      if (lean === 0) return;
      const fade = THREE.MathUtils.smoothstep(vehicle.speed(), T.minSpeed, T.fullSpeed);
      if (fade <= 0 || Math.hypot(_fwd.x, _fwd.z) < 0.5) return;
      const heading = Math.atan2(_fwd.x, _fwd.z); // + is towards +X, the player's left
      // Leaning right (+) turns the nose towards -X.
      const want = -lean * fade;
      const w = chassis.angvel();
      const yawRate = w.y; // + turns the nose towards +X
      const turningThatWay = Math.sign(yawRate) === Math.sign(want) ? Math.abs(yawRate) : 0;
      const pastLimit = Math.sign(heading) === Math.sign(want) && Math.abs(heading) > T.maxHeading;
      if (turningThatWay < T.maxYawRate && !pastLimit) {
        chassis.setAngvel({ x: w.x, y: w.y + want * T.yawAccel * dt, z: w.z }, true);
      }
      const v = chassis.linvel();
      chassis.setLinvel({ x: v.x + want * T.sideAccel * dt, y: v.y, z: v.z }, true);
    },
    dispose() {
      if (!hasWindow) return;
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('touchend', ask, { capture: true });
      window.removeEventListener('click', ask, { capture: true });
    },
  };
}
