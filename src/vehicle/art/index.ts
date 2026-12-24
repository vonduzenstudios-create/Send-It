/**
 * Code-drawn looks for frames, wheels, side planks, springs and wheel stubs.
 *
 * These are what a part shows unless its catalogue entry names a model. To
 * replace one with your own, add `model: { name: '…' }` to the part in
 * catalogue.ts. Nothing here affects physics.
 *
 * Every drawing is made once and shared by all its copies, like a loaded
 * model, so `disposeObject` leaves it alone.
 */
import * as THREE from 'three';
import type { PartId } from '../../core/contracts';
import type { WheelStats } from '../catalogue';
import { FRAME_ART } from './frames';
import { PLANK_ART } from './planks';
import { HALF_PI, Sketch, TAU, brass, metal, paint, plastic, rubber, steel } from './sketch';
import type { V3 } from './sketch';
import { WHEEL_ART, plainWheel } from './wheels';

const drawn = new Map<string, THREE.Mesh>();

function once(key: string, draw: (k: Sketch) => void, grounded = false, tall = 1): THREE.Mesh {
  let mesh = drawn.get(key);
  if (!mesh) {
    const sketch = new Sketch();
    draw(sketch);
    mesh = sketch.finish(grounded);
    if (tall !== 1) mesh.geometry.scale(1, tall, 1);
    drawn.set(key, mesh);
  }
  const copy = new THREE.Mesh(mesh.geometry, mesh.material);
  copy.userData.sharedAsset = true;
  return copy;
}

/** A frame or side plank filling its half extents, or null for anything not drawn here. */
export function drawBody(id: PartId, half: readonly [number, number, number]): THREE.Mesh | null {
  const art = FRAME_ART[id] ?? PLANK_ART[id];
  return art ? once(id, (k) => art(k, ...half), id in FRAME_ART) : null;
}

export function drawWheel(id: PartId, wheel: WheelStats): THREE.Mesh {
  return once(id, (k) => (WHEEL_ART[id] ?? plainWheel)(k, wheel.radius, wheel.width));
}

/** Roughly how long a spring is at rest. Its wire is drawn round at this length. */
const SPRING_LENGTH = 0.14;

/**
 * A coil-over hanging down from its origin: one metre tall, to be stretched
 * with `scale.y`.
 */
export function drawSpring(): THREE.Mesh {
  // Drawn at its real length, then stretched to a metre: `scale.y` undoes it.
  return once('spring', (k) => {
    const L = SPRING_LENGTH;
    const turns = 4.5;
    const steps = 36;
    const coil = Array.from({ length: steps + 1 }, (_, i): V3 => {
      const a = (i / steps) * turns * TAU;
      return [Math.cos(a) * 0.043, -0.014 - (i / steps) * (L - 0.028), Math.sin(a) * 0.043];
    });
    k.tube(paint(0xffc21f), coil, 0.0085, { segments: 72, sides: 6 });
    k.cyl(metal(), 0.013, 0.013, L, [0, -L / 2, 0], undefined, 8);
    k.cyl(plastic(0xd93434), 0.024, 0.024, L * 0.5, [0, -L * 0.7, 0], undefined, 10);
    for (const y of [-0.005, -L + 0.005]) k.cyl(steel(0x4c525e), 0.054, 0.054, 0.01, [0, y, 0], undefined, 14);
  }, false, 1 / SPRING_LENGTH);
}

/** A cross-member under the frame, lying along X from the middle (-X) out to the spring at +X, so nothing hangs from thin air. */
export function drawBeam(length: number): THREE.Mesh {
  return once(`beam:${length.toFixed(3)}`, (k) => {
    k.box(steel(0x59606d), [length + 0.03, 0.028, 0.05], [0.015, 0, 0]);
    k.box(steel(0x4c525e), [0.12, 0.036, 0.085], [length / 2 - 0.02, 0, 0]);
    for (const z of [-0.03, 0.03]) k.cyl(brass(), 0.008, 0.008, 0.044, [length / 2 - 0.06, 0, z], undefined, 6);
  });
}

/** The arm a wheel hangs on, lying along X: from under the frame at -X out to a nut on the wheel's face at +X. */
export function drawStub(length: number, radius: number): THREE.Mesh {
  return once(`stub:${length.toFixed(3)}:${radius}`, (k) => {
    const end = length / 2;
    k.cylX(steel(0x5a616e), radius * 0.8, radius, length - 0.02, [-0.01, 0, 0], 10);
    k.box(steel(0x4c525e), [0.07, radius * 2.3, radius * 3], [-end + 0.035, 0, 0]);
    k.cylX(rubber(), radius * 1.1, radius * 1.4, 0.03, [-end + 0.085, 0, 0], 10);
    k.cylX(brass(), radius * 0.62, radius * 0.8, 0.014, [end - 0.009, 0, 0], 6);
    k.cyl(metal(), radius * 0.35, radius * 0.45, 0.01, [end - 0.004, 0, 0], [0, 0, -HALF_PI], 8);
  });
}
