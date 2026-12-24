/** The code-drawn obstacle models: sound geometry, about the size of the thing they stand for, and not too heavy for a phone. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { block, coat, loft, weld, type Geometry } from '../src/track/craft';
import * as obstacles from '../src/track/obstacle-art';
import * as roadwork from '../src/track/roadwork-art';

const times = (count: number, make: (i: number) => Geometry): Geometry[] => Array.from({ length: count }, (_, i) => make(i));

/** Each shape with the size it is drawn to, and how much a sign, a hand or a crown may stick out. */
const MODELS: Array<[name: string, size: [number, number, number], shapes: Geometry[]]> = [
  ['pin', [0.33, 1, 0.33], times(obstacles.PIN_FACES, obstacles.pinShape)],
  ['cone', [0.46, 0.7, 0.46], times(obstacles.CONE_LOOKS, obstacles.coneShape)],
  ['can', [0.64, 0.88, 0.64], times(obstacles.CAN_LOOKS, obstacles.canShape)],
  ['lid', [0.68, 0.14, 0.68], [obstacles.lidShape()]],
  ['box', [0.59, 0.59, 0.59], times(obstacles.BOX_LOOKS, obstacles.boxShape)],
  ['gnome', [0.36, 0.95, 0.36], times(obstacles.GNOME_LOOKS, obstacles.gnomeShape)],
  ['domino', [0.6, 1.2, 0.16], times(7, (i) => obstacles.dominoShape(i, 6 - i))],
  ['ball', [0.84, 0.84, 0.84], times(obstacles.BALL_LOOKS, obstacles.ballShape)],
  ['sign', [1.04, 2.25, 0.6], [roadwork.signShape('roadWork')]],
  ['barricade', [1.6, 1.02, 0.5], [roadwork.barricadeShape(true)]],
  ['post', [0.36, 1.02, 0.36], [roadwork.postShape()]],
  ['potty', [1.2, 2.4, 1.2], [roadwork.pottyShape()]],
];

describe('code-drawn models', () => {
  for (const [name, size, shapes] of MODELS) {
    it(`${name}: whole, the right size and light enough`, () => {
      for (const shape of shapes) {
        for (const key of ['position', 'normal', 'color', 'uv']) expect(Array.from(shape.getAttribute(key).array).every(Number.isFinite), key).toBe(true);
        shape.computeBoundingBox();
        const box = shape.boundingBox!;
        const got = box.getSize(new THREE.Vector3());
        expect(box.min.y).toBeGreaterThan(-0.02);
        expect(got.y).toBeGreaterThan(size[1] * 0.85);
        expect(got.y).toBeLessThan(size[1] + 0.25);
        expect(got.x).toBeLessThan(size[0] + 0.25);
        expect(shape.getAttribute('position').count / 3).toBeLessThan(2200);
      }
    });
  }

  it('shapes face outwards', () => {
    const shape = weld([coat(0xffffff, block(1, 2, 3)), coat(0xffffff, loft([[0, 0, -1, 0.3], [0, 0, 0, 0.6, 0.4], [0, 0, 1, 0.3]]))]);
    const p = shape.getAttribute('position');
    const n = shape.getAttribute('normal');
    for (let i = 0; i < p.count; i++) expect(p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i)).toBeGreaterThan(0);
  });
});
