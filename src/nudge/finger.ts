/**
 * The god finger: a giant glowing hand that winds up behind the vehicle and
 * flicks it. Looks only; the push itself is applied by the controller.
 */
import * as THREE from 'three';
import { disposeObject } from '../core/assets';
import type { Assets } from '../core/assets';

/** Seconds from the start of the animation to the moment of contact. */
export const FLICK_WINDUP = 0.13;
const FLICK_TOTAL = 0.6;

export interface Finger {
  /** Begin a flick towards `direction` (world space). `target` is read every frame until contact. */
  play(direction: THREE.Vector3, size: number): void;
  update(dt: number, target: THREE.Vector3 | null): void;
  dispose(): void;
}

function drawHand(material: THREE.Material): THREE.Object3D {
  // Built pointing along +Z with the knuckle at the origin, so it swings like a flicking finger.
  const hand = new THREE.Group();
  const box = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    hand.add(mesh);
    return mesh;
  };
  box(0.32, 0.32, 0.8, 0, 0, 0.4); // index finger, first joint
  box(0.28, 0.28, 0.7, 0, 0, 1.1); // second joint
  box(0.24, 0.22, 0.4, 0, -0.01, 1.62); // tip
  box(1.05, 0.5, 0.95, 0.3, -0.02, -0.5); // palm
  box(0.3, 0.3, 0.5, 0.36, -0.2, 0.1).rotation.x = 1.1; // curled fingers
  box(0.3, 0.3, 0.5, 0.7, -0.2, 0.05).rotation.x = 1.1;
  box(0.3, 0.3, 0.6, -0.32, -0.1, -0.2).rotation.y = -0.7; // thumb
  return hand;
}

export function createFinger(scene: THREE.Scene, assets: Assets): Finger {
  const material = new THREE.MeshStandardMaterial({
    color: 0xfff1c4,
    emissive: 0xffb300,
    emissiveIntensity: 0.55,
    flatShading: true,
    roughness: 0.6,
    transparent: true,
  });
  // A model named here (in public/models) would replace the code-drawn hand.
  const hand = assets.visual(null, () => drawHand(material));
  const swing = new THREE.Group(); // rotates about the knuckle
  swing.add(hand);
  const root = new THREE.Group(); // placed and aimed in the world
  root.add(swing);
  root.visible = false;
  root.name = 'god-finger';
  scene.add(root);

  let time = FLICK_TOTAL;
  let scale = 1;
  const aim = new THREE.Vector3(0, 0, 1);
  const rest = new THREE.Vector3();

  return {
    play(direction, size) {
      aim.copy(direction).setY(0);
      if (aim.lengthSq() < 1e-4) aim.set(0, 0, 1);
      aim.normalize();
      scale = THREE.MathUtils.clamp(size, 0.9, 2.2) * 1.25;
      time = 0;
      root.visible = true;
    },
    update(dt, target) {
      if (time >= FLICK_TOTAL) return;
      time += dt;
      if (time >= FLICK_TOTAL) {
        root.visible = false;
        return;
      }
      // Stay glued to the vehicle until contact, then stay behind as it flies off.
      if (target && time <= FLICK_WINDUP) rest.copy(target);
      const reach = 1.9 * scale;
      root.position.copy(rest).addScaledVector(aim, -reach * 1.05);
      root.position.y += 0.15 * scale;
      root.rotation.set(0, Math.atan2(aim.x, aim.z), 0);

      let angle: number;
      let grow: number;
      let alpha = 1;
      if (time < FLICK_WINDUP) {
        const k = time / FLICK_WINDUP;
        angle = -1.25 * Math.sin(k * Math.PI * 0.5) - 0.2; // cock back
        grow = Math.min(1, k * 1.6);
      } else {
        const k = Math.min(1, (time - FLICK_WINDUP) / 0.09);
        angle = -1.45 + 1.85 * (1 - (1 - k) * (1 - k)); // snap through
        grow = 1;
        const out = Math.max(0, (time - FLICK_WINDUP - 0.12) / (FLICK_TOTAL - FLICK_WINDUP - 0.12));
        alpha = 1 - out;
        root.position.y += out * 1.2 * scale;
      }
      swing.rotation.x = angle; // negative lifts the fingertip, positive drives it down through the vehicle
      root.scale.setScalar(scale * (0.4 + 0.6 * grow));
      material.opacity = alpha;
    },
    dispose() {
      scene.remove(root);
      disposeObject(root);
    },
  };
}
