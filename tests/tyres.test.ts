/**
 * Tyres that feel their load (src/vehicle/tyre.ts): the same wheel squashes, drags and
 * bursts differently under different vehicles, and sharing the load between more wheels helps.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { makeAttachment, makeBuild } from '../src/core/build';
import type { GameContext, PartId, SideMount, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import type { GameEvents } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { createVehicleModule } from '../src/vehicle';
import { wheelStats } from '../src/vehicle/catalogue';
import { createCorner, ratedLoad, tyreFeel } from '../src/vehicle/tyre';

const donut = wheelStats('pool-donut')!;
const bike = wheelStats('bike-tire')!;
const mount = (part: PartId, side: -1 | 1, z: number): SideMount => ({ part, side, z });
const build = (frame: PartId, wheels: PartId, extraWheels: SideMount[] = []): VehicleBuild => makeBuild(frame, wheels, 3, [], undefined, { extraWheels });

const uprightOf = (r: { x: number; y: number; z: number; w: number }): number => new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).y;

/** Sets a build down on flat ground and reports how squashed its tyres are once it has settled. */
async function settle(vehicleBuild: VehicleBuild, drop = 0, seconds = 3) {
  const physics = await createPhysics();
  const bus = createEventBus();
  const scene = new THREE.Scene();
  const ctx = { bus, physics, assets: createNullAssets(), scene } as unknown as GameContext;
  const ground = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 100).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
  physics.step();
  const vehicle = createVehicleModule(ctx).spawn(vehicleBuild, { position: { x: 0, y: drop, z: 0 }, pitch: 0 });
  const impacts: GameEvents['vehicle:impact'][] = [];
  bus.on('vehicle:impact', (impact) => impacts.push(impact));
  for (let i = 0; i < seconds * 60; i++) {
    vehicle.fixedUpdate(physics.fixedDt);
    physics.step();
    vehicle.update(physics.fixedDt);
  }
  // The looks squash each wheel from the bottom: scale.y = 1 - squash / (2 radius).
  const squashes: number[] = [];
  const bySide = { left: 0, right: 0 };
  scene.traverse((object) => {
    if (object.name !== 'wheel') return;
    squashes.push(1 - object.scale.y);
    bySide[object.position.x < 0 ? 'left' : 'right'] += 1 - object.scale.y;
  });
  const r = vehicle.chassis.rotation();
  // Body roll: how far the frame's right-hand side has dipped, radians.
  const roll = Math.asin(-new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).y);
  const flat = (radius: number, squish: number): number => Math.max(...squashes) * 2 * radius / squish;
  return { vehicle, impacts, flat, bySide, roll, upright: uprightOf(vehicle.chassis.rotation()) };
}

describe('tyre model', () => {
  it('rates air tyres by pressure and size: a pool ring carries far less than a bike tyre', () => {
    expect(ratedLoad(donut)).toBeGreaterThan(10);
    expect(ratedLoad(donut)).toBeLessThan(40);
    expect(ratedLoad(bike)).toBeGreaterThan(ratedLoad(donut) * 5);
    expect(ratedLoad(wheelStats('pizza-pan')!)).toBe(Infinity);
  });

  it('splits the squash between spring and tyre so both push equally', () => {
    const corner = createCorner({ stiffness: 4000, travel: 0.12 }, donut, 100000);
    const s = corner.squash(0.1);
    expect(s.spring + s.tyre).toBeCloseTo(0.1, 5);
    expect(s.tyre).toBeGreaterThan(0.02);
    expect(s.force).toBeCloseTo(4000 * s.spring, 0);
    // More load, more squash, and the settle point carries exactly the load.
    const light = corner.settle(60);
    const heavy = corner.settle(300);
    expect(heavy).toBeGreaterThan(light);
    expect(corner.squash(heavy).force).toBeCloseTo(300, 0);
    expect(corner.squash(heavy).tyre).toBeGreaterThan(corner.squash(light).tyre * 3);
  });

  it('a squashed air tyre loses its bounce and drags; a burst one runs on the rim', () => {
    const round = tyreFeel(donut, 0, false);
    const squashed = tyreFeel(donut, 0.9, false);
    expect(squashed.bounce).toBeLessThan(round.bounce * 0.6);
    expect(squashed.roll).toBeGreaterThan(round.roll * 2);
    expect(squashed.cornering).toBeLessThan(round.cornering);
    const burst = tyreFeel(donut, 1, true);
    expect(burst.roll).toBeGreaterThan(squashed.roll);
    expect(burst.grip).toBeLessThan(1);
  });
});

describe('load on the tyres, in the physics', () => {
  it('donuts barely dent under a cardboard box and sag under a fridge, and eight share a fridge better than four', async () => {
    const box = await settle(build('cardboard-box', 'pool-donut'));
    const fridge = await settle(build('fridge', 'pool-donut'));
    const eight = await settle(build('fridge', 'pool-donut', [mount('pool-donut', -1, 0.2), mount('pool-donut', 1, 0.2), mount('pool-donut', -1, -0.2), mount('pool-donut', 1, -0.2)]));
    const r = donut.radius;
    const s = donut.squish;
    expect(box.flat(r, s)).toBeLessThan(0.3);
    expect(fridge.flat(r, s)).toBeGreaterThan(0.5);
    expect(eight.flat(r, s)).toBeLessThan(fridge.flat(r, s) * 0.8);
    for (const sim of [box, fridge, eight]) expect(sim.upright).toBeGreaterThan(0.95);
  });

  it('lopsided weight squashes that side harder, so soft tyres lean the vehicle over further than stiff ones', async () => {
    const lopsided = (wheels: PartId): VehicleBuild => makeBuild('twin-bed-frame', wheels, 3, [makeAttachment('anvil', { x: 0.4, y: 0.3, z: 0 }), makeAttachment('cinder-block', { x: 0.4, y: 0.3, z: 0.4 })]);
    const soft = await settle(lopsided('pool-donut'));
    const stiff = await settle(lopsided('bike-tire'));
    expect(soft.bySide.right).toBeGreaterThan(soft.bySide.left * 1.5);
    expect(soft.roll).toBeGreaterThan(stiff.roll + 0.01);
    expect(soft.roll).toBeGreaterThan(0.02);
  });

  it('bike tyres hardly notice the same fridge', async () => {
    const fridge = await settle(build('fridge', 'bike-tire'));
    expect(fridge.flat(bike.radius, bike.squish)).toBeLessThan(0.25);
  });

  it('a vending machine dropped on donuts bursts them; a cardboard box dropped the same way does not', async () => {
    const heavy = await settle(build('vending-machine', 'pool-donut'), 2.5, 2);
    const light = await settle(build('cardboard-box', 'pool-donut'), 2.5, 2);
    const pops = (sim: typeof heavy): number => sim.impacts.filter((i) => i.material === 'rubber' && i.strength === 0.9).length;
    expect(pops(heavy)).toBeGreaterThan(0);
    expect(pops(light)).toBe(0);
  });
});
