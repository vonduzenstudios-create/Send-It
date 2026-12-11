/**
 * CAMERA AREA (with src/ui and src/nudge): follow, directed zoom-out, free fly.
 *
 * PLACEHOLDER implementation: three simple chase offsets, and a free mode
 * that only looks around by dragging. Replace the insides freely; keep
 * `createCameraRig` and the `CameraRig` contract.
 */
import * as THREE from 'three';
import type { CameraMode, CameraRig, GameContext } from '../core/contracts';

const ORDER: CameraMode[] = ['follow', 'directed', 'free'];

export function createCameraRig(ctx: GameContext): CameraRig {
  const { camera, canvas, bus } = ctx;
  let mode: CameraMode = ctx.game.settings.cameraMode;
  const target = new THREE.Vector3();
  const wanted = new THREE.Vector3();
  let snap = true;
  let yaw = 0;
  let pitch = -0.3;

  bus.on('run:ready', () => (snap = true));

  // Free mode: drag to look around.
  let dragging = false;
  canvas.addEventListener('pointerdown', () => (dragging = mode === 'free'));
  window.addEventListener('pointerup', () => (dragging = false));
  window.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    yaw -= event.movementX * 0.005;
    pitch = Math.max(-1.4, Math.min(1.4, pitch - event.movementY * 0.005));
  });

  const rig: CameraRig = {
    get mode() {
      return mode;
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      if (mode === 'free') {
        const direction = camera.getWorldDirection(new THREE.Vector3());
        yaw = Math.atan2(-direction.x, -direction.z);
        pitch = Math.asin(direction.y);
      }
      bus.emit('camera:mode', { mode });
    },
    cycleMode() {
      rig.setMode(ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length] as CameraMode);
      return mode;
    },
    update(dt) {
      const run = ctx.game.run;
      if (!run) return;
      const p = run.vehicle.position();
      target.set(p.x, p.y, p.z);

      if (mode === 'free') {
        camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        return;
      }
      if (mode === 'follow') {
        wanted.set(p.x * 0.5, p.y + 3.5, p.z - 8);
      } else {
        // Directed: off to the side, pulling back as speed builds.
        const back = 14 + Math.min(30, run.speed * 0.8);
        wanted.set(back, p.y + back * 0.45, p.z + 4);
      }
      const blend = snap ? 1 : 1 - Math.exp(-dt * 6);
      snap = false;
      camera.position.lerp(wanted, blend);
      camera.lookAt(target.x, target.y + 0.5, target.z + (mode === 'follow' ? 4 : 2));
    },
  };
  return rig;
}
