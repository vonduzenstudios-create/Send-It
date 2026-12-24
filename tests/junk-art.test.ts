import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { JUNK, STICKS } from '../src/vehicle/catalogue';
import { drawJunk, drawStickAxle, drawStickJunk } from '../src/vehicle/junk-art';

const all = [...JUNK, ...STICKS];
const draw = ({ id, stats }: (typeof all)[number]): THREE.Mesh | null =>
  stats.rod === undefined ? drawJunk(id, stats.half) : drawStickJunk(id, stats.half, stats.rod);

describe('junk drawings', () => {
  it.each(all.map((part) => [part.id, part] as const))('%s has a drawing that fills its box and stays cheap', (_, part) => {
    const mesh = draw(part);
    expect(mesh).not.toBeNull();
    const box = new THREE.Box3().setFromObject(mesh!);
    const size = box.getSize(new THREE.Vector3());
    // A few have something poking out on purpose (aerials, a flower, a smell), always upwards; the rest fit exactly.
    const pokesOut = ['crt-tv', 'cinder-block', 'smelly-sock'].includes(part.id);
    part.stats.half.forEach((half, axis) => {
      if (pokesOut && axis === 1) expect(size.y).toBeGreaterThanOrEqual(half * 2 - 1e-4);
      else expect(size.getComponent(axis)).toBeCloseTo(half * 2, 4);
    });
    const { position, normal, color } = mesh!.geometry.attributes;
    expect(position!.count / 3).toBeLessThan(4500);
    for (const attribute of [position, normal, color]) expect(Array.from(attribute!.array).every(Number.isFinite)).toBe(true);
  });

  it('hands out copies that share one geometry', () => {
    const [a, b] = [draw(all[0]!)!, draw(all[0]!)!];
    expect(a).not.toBe(b);
    expect(a.geometry).toBe(b.geometry);
  });

  it('still draws the sticks as axles for old builds', () => {
    for (const { id, stats } of STICKS) {
      const size = new THREE.Box3().setFromObject(drawStickAxle(id, 1.2, stats.rod!)!).getSize(new THREE.Vector3());
      expect(size.x).toBeGreaterThan(1.1);
      expect(size.x).toBeLessThan(1.3);
    }
  });
});
