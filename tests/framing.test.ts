import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fitOverview } from '../src/ui/build/framing';

const yard = { fov: 50, down: 1.05, halfWidth: 2.9, frontZ: 5.05, backZ: -4.7, backY: 2.7 };

function project(aspect: number, position: THREE.Vector3, target: THREE.Vector3, point: THREE.Vector3): THREE.Vector3 {
  const camera = new THREE.PerspectiveCamera(yard.fov, aspect, 0.1, 500);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  return point.clone().project(camera);
}

describe('build yard framing', () => {
  for (const [name, width, height] of [['phone', 390, 844], ['small phone', 320, 568], ['tablet', 820, 1180], ['desktop', 1280, 720]] as const) {
    it(`keeps the pile clear of the HUD on a ${name}`, () => {
      const aspect = width / height;
      const top = 150 / height;
      const bottom = 90 / height;
      const { position, target } = fitOverview({ ...yard, aspect, top, bottom });
      const lowest = 1 - 2 * (1 - bottom); // NDC y of the bottom bar's top edge
      const highest = 1 - 2 * top;
      for (const x of [-yard.halfWidth, 0, yard.halfWidth]) {
        const front = project(aspect, position, target, new THREE.Vector3(x, 0, yard.frontZ));
        expect(front.y).toBeGreaterThan(lowest);
        expect(Math.abs(front.x)).toBeLessThan(1);
      }
      expect(project(aspect, position, target, new THREE.Vector3(0, yard.backY, yard.backZ)).y).toBeLessThan(highest);
    });
  }
});
