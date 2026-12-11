/**
 * Free-fly controls. The camera is anchored to the vehicle (it travels along
 * with it) and the player moves and turns it around that anchor:
 *
 *   touch   one finger: look around. Two fingers: drag to slide, pinch to fly in and out.
 *   mouse   drag: look around. Wheel: fly in and out.
 *   keys    WASD or arrows: move. Q / E: down / up. Shift: faster.
 */
import * as THREE from 'three';

const LOOK_SPEED = 0.0055;
const PAN_SPEED = 0.03;
const PINCH_SPEED = 0.06;
const WHEEL_SPEED = 0.012;
const KEY_SPEED = 10;
const MAX_DISTANCE = 160;
const MAX_PITCH = 1.45;

export interface FreeFly {
  /** Start from where the camera is now, relative to `anchor`. */
  enter(camera: THREE.Camera, anchor: THREE.Vector3): void;
  /** Writes this frame's camera position and orientation. */
  apply(camera: THREE.Camera, anchor: THREE.Vector3, dt: number, minHeight: (x: number, z: number) => number): void;
  dispose(): void;
}

export function createFreeFly(canvas: HTMLCanvasElement | undefined, isActive: () => boolean): FreeFly {
  const offset = new THREE.Vector3(4, 3, -6);
  let yaw = 0;
  let pitch = -0.3;

  const pointers = new Map<number, { x: number; y: number }>();
  const keys = new Set<string>();
  let lastCentre: { x: number; y: number } | null = null;
  let lastSpread = 0;

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const basis = (): void => {
    euler.set(pitch, yaw, 0);
    const q = new THREE.Quaternion().setFromEuler(euler);
    forward.set(0, 0, -1).applyQuaternion(q);
    right.set(1, 0, 0).applyQuaternion(q);
    up.set(0, 1, 0).applyQuaternion(q);
  };

  const twoFingers = (): { centre: { x: number; y: number }; spread: number } | null => {
    if (pointers.size < 2) return null;
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return { centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const onDown = (event: PointerEvent): void => {
    if (!isActive()) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas?.setPointerCapture?.(event.pointerId);
    const two = twoFingers();
    lastCentre = two?.centre ?? null;
    lastSpread = two?.spread ?? 0;
  };
  const onMove = (event: PointerEvent): void => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    if (!isActive()) {
      pointers.clear();
      return;
    }
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    previous.x = event.clientX;
    previous.y = event.clientY;
    const two = twoFingers();
    if (!two) {
      yaw -= dx * LOOK_SPEED;
      pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch - dy * LOOK_SPEED));
      return;
    }
    if (lastCentre) {
      basis();
      offset.addScaledVector(right, -(two.centre.x - lastCentre.x) * PAN_SPEED);
      offset.addScaledVector(up, (two.centre.y - lastCentre.y) * PAN_SPEED);
      offset.addScaledVector(forward, (two.spread - lastSpread) * PINCH_SPEED);
    }
    lastCentre = two.centre;
    lastSpread = two.spread;
  };
  const onUp = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    lastCentre = null;
  };
  const onWheel = (event: WheelEvent): void => {
    if (!isActive()) return;
    event.preventDefault();
    basis();
    offset.addScaledVector(forward, -event.deltaY * WHEEL_SPEED);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement) return;
    keys.add(event.key.toLowerCase());
  };
  const onKeyUp = (event: KeyboardEvent): void => void keys.delete(event.key.toLowerCase());
  const onBlur = (): void => keys.clear();

  if (canvas) {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
  }

  const held = (...names: string[]): number => (names.some((name) => keys.has(name)) ? 1 : 0);

  return {
    enter(camera, anchor) {
      offset.copy(camera.position).sub(anchor);
      const direction = camera.getWorldDirection(new THREE.Vector3());
      yaw = Math.atan2(-direction.x, -direction.z);
      pitch = Math.asin(Math.max(-1, Math.min(1, direction.y)));
      pointers.clear();
    },
    apply(camera, anchor, dt, minHeight) {
      basis();
      const speed = KEY_SPEED * (keys.has('shift') ? 3 : 1) * dt;
      offset.addScaledVector(forward, (held('w', 'arrowup') - held('s', 'arrowdown')) * speed);
      offset.addScaledVector(right, (held('d', 'arrowright') - held('a', 'arrowleft')) * speed);
      offset.y += (held('e') - held('q')) * speed;
      if (offset.length() > MAX_DISTANCE) offset.setLength(MAX_DISTANCE);

      camera.position.copy(anchor).add(offset);
      const floor = minHeight(camera.position.x, camera.position.z);
      if (camera.position.y < floor) {
        camera.position.y = floor;
        offset.y = floor - anchor.y;
      }
      camera.quaternion.setFromEuler(euler);
    },
    dispose() {
      if (!canvas) return;
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
