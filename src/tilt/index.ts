/**
 * TILT AREA: lean into it.
 *
 * Tilting the phone a little left or right makes the rider lean that way and
 * gives the vehicle a gentle nudge in that direction: a slow turn of its
 * nose, which the tyres then follow, plus a whisper of sideways push. It is
 * meant to be felt, not to drive: a full lean only bends the line a few
 * metres over a long stretch, so physics, gadgets and luck still decide the
 * run. On a desktop the arrow keys or A and D do the same.
 *
 * Input is read from DeviceOrientation, turned into "how far is the phone
 * rolled left or right of how it was held when the pins dropped", passed
 * through a dead zone and smoothed. iOS only hands out orientation after a
 * permission prompt that must come from a tap, so the first tap anywhere
 * (with tilt steering on) asks.
 *
 * Everyone else reads the result from the `steer:lean` event (-1 left ..
 * +1 right, as the player sees it).
 */
import * as THREE from 'three';
import type { GameContext, System } from '../core/contracts';

export const TILT_TUNING = {
  /** Phone roll (degrees) that gives a full lean at sensitivity 1. Small: a very sensitive control. */
  fullLeanDegrees: 9,
  /** Roll (degrees) ignored around the calibrated neutral, so a steady hand reads as zero. */
  deadZoneDegrees: 0.6,
  /** How quickly the lean follows the phone (1/s). Lower is smoother and lazier. */
  follow: 7,
  /** Keyboard lean ramps in and out at this rate (1/s). */
  keyRate: 3,
  /** Turn of the vehicle's nose at full lean, in rad/s of added yaw per second. */
  yawAccel: 0.45,
  /** The lean stops adding turn once the vehicle already turns this fast that way (rad/s). */
  maxYawRate: 0.16,
  /** And stops once the nose points this far off straight down the hill (radians). */
  maxHeading: 0.3,
  /** Sideways push at full lean, in m/s^2 (about 0.03 g). */
  sideAccel: 0.3,
  /** Steering fades in between these speeds (m/s): no turning on the spot at the gate. */
  minSpeed: 1.5,
  fullSpeed: 6,
};

const DEG = Math.PI / 180;
const _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3();

/** -1..1 lean from a roll angle relative to neutral, after the dead zone. */
export function leanFromRoll(rollDegrees: number, sensitivity: number): number {
  const T = TILT_TUNING;
  const magnitude = Math.max(0, Math.abs(rollDegrees) - T.deadZoneDegrees);
  const full = Math.max(1, T.fullLeanDegrees / Math.max(0.1, sensitivity));
  return Math.sign(rollDegrees) * Math.min(1, magnitude / full);
}

/**
 * Roll of the screen, in degrees, positive when its right edge dips. Worked
 * out from where gravity points in the screen's own frame, so it stays
 * sensible however upright the phone is held (raw `gamma` flips near vertical).
 */
export function screenRoll(beta: number, gamma: number, screenAngle = 0): number {
  const b = beta * DEG;
  const g = gamma * DEG;
  // Gravity in device axes (x right, y up the screen, z out of it), up to scale.
  const x = -Math.cos(b) * Math.sin(g);
  const y = Math.sin(b);
  const z = Math.cos(b) * Math.cos(g);
  const a = screenAngle * DEG;
  const sx = x * Math.cos(a) + y * Math.sin(a);
  const sy = -x * Math.sin(a) + y * Math.cos(a);
  return -Math.atan2(sx, Math.hypot(sy, z)) / DEG;
}

type Permission = 'unknown' | 'asking' | 'granted' | 'denied';

export interface TiltControl extends System {
  /** The current smoothed lean, -1 left .. +1 right. */
  readonly lean: number;
  /** Force the input to a value (-1..1), or null to go back to the phone and keys. For tests and debugging. */
  hold(value: number | null): void;
}

export function createTiltControl(ctx: GameContext): TiltControl {
  const { bus, game } = ctx;
  let lean = 0;
  let sent = 0;
  let roll: number | null = null;
  let neutral: number | null = null;
  let keyTarget = 0;
  let keyLean = 0;
  const keys = { left: false, right: false };
  let permission: Permission = 'unknown';
  let held: number | null = null;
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
    if (neutral === null) neutral = roll;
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

  const calibrate = (): void => {
    neutral = roll;
    lean = 0;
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
      else return;
      keyTarget = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    };
    window.addEventListener('keydown', (event) => setKey(event, true));
    window.addEventListener('keyup', (event) => setKey(event, false));
    window.addEventListener('blur', () => {
      keys.left = keys.right = false;
      keyTarget = 0;
    });
  }

  bus.on('run:ready', calibrate);
  bus.on('run:launch', calibrate);
  bus.on('settings:change', ({ settings }) => {
    if (settings.tiltSteer) ask(); // turned on from the settings screen: that toggle was a tap
  });

  return {
    get lean() {
      return lean;
    },
    hold(value) {
      held = value === null ? null : THREE.MathUtils.clamp(value, -1, 1);
    },
    fixedUpdate(dt) {
      const T = TILT_TUNING;
      const run = game.run;
      const live = game.state === 'run' && !!run && !run.result;

      // ---- read the input
      keyLean += THREE.MathUtils.clamp(keyTarget - keyLean, -T.keyRate * dt, T.keyRate * dt);
      let target = keyLean;
      if (game.settings.tiltSteer && roll !== null && neutral !== null && keyTarget === 0) {
        const fromPhone = leanFromRoll(roll - neutral, game.settings.tiltSensitivity);
        if (Math.abs(fromPhone) > Math.abs(target)) target = fromPhone;
      }
      if (held !== null) target = held;
      if (!live) target = 0;
      lean += (target - lean) * (1 - Math.exp(-T.follow * dt));
      if (Math.abs(lean) < 1e-4) lean = 0;
      if (Math.abs(lean - sent) > 0.005 || (lean === 0 && sent !== 0)) {
        sent = lean;
        bus.emit('steer:lean', { lean });
      }

      // ---- push the vehicle, gently
      if (!live || !run || !run.launched || lean === 0) return;
      const vehicle = run.vehicle;
      if (vehicle.isAirborne()) return;
      const speed = vehicle.speed();
      const fade = THREE.MathUtils.smoothstep(speed, T.minSpeed, T.fullSpeed);
      if (fade <= 0) return;
      const chassis = vehicle.chassis;
      const r = chassis.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      _fwd.set(0, 0, 1).applyQuaternion(_q);
      // Upside down or nose in the air: the lean does nothing.
      if (Math.hypot(_fwd.x, _fwd.z) < 0.5 || new THREE.Vector3(0, 1, 0).applyQuaternion(_q).y < 0.5) return;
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
