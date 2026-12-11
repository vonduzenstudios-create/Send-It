/**
 * Player orbit for the follow and director cameras: put a finger on the
 * vehicle and drag to swing the camera round it. A quick flick that starts on
 * the vehicle is still a flick (src/nudge reads `owns()` to tell them apart):
 * the drag only takes over once the finger has stayed down for HOLD_MS, or as
 * soon as it moves slowly enough that it cannot be a flick.
 *
 *   touch   hold the vehicle and drag.
 *   mouse   drag the vehicle with the left button, or drag anywhere with the right.
 *
 * The orbit is an offset (yaw round the vehicle, tilt up and down) laid over
 * whatever shot the mode wants, so it travels with the vehicle and survives
 * director cuts. It stays until `reset()` (the HUD camera button, R, a mode
 * change or a new run).
 */
import * as THREE from 'three';

/** A press on the vehicle that lasts this long is a drag, not a flick. */
const HOLD_MS = 170;
/** Slower than this (px/ms) after a few pixels is a drag too. */
const SLOW_SPEED = 0.25;
const SLOW_MIN = 10;
/** Radians per pixel. */
const YAW_SPEED = 0.009;
const TILT_SPEED = 0.006;
/** Camera elevation above the vehicle is kept in this range (radians). */
const MIN_ELEVATION = 0.04;
const MAX_ELEVATION = 1.35;
/** Extra screen pixels round the vehicle that still count as touching it. */
const GRAB_MARGIN = 34;
const GRAB_MIN_SIZE = 110;

export interface Orbit {
  /** True while the player has swung the camera away from the mode's own angle. */
  readonly active: boolean;
  /** True while a finger or mouse is dragging the orbit. */
  readonly dragging: boolean;
  /** True if this pointer's gesture was used to orbit (so it must not flick). */
  owns(pointerId: number): boolean;
  /** Swing a pose (camera position and look point) round `anchor`. */
  apply(position: THREE.Vector3, look: THREE.Vector3, anchor: THREE.Vector3): void;
  reset(): void;
  dispose(): void;
}

interface Press {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  time: number;
  engaged: boolean;
}

export function createOrbit(
  canvas: HTMLCanvasElement | undefined,
  camera: THREE.Camera,
  /** The vehicle to grab, or null when orbiting is not allowed right now. */
  target: () => THREE.Object3D | null,
): Orbit {
  let yaw = 0;
  let tilt = 0;
  let press: Press | null = null;
  const claimed = new Set<number>();

  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const spherical = new THREE.Spherical();
  const up = new THREE.Vector3(0, 1, 0);

  /** Is this screen point on (or near) the vehicle as drawn? */
  function onVehicle(object: THREE.Object3D, clientX: number, clientY: number): boolean {
    if (!canvas) return false;
    box.setFromObject(object);
    if (box.isEmpty()) return false;
    const rect = canvas.getBoundingClientRect();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      if (corner.z > 1) continue; // behind the camera
      const x = rect.left + ((corner.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - corner.y) / 2) * rect.height;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    if (minX === Infinity) return false;
    // Small on screen (far away, or a tiny build): grow the target to a thumb-sized box.
    const padX = Math.max(GRAB_MARGIN, (GRAB_MIN_SIZE - (maxX - minX)) / 2);
    const padY = Math.max(GRAB_MARGIN, (GRAB_MIN_SIZE - (maxY - minY)) / 2);
    return clientX >= minX - padX && clientX <= maxX + padX && clientY >= minY - padY && clientY <= maxY + padY;
  }

  function turn(dx: number, dy: number): void {
    yaw -= dx * YAW_SPEED;
    tilt += dy * TILT_SPEED;
    tilt = THREE.MathUtils.clamp(tilt, -1.5, 1.5);
  }

  function engage(p: Press): void {
    p.engaged = true;
    claimed.add(p.id);
    canvas?.setPointerCapture?.(p.id);
    // Count the movement made before the drag took over, so it does not lag the finger.
    turn(p.x - p.startX, p.y - p.startY);
  }

  const onDown = (event: PointerEvent): void => {
    claimed.delete(event.pointerId);
    if (press) return; // one orbiting finger at a time
    const object = target();
    if (!object) return;
    const right = event.pointerType === 'mouse' && event.button === 2;
    if (!right && (event.button !== 0 || !onVehicle(object, event.clientX, event.clientY))) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, time: performance.now(), engaged: false };
    if (right) engage(press);
  };
  const onMove = (event: PointerEvent): void => {
    const p = press;
    if (!p || p.id !== event.pointerId) return;
    if (!target()) {
      press = null;
      return;
    }
    const dx = event.clientX - p.x;
    const dy = event.clientY - p.y;
    p.x = event.clientX;
    p.y = event.clientY;
    if (p.engaged) {
      turn(dx, dy);
      return;
    }
    const elapsed = performance.now() - p.time;
    const moved = Math.hypot(p.x - p.startX, p.y - p.startY);
    if (elapsed >= HOLD_MS || (moved >= SLOW_MIN && moved / Math.max(elapsed, 1) < SLOW_SPEED && elapsed > 60)) engage(p);
  };
  const onUp = (event: PointerEvent): void => {
    if (press?.id === event.pointerId) press = null;
  };
  const onContextMenu = (event: Event): void => {
    if (target()) event.preventDefault();
  };

  if (canvas) {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('contextmenu', onContextMenu);
  }

  return {
    get active() {
      return Math.abs(yaw) > 0.02 || Math.abs(tilt) > 0.02;
    },
    get dragging() {
      return !!press?.engaged;
    },
    owns(pointerId) {
      return claimed.has(pointerId);
    },
    apply(position, look, anchor) {
      if (yaw === 0 && tilt === 0) return;
      offset.subVectors(position, anchor);
      spherical.setFromVector3(offset);
      spherical.theta += yaw;
      // Spherical phi is measured down from straight up; elevation is up from level.
      const base = Math.PI / 2 - spherical.phi;
      const elevation = THREE.MathUtils.clamp(base + tilt, MIN_ELEVATION, MAX_ELEVATION);
      // Forget tilt pushed past the limits, so dragging back responds at once.
      if (!press?.engaged || Math.abs(elevation - base - tilt) > 1e-6) tilt = elevation - base;
      spherical.phi = Math.PI / 2 - elevation;
      position.setFromSpherical(spherical).add(anchor);
      // Keep looking the same way relative to the vehicle (ahead of it, in follow).
      look.sub(anchor).applyAxisAngle(up, yaw).add(anchor);
    },
    reset() {
      yaw = 0;
      tilt = 0;
      if (press?.engaged) press = null;
    },
    dispose() {
      if (!canvas) return;
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
    },
  };
}
