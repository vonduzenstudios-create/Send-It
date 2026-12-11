/**
 * Works out where the build yard's overview camera must sit so the whole
 * yard, from the back of the turntable to the front of the pile, lands in
 * the part of the screen the HUD does not cover.
 */
import * as THREE from 'three';

export interface FramingInput {
  /** Width / height of the view. */
  aspect: number;
  /** Vertical field of view, degrees. */
  fov: number;
  /** Share of the view's height hidden by the HUD at the top and at the bottom, 0..1. */
  top: number;
  bottom: number;
  /** How steeply the camera looks down, radians. */
  down: number;
  /** The nearest thing that must stay visible: a line on the ground at z = frontZ, this wide. */
  halfWidth: number;
  frontZ: number;
  /** The farthest thing that must stay visible: a point on the centre line. */
  backZ: number;
  backY: number;
}

export interface Framing {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const probe = new THREE.PerspectiveCamera();
const point = new THREE.Vector3();

function place(input: FramingInput, distance: number, targetZ: number): void {
  probe.fov = input.fov;
  probe.aspect = input.aspect;
  probe.near = 0.1;
  probe.far = 500;
  probe.position.set(0, Math.sin(input.down) * distance, targetZ + Math.cos(input.down) * distance);
  probe.lookAt(0, 0, targetZ);
  probe.updateMatrixWorld(true);
  probe.updateProjectionMatrix();
}

const project = (x: number, y: number, z: number): THREE.Vector3 => point.set(x, y, z).project(probe);

/** The closest camera that keeps everything inside the free band. Yard-local coordinates. */
export function fitOverview(input: FramingInput): Framing {
  const margin = 0.03;
  const low = -1 + 2 * Math.min(0.45, Math.max(0, input.bottom)) + margin;
  const high = 1 - 2 * Math.min(0.45, Math.max(0, input.top)) - margin;
  let best: Framing | null = null;
  for (let distance = 8; distance <= 60 && !best; distance += 0.5) {
    // Slide the camera along the yard until the front line sits just above the bottom HUD.
    let a = input.backZ - distance;
    let b = input.frontZ + distance;
    for (let i = 0; i < 28; i++) {
      const mid = (a + b) / 2;
      place(input, distance, mid);
      if (project(0, 0, input.frontZ).y < low) a = mid;
      else b = mid;
    }
    place(input, distance, b);
    const front = project(input.halfWidth, 0, input.frontZ);
    if (front.z > 1 || Math.abs(front.x) > 1 - margin) continue;
    if (project(0, input.backY, input.backZ).y > high) continue;
    best = { position: probe.position.clone(), target: new THREE.Vector3(0, 0, b) };
  }
  if (!best) {
    place(input, 60, (input.frontZ + input.backZ) / 2);
    best = { position: probe.position.clone(), target: new THREE.Vector3(0, 0, (input.frontZ + input.backZ) / 2) };
  }
  return best;
}
