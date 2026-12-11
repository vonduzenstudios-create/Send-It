/**
 * NUDGE AREA (with src/ui and src/camera): the "god finger flick".
 *
 * A giant finger appears behind the vehicle and flicks it. The player spends
 * a nudge either with the HUD button (a plain forward-and-up flick) or by
 * swiping across the screen, which aims the flick the way they swiped.
 * Swiping is off in the free camera, where touches steer the camera instead,
 * and a finger held on the vehicle and dragged turns the camera (src/camera/orbit.ts).
 *
 * The push lands a moment after the call, when the finger connects.
 */
import * as THREE from 'three';
import type { GameContext, NudgeController, Vec3 } from '../core/contracts';
import { createFinger, FLICK_WINDUP } from './finger';

/** Speed added by one flick, in m/s. */
const FLICK_SPEED = 7.5;
/** How much of the flick goes upwards. */
const LIFT = 0.42;
/** Sideways aim is limited so a flick cannot simply throw the vehicle off the track. */
const MAX_SIDE = 0.45;
/** A swipe: at least this many pixels, in at most this many milliseconds. */
const SWIPE_MIN = 42;
const SWIPE_TIME = 650;

export function createNudgeController(ctx: GameContext): NudgeController {
  const { bus, game } = ctx;
  let remaining = game.settings.nudgeCount;
  let pending: { direction: THREE.Vector3; wait: number } | null = null;
  const finger = ctx.scene && typeof document !== 'undefined' ? createFinger(ctx.scene, ctx.assets) : null;
  const target = new THREE.Vector3();

  bus.on('run:ready', () => {
    remaining = game.settings.nudgeCount;
    pending = null;
  });
  bus.on('state:change', () => (pending = null));

  const canFlick = (): boolean => {
    const run = game.run;
    return !!run && run.launched && !run.result && remaining > 0;
  };

  /** Forward-biased world direction from a rough one. */
  function aim(rough?: Vec3): THREE.Vector3 {
    const direction = new THREE.Vector3(rough?.x ?? 0, 0, rough?.z ?? 1);
    if (direction.lengthSq() < 1e-6) direction.set(0, 0, 1);
    direction.normalize();
    direction.x = THREE.MathUtils.clamp(direction.x, -MAX_SIDE, MAX_SIDE);
    direction.z = Math.max(direction.z, 0.35); // never back up the hill
    direction.normalize();
    direction.y = LIFT + Math.max(0, rough?.y ?? 0) * 0.2;
    return direction.normalize();
  }

  const controller: NudgeController = {
    get remaining() {
      return remaining;
    },
    flick(rough) {
      const run = game.run;
      if (!run || !canFlick() || pending) {
        if (!pending) bus.emit('nudge:denied', {});
        return false;
      }
      const direction = aim(rough);
      remaining--;
      pending = { direction, wait: finger ? FLICK_WINDUP : 0 };
      const box = new THREE.Box3().setFromObject(run.vehicle.object);
      const extent = box.getSize(new THREE.Vector3());
      finger?.play(direction, Math.max(extent.x, extent.y, extent.z) / 2);
      bus.emit('nudge:used', { remaining, position: run.vehicle.position() });
      return true;
    },
    fixedUpdate(dt) {
      if (!pending) return;
      pending.wait -= dt;
      if (pending.wait > 0) return;
      const run = game.run;
      const { direction } = pending;
      pending = null;
      if (!run || !run.launched || run.result) return;
      const mass = run.vehicle.bodies.reduce((sum, body) => sum + body.mass(), 0);
      const k = FLICK_SPEED * mass;
      run.vehicle.applyImpulse({ x: direction.x * k, y: direction.y * k, z: direction.z * k });
    },
    update(dt) {
      const run = game.run;
      if (run) {
        const p = run.vehicle.position();
        target.set(p.x, p.y, p.z);
      }
      finger?.update(dt, run ? target : null);
    },
    dispose() {
      finger?.dispose();
    },
  };

  // Swipe anywhere on the 3D view to flick that way.
  const canvas = ctx.canvas as HTMLCanvasElement | undefined;
  if (canvas) {
    let start: { id: number; x: number; y: number; time: number } | null = null;
    canvas.addEventListener('pointerdown', (event) => {
      start = canFlick() && game.camera.mode !== 'free' ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() } : null;
    });
    canvas.addEventListener('pointercancel', () => (start = null));
    canvas.addEventListener('pointerup', (event) => {
      const from = start;
      start = null;
      if (!from || from.id !== event.pointerId || game.camera.mode === 'free') return;
      // Held the vehicle and dragged: that turned the camera, it was not a flick.
      if (game.camera.ownsPointer?.(event.pointerId)) return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      if (Math.hypot(dx, dy) < SWIPE_MIN || performance.now() - from.time > SWIPE_TIME) return;
      // Screen right / screen up, flattened onto the ground as the camera sees it.
      const right = new THREE.Vector3().setFromMatrixColumn(ctx.camera.matrixWorld, 0).setY(0).normalize();
      const ahead = ctx.camera.getWorldDirection(new THREE.Vector3()).setY(0);
      if (ahead.lengthSq() < 1e-4) ahead.set(0, 0, 1);
      ahead.normalize();
      const world = right.multiplyScalar(dx).addScaledVector(ahead, -dy);
      controller.flick({ x: world.x, y: 0, z: world.z });
    });
  }

  return controller;
}
