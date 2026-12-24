/**
 * The rider is looks only, so these check the parts that can go wrong
 * without a screen: the body's springs, where it holds on, and who rides.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CHARACTERS, characterFor, riderOf } from '../src/riders';
import { sculptRider } from '../src/riders/cast';
import { sculpt } from '../src/riders/people';
import { ROSTER } from '../src/riders/roster';
import { findMount } from '../src/riders/mount';
import { RiderMotion } from '../src/riders/motion';
import type { ChassisSample } from '../src/riders/motion';

const SIZE = { height: 1.5, torso: 0.44, arm: 0.34, leg: 0.77, shoulder: 0.12 };
const DT = 1 / 60;

function motion(): RiderMotion {
  const m = new RiderMotion();
  m.size = 1.5;
  m.rest.set(0, 0.4, -0.2);
  m.anchor.set(0, 0.3, 0.5);
  m.reach = 0.76;
  return m;
}

const sample = (vy: number, airborne = false, vz = 0): ChassisSample => ({
  rotation: { x: 0, y: 0, z: 0, w: 1 },
  velocity: { x: 0, y: vy, z: vz },
  spin: { x: 0, y: 0, z: 0 },
  airborne,
});

describe('rider motion', () => {
  it('sits still on a still vehicle', () => {
    const m = motion();
    for (let i = 0; i < 240; i++) m.step(DT, sample(0));
    expect(m.offset.length()).toBeLessThan(0.03);
    expect(m.lift).toBe(0);
    expect(m.panic).toBeLessThan(0.05);
  });

  it('floats off when the vehicle drops away, and comes back down after', () => {
    const m = motion();
    let vy = 0;
    for (let i = 0; i < 45; i++) m.step(DT, sample((vy -= 9.81 * DT), true));
    expect(m.offset.y).toBeGreaterThan(0.1);
    expect(m.lift).toBeGreaterThan(0.5);
    expect(m.panic).toBeGreaterThan(0.3);
    for (let i = 0; i < 300; i++) m.step(DT, sample(vy));
    expect(m.offset.y).toBeLessThan(0.03);
    expect(m.lift).toBe(0);
  });

  it('never lets the hips out of reach of the hands, whatever hits it', () => {
    const m = motion();
    let worst = 0;
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) m.kick(1, i % 40 ? 1 : -1);
      m.step(DT, {
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        velocity: { x: Math.sin(i) * 30, y: Math.cos(i * 1.7) * 30, z: 25 },
        spin: { x: 8 * Math.sin(i * 0.1), y: 3, z: 6 },
        airborne: i % 3 === 0,
      });
      worst = Math.max(worst, m.rest.clone().add(m.offset).distanceTo(m.anchor));
      expect(Number.isFinite(m.offset.lengthSq() + m.dangle.lengthSq() + m.panic)).toBe(true);
    }
    expect(worst).toBeLessThanOrEqual(m.reach + 1e-6);
    expect(m.panic).toBeLessThanOrEqual(1);
  });

  it('ignores a broken sample', () => {
    const m = motion();
    m.step(DT, { ...sample(0), velocity: { x: NaN, y: 0, z: 0 } });
    m.step(0, sample(0));
    expect(m.offset.length()).toBe(0);
  });
});

function vehicleOf(...boxes: Array<[size: [number, number, number], at: [number, number, number]]>): THREE.Group {
  const vehicle = new THREE.Group();
  const body = new THREE.Group();
  const frame = new THREE.Group();
  frame.name = 'frame';
  for (const [size, at] of boxes) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size));
    mesh.position.set(...at);
    frame.add(mesh);
  }
  body.add(frame);
  // Anywhere, at any angle: the perch is measured in the vehicle's own space.
  body.position.set(3, 40, 120);
  body.rotation.set(0.5, 0.2, 0.1);
  vehicle.add(body);
  return vehicle;
}

describe('finding a perch', () => {
  it('lies on a flat deck with both hands on it, ahead of the hips', () => {
    const mount = findMount(vehicleOf([[0.9, 0.1, 2], [0, 0, 0]]), SIZE);
    expect(mount.kind).toBe('deck');
    expect(mount.hips.y).toBeGreaterThan(0.05);
    expect(mount.hips.y).toBeLessThan(0.3);
    for (const grip of mount.grips) {
      expect(grip.z).toBeGreaterThan(mount.hips.z + 0.3);
      expect(grip.z).toBeLessThanOrEqual(1);
      expect(Math.abs(grip.x)).toBeLessThanOrEqual(0.47);
    }
    expect(mount.grips[0].x).toBeLessThan(0);
    expect(mount.grips[1].x).toBeGreaterThan(0);
  });

  it('sits down inside a hollow frame and holds the rim', () => {
    const tub = vehicleOf(
      [[0.8, 0.06, 1.7], [0, -0.23, 0]], // floor
      [[0.06, 0.52, 1.7], [-0.37, 0, 0]],
      [[0.06, 0.52, 1.7], [0.37, 0, 0]],
    );
    const mount = findMount(tub, SIZE);
    expect(mount.kind).toBe('tub');
    expect(mount.hips.y).toBeLessThan(0);
    expect(mount.grips[0].y).toBeCloseTo(0.26, 2);
    expect(mount.feet).not.toBeNull();
  });
});

describe('the sculpted cast', () => {
  it.each(ROSTER.map((c) => [c.id, c] as const))('%s can be posed, stands on the ground and holds on', (_id, character) => {
    const rider = sculptRider(character)!;
    expect(rider).not.toBeNull();
    const mesh = rider.rig.model.getObjectByName('person') as THREE.SkinnedMesh;
    const { position, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    // Light enough for phones, and every corner fully held by its bones.
    expect(position!.count / 3).toBeLessThan(6000);
    for (let i = 0; i < skinWeight!.count; i += 7) {
      const total = skinWeight!.getX(i) + skinWeight!.getY(i) + skinWeight!.getZ(i) + skinWeight!.getW(i);
      expect(total).toBeCloseTo(1, 4);
    }
    rider.rig.model.updateMatrixWorld(true);
    let lowest = Infinity;
    const p = new THREE.Vector3();
    for (let i = 0; i < position!.count; i++) lowest = Math.min(lowest, mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).y / rider.scale);
    expect(Math.abs(lowest)).toBeLessThan(0.05);

    const vehicle = vehicleOf([[0.9, 0.1, 2], [0, 0, 0]]);
    vehicle.position.set(0, 0, 0);
    vehicle.children[0]!.position.set(0, 0, 0);
    vehicle.children[0]!.rotation.set(0, 0, 0);
    const mount = findMount(vehicle, rider.size);
    rider.sit(mount);
    for (let i = 0; i < 30; i++) rider.update(DT, { ...sample(0), position: { x: 0, y: 0, z: 0 } });
    for (const arm of rider.rig.arms) {
      const hand = new THREE.Vector3().setFromMatrixPosition(arm.end!.matrixWorld);
      expect(hand.distanceTo(mount.grips[arm.side < 0 ? 0 : 1])).toBeLessThan(0.08);
    }
  });

  it('has no look for an unknown id', () => {
    expect(sculpt('lawn-chair')).toBeNull();
    expect(sculpt('constructor')).toBeNull();
  });
});

describe('who rides', () => {
  it('ships at least the two starting characters', () => {
    expect(CHARACTERS).toContain('business-man');
    expect(CHARACTERS).toContain('punk');
  });

  it('gives a build the same rider every time, and different builds different riders', () => {
    const names = ['a', 'b', 'c'];
    expect(characterFor(1234, names)).toBe(characterFor(1234, names));
    const seen = new Set<string | null>();
    for (let seed = 0; seed < 60; seed++) seen.add(characterFor(seed, names));
    expect(seen.size).toBe(3);
    expect(characterFor(1, [])).toBeNull();
  });

  it('rides the picked character, and falls back to the seed for random or unknown ones', () => {
    expect(riderOf({ seed: 7, rider: 'polly-ester' })).toBe('polly-ester');
    expect(riderOf({ seed: 7 })).toBe(characterFor(7));
    expect(riderOf({ seed: 7, rider: 'lawn-chair' })).toBe(characterFor(7));
  });

  it('has a full roster, each with a unique id, name and tagline', () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(8);
    for (const key of ['id', 'name', 'tagline'] as const) expect(new Set(ROSTER.map((c) => c[key])).size).toBe(ROSTER.length);
    for (const c of ROSTER) {
      expect(c.id).toMatch(/^[a-z0-9-]+$/);
      expect(c.height).toBeGreaterThan(1.3);
      expect(c.height).toBeLessThan(1.7);
    }
  });
});
