import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { drawBody, drawSpring, drawWheel } from '../src/vehicle/art';
import { FRAME_ART } from '../src/vehicle/art/frames';
import { PLANK_ART } from '../src/vehicle/art/planks';
import { WHEEL_ART } from '../src/vehicle/art/wheels';
import { FRAMES, WHEELS, WINGS } from '../src/vehicle/catalogue';

const bounds = (mesh: THREE.Mesh): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
const triangles = (mesh: THREE.Mesh): number => mesh.geometry.getAttribute('position').count / 3;

/** Phones draw a dozen wheels, a frame and a pile of junk at once, twice over with shadows. */
const MOST_TRIANGLES = 5000;

function check(id: string, mesh: THREE.Mesh, half: readonly number[], spare: readonly number[]): void {
  const { min, max } = bounds(mesh);
  for (let axis = 0; axis < 3; axis++) {
    const [low, high] = [min.getComponent(axis), max.getComponent(axis)];
    // Reaches the edges of its physics box, give or take, and does not stray far beyond them.
    expect(high - low, `${id} fills axis ${axis}`).toBeGreaterThan(half[axis]! * 2 * 0.93 - 0.004);
    expect(high, `${id} sticks out of axis ${axis}`).toBeLessThan(half[axis]! + spare[axis]!);
    expect(-low, `${id} sticks out of axis ${axis}`).toBeLessThan(half[axis]! + spare[axis]!);
  }
  expect(triangles(mesh), `${id} triangles`).toBeLessThan(MOST_TRIANGLES);
  for (const name of ['position', 'normal', 'color', 'finish', 'grainAt']) {
    expect(mesh.geometry.getAttribute(name).array.every(Number.isFinite), `${id} ${name}`).toBe(true);
  }
}

describe('code-drawn vehicle art', () => {
  it('draws every frame, wheel and side plank', () => {
    expect(Object.keys(FRAME_ART).sort()).toEqual(FRAMES.map((part) => part.id).sort());
    expect(Object.keys(WHEEL_ART).sort()).toEqual(WHEELS.map((part) => part.id).sort());
    expect(Object.keys(PLANK_ART).sort()).toEqual(WINGS.map((part) => part.id).sort());
  });

  it('keeps frames to the size of their physics, bar small trims', () => {
    // Up: a door knob, taps, the table-tennis net. Forward: the vent pipe.
    for (const { id, stats } of FRAMES) check(id, drawBody(id, stats.half)!, stats.half, [0.035, 0.2, id === 'porta-potty' ? 0.2 : 0.05]);
  });

  it('keeps side planks to the size of their physics', () => {
    for (const { id, stats } of WINGS) check(id, drawBody(id, [stats.span / 2, stats.thickness / 2, stats.chord / 2])!, [stats.span / 2, stats.thickness / 2, stats.chord / 2], [0.01, 0.09, 0.01]);
  });

  it('draws wheels with their rim where the physics rolls them', () => {
    for (const { id, stats } of WHEELS) {
      // The toilet seat is narrower one way round: that is its wobble.
      const across = id === 'toilet-seat' ? stats.radius * 0.88 : stats.radius;
      check(id, drawWheel(id, stats), [stats.width / 2, stats.radius, across], [0.035, 0.015, 0.015]);
    }
  });

  it('shares one drawing between copies, which disposeObject leaves alone', () => {
    const [one, two] = [drawWheel('bike-tire', WHEELS[0]!.stats), drawWheel('bike-tire', WHEELS[0]!.stats)];
    expect(one).not.toBe(two);
    expect(one.geometry).toBe(two.geometry);
    expect(one.userData.sharedAsset).toBe(true);
  });

  it('draws the spring a metre tall, ready to be squashed to fit', () => {
    const { min, max } = bounds(drawSpring());
    expect(max.y).toBeCloseTo(0, 1);
    expect(min.y).toBeCloseTo(-1, 1);
  });
});
