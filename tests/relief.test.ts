/**
 * The lumps in the road: the height itself, and a bump rig that rolls real
 * vehicles over it (real Rapier, no renderer) to check they work their
 * suspension, stay on their wheels, and that squishy tyres ride softer.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { makeBuild } from '../src/core/build';
import type { GameContext, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { createLayout } from '../src/track/layout';
import { createProfile } from '../src/track/profile';
import { createRelief, RELIEF_MAX } from '../src/track/relief';
import { createVehicleModule } from '../src/vehicle';

describe('road lumps', () => {
  it('are repeatable, never negative, bounded, gentle, and flat at the start and under flat gadgets', () => {
    const layout = createLayout(5, createProfile(5));
    const relief = createRelief(5, layout, 5);
    const again = createRelief(5, createLayout(5, createProfile(5)), 5);
    let tallest = 0;
    let steepest = 0;
    // Logs are meant to be sharp (log.ts): the rest of the road is checked around them.
    const logs = layout.between(0, 1600).filter((p) => p.kind === 'log');
    // So are road works' gravel and spoil heap (roadwork.ts, checked in roadwork.test.ts).
    const works = layout.between(0, 1600).filter((p) => p.kind === 'roadwork');
    for (let z = -5; z < 1500; z += 0.37) {
      for (const x of [-4, -1.3, 0, 2.2, 4.5]) {
        const h = relief(x, z);
        expect(h).toBe(again(x, z));
        expect(h).toBeGreaterThanOrEqual(0);
        if (logs.some((p) => Math.abs(z - (p.z + p.length / 2)) < 2.2)) continue;
        if (works.some((p) => z > p.z - 1 && z < p.z + p.length + 1)) continue;
        tallest = Math.max(tallest, h);
        steepest = Math.max(steepest, Math.abs(relief(x, z + 0.1) - h) / 0.1, Math.abs(relief(x + 0.1, z) - h) / 0.1);
      }
    }
    expect(tallest).toBeGreaterThan(0.05);
    expect(tallest).toBeLessThanOrEqual(RELIEF_MAX);
    // Nothing a wheel has to climb like a kerb.
    expect(steepest).toBeLessThan(0.35);
    expect(relief(0, 0)).toBe(0);
    expect(relief(1, 3)).toBe(0);
    const pad = layout.between(0, 400).find((p) => p.kind === 'booster')!;
    expect(relief(0.5, pad.z + pad.length / 2)).toBe(0);
    expect(createRelief(6, layout, 5)(1, 200)).not.toBe(relief(1, 200));
  });
});

/** Rolls a build 230 m down a gentle, lumpy slope and reports how it rode. */
async function bumpRig(build: VehicleBuild, lumpy: boolean) {
  const physics = await createPhysics();
  const ctx = { bus: createEventBus(), physics, assets: createNullAssets(), scene: new THREE.Scene(), game: {} } as unknown as GameContext;
  const grade = 0.1;
  const pitch = Math.atan(grade);
  const length = 300;
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch);
  const ground = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  ground.userData = { kind: 'track' };
  const middle = length / 2 - 10;
  const centre = new THREE.Vector3(0, -0.5, 0).applyQuaternion(tilt).add(new THREE.Vector3(0, -grade * middle, middle));
  const slippery = (desc: RAPIER.ColliderDesc): RAPIER.ColliderDesc => desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
  physics.world.createCollider(slippery(RAPIER.ColliderDesc.cuboid(6, 0.5, (length / 2) * Math.hypot(1, grade)).setTranslation(centre.x, centre.y, centre.z).setRotation(tilt).setFriction(0.3)), ground);
  for (const side of [-1, 1]) physics.world.createCollider(slippery(RAPIER.ColliderDesc.cuboid(1, 40, length / 2).setTranslation(side * 6, -grade * middle, middle).setFriction(0)), ground);
  if (lumpy) physics.relief.set(createRelief(77, { between: () => [] }, 5));

  const vehicle = createVehicleModule(ctx).spawn(build, { position: { x: 0, y: 0, z: 0 }, pitch });
  const mass = vehicle.chassis.mass();
  vehicle.applyImpulse({ x: 0, y: -mass * 15 * Math.sin(pitch), z: mass * 15 * Math.cos(pitch) });
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt);
  let steps = 0;
  let airborne = 0;
  let heave = 0;
  let rocking = 0;
  let before = 0;
  for (let s = 0; s < 60 * 40 && vehicle.position().z < 230; s++) {
    vehicle.fixedUpdate(physics.fixedDt);
    physics.step();
    const v = vehicle.velocity();
    const off = v.x * up.x + v.y * up.y + v.z * up.z;
    if (vehicle.position().z > 20) {
      steps++;
      if (vehicle.isAirborne()) airborne++;
      heave += ((off - before) / physics.fixedDt) ** 2;
      const w = vehicle.chassis.angvel();
      rocking += w.x * w.x + w.z * w.z;
    }
    before = off;
  }
  return {
    z: vehicle.position().z,
    airborne: airborne / steps,
    /** RMS acceleration off the road, in g. */
    heave: Math.sqrt(heave / steps) / 9.81,
    /** RMS pitching and rolling, rad/s. */
    rocking: Math.sqrt(rocking / steps),
  };
}

describe('the bump rig', () => {
  it('makes a vehicle work its suspension over the lumps without leaving the ground', async () => {
    const build = makeBuild('fridge', 'pizza-pan', 2);
    const smooth = await bumpRig(build, false);
    const lumpy = await bumpRig(build, true);
    expect(smooth.heave).toBeLessThan(0.02);
    expect(lumpy.z).toBeGreaterThan(229);
    expect(lumpy.heave).toBeGreaterThan(0.08);
    expect(lumpy.heave).toBeLessThan(0.6);
    expect(lumpy.rocking).toBeGreaterThan(0.08);
    expect(lumpy.airborne).toBeLessThan(0.02);
  }, 60_000);

  it('rides softer on squishy tyres than on rigid wheels', async () => {
    const rigid = await bumpRig(makeBuild('fridge', 'pizza-pan', 2), true);
    const squishy = await bumpRig(makeBuild('fridge', 'bike-tire', 2), true);
    expect(squishy.heave).toBeLessThan(rigid.heave * 0.9);
  }, 60_000);
});
