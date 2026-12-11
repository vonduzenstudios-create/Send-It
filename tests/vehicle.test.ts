/**
 * The vehicle area: the catalogue, and the physics measured on a plain test
 * slope (real Rapier, no renderer, no track or gadgets), so a change in
 * another area cannot change these numbers.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { makeAttachment, makeBuild } from '../src/core/build';
import type { GameContext, PartId, PartKind, Vehicle, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import type { GameEvents } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { createVehicleModule } from '../src/vehicle';
import { AXLES, catalogue, FRAMES, JUNK, SEATS, WHEELS } from '../src/vehicle/catalogue';

/** A long, wide plane tilted downhill by `slope` radians, with the vehicle sitting on it at the origin. */
async function onSlope(build: VehicleBuild, slope: number, drop = 0) {
  const physics = await createPhysics();
  const bus = createEventBus();
  const ctx = { bus, physics, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), slope);
  const ground = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setRotation(tilt));
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 300).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
  physics.step();
  const module = createVehicleModule(ctx);
  const vehicle = module.spawn(build, { position: { x: 0, y: drop, z: 0 }, pitch: slope });
  const impacts: GameEvents['vehicle:impact'][] = [];
  bus.on('vehicle:impact', (impact) => impacts.push(impact));
  const run = (seconds: number, each?: (v: Vehicle) => void): void => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      vehicle.fixedUpdate(physics.fixedDt);
      physics.step();
      each?.(vehicle);
    }
  };
  /** Distance travelled down the slope. */
  const travelled = (): number => vehicle.position().z / Math.cos(slope);
  const upright = (): number => {
    const r = vehicle.chassis.rotation();
    return new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).dot(new THREE.Vector3(0, 1, 0).applyQuaternion(tilt));
  };
  return { physics, bus, module, vehicle, run, travelled, upright, impacts };
}

const SLOPE = 0.2;
const plain = (frame: PartId, axle: PartId, wheels: PartId): VehicleBuild => makeBuild(frame, axle, wheels, null, 7);

describe('parts catalogue', () => {
  it('has the agreed range of parts', () => {
    expect(FRAMES.length).toBeGreaterThanOrEqual(6);
    expect(WHEELS.length).toBeGreaterThanOrEqual(6);
    expect(AXLES.length).toBeGreaterThanOrEqual(5);
    expect(SEATS.length).toBeGreaterThanOrEqual(3);
    expect(JUNK.length).toBeGreaterThanOrEqual(8);
    for (const id of ['twin-bed-frame', 'fridge', 'cardboard-box', 'bathtub', 'pallet', 'bike-tire', 'pizza-pan', 'toilet-seat', 'toy-wheel-small', 'toy-wheel-medium', 'toy-wheel-large', 'rolling-pin', 'broom', 'hockey-stick', 'pool-noodle', 'baseball-bat']) {
      expect(catalogue.get(id), id).toBeDefined();
    }
  });

  it('uses permanent, well-formed, unique ids', () => {
    const all = (['frame', 'axle', 'wheel', 'seat', 'junk'] as PartKind[]).flatMap((kind) => catalogue.parts(kind));
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const part of all) expect(part.id).toMatch(/^[a-z0-9-]+$/);
  });

  it('accepts a different wheel on each corner, and rejects a bad one', () => {
    const build = plain('pallet', 'broom', 'bike-tire');
    expect(catalogue.isValid({ ...build, wheelSet: ['bike-tire', 'pizza-pan', 'stop-sign', 'cheese-wheel'] } as VehicleBuild)).toBe(true);
    expect(catalogue.isValid({ ...build, wheelSet: ['bike-tire', 'pizza-pan', 'anvil', 'cheese-wheel'] } as VehicleBuild)).toBe(false);
  });
});

describe('vehicle physics', () => {
  it('assembles every frame, axle and wheel into something that rolls and stays upright', async () => {
    const builds = [
      ...FRAMES.map((f) => plain(f.id, 'baseball-bat', 'toy-wheel-large')),
      ...AXLES.map((a) => plain('twin-bed-frame', a.id, 'toy-wheel-medium')),
      ...WHEELS.map((w) => plain('pallet', 'hockey-stick', w.id)),
      ...SEATS.map((s) => makeBuild('pallet', 'broom', 'bike-tire', s.id, 3)),
    ];
    for (const build of builds) {
      const label = `${build.frame}/${build.axle}/${build.wheels}/${build.seat}`;
      const sim = await onSlope(build, SLOPE);
      sim.run(6);
      expect(sim.travelled(), label).toBeGreaterThan(15);
      expect(sim.upright(), label).toBeGreaterThan(0.9);
      expect(Math.abs(sim.vehicle.position().x), label).toBeLessThan(3);
      sim.vehicle.dispose();
      expect(sim.physics.world.bodies.len()).toBe(1); // only the ground is left
    }
  }, 120_000);

  it('sits still on the start line, held or not, without sinking or hopping', async () => {
    for (const build of [plain('fridge', 'pool-noodle', 'inner-tube'), plain('cardboard-box', 'crowbar', 'pizza-pan'), plain('bathtub', 'hockey-stick', 'bike-tire')]) {
      const sim = await onSlope(build, 0);
      const y0 = sim.vehicle.position().y;
      let lowest = y0;
      let highest = y0;
      sim.run(3, (v) => {
        lowest = Math.min(lowest, v.position().y);
        highest = Math.max(highest, v.position().y);
      });
      expect(highest - y0).toBeLessThan(0.02);
      expect(y0 - lowest).toBeLessThan(0.06);
      expect(sim.vehicle.speed()).toBeLessThan(0.1);
      expect(Math.abs(sim.vehicle.position().z)).toBeLessThan(0.05);
    }
  });

  it('lands heavily: after a drop it settles without bouncing back up', async () => {
    for (const build of [plain('fridge', 'baseball-bat', 'toy-wheel-large'), plain('twin-bed-frame', 'broom', 'bike-tire'), plain('pallet', 'rolling-pin', 'cheese-wheel')]) {
      const sim = await onSlope(build, 0, 0.5);
      const heights: number[] = [];
      sim.run(4, (v) => heights.push(v.position().y));
      const rest = heights[heights.length - 1]!;
      const landed = heights.findIndex((y) => y <= rest + 0.005);
      const rebound = Math.max(...heights.slice(landed)) - rest;
      // Dropped from half a metre, it never comes back up more than a few centimetres.
      expect(rebound).toBeLessThan(0.06);
      expect(sim.upright()).toBeGreaterThan(0.99);
      // It is at rest two seconds after landing.
      expect(Math.abs(heights[landed + 120]! - rest)).toBeLessThan(0.003);
    }
  });

  it('bouncy tyres do bounce more than dead ones', async () => {
    const rebound = async (wheels: PartId): Promise<number> => {
      const sim = await onSlope(plain('pallet', 'hockey-stick', wheels), 0, 0.5);
      const heights: number[] = [];
      sim.run(4, (v) => heights.push(v.position().y));
      const rest = heights[heights.length - 1]!;
      return Math.max(...heights.slice(heights.findIndex((y) => y <= rest))) - rest;
    };
    expect(await rebound('inner-tube')).toBeGreaterThan((await rebound('pizza-pan')) + 0.01);
  });

  it('a soft axle sags further under the same extra weight than a stiff one', async () => {
    const sag = async (axle: PartId): Promise<number> => {
      const rideHeight = async (anvils: number): Promise<number> => {
        const load = Array.from({ length: anvils }, (_, i) => makeAttachment('anvil', { x: i ? 0.2 : -0.2, y: 0, z: 0 }));
        const sim = await onSlope(makeBuild('pallet', axle, 'toy-wheel-large', null, 7, load), 0);
        sim.run(3);
        return sim.vehicle.position().y;
      };
      return (await rideHeight(0)) - (await rideHeight(2));
    };
    const stiff = await sag('crowbar');
    const soft = await sag('broom');
    expect(stiff).toBeGreaterThan(0.002);
    expect(soft).toBeGreaterThan(stiff * 2.5);
  });

  it('heavy and slim beats light and boxy down the same hill', async () => {
    const distance = async (build: VehicleBuild): Promise<number> => {
      const sim = await onSlope(build, SLOPE);
      sim.run(12);
      return sim.travelled();
    };
    const box = await distance(plain('cardboard-box', 'baseball-bat', 'toy-wheel-large'));
    const tub = await distance(plain('bathtub', 'baseball-bat', 'toy-wheel-large'));
    const door = await distance(plain('old-door', 'baseball-bat', 'toy-wheel-large'));
    expect(tub).toBeGreaterThan(box * 1.25);
    expect(door).toBeGreaterThan(box * 1.25);
    // Ballast helps a light frame.
    const loaded = await distance(makeBuild('cardboard-box', 'baseball-bat', 'toy-wheel-large', null, 7, [makeAttachment('anvil', { x: 0, y: 0, z: 0 })]));
    expect(loaded).toBeGreaterThan(box * 1.15);
  });

  it('wheels differ: free-rolling ones go further than draggy or lumpy ones', async () => {
    const distance = async (wheels: PartId): Promise<number> => {
      const sim = await onSlope(plain('twin-bed-frame', 'rolling-pin', wheels), 0.06);
      sim.run(15);
      return sim.travelled();
    };
    const bike = await distance('bike-tire');
    const cheese = await distance('cheese-wheel');
    const toilet = await distance('toilet-seat');
    expect(bike).toBeGreaterThan(cheese * 1.2);
    expect(bike).toBeGreaterThan(toilet * 1.2);
  });

  it('comes to a complete stop on the flat', async () => {
    const sim = await onSlope(plain('pallet', 'broom', 'toy-wheel-small'), 0);
    sim.vehicle.applyImpulse({ x: 0, y: 0, z: 6 * sim.vehicle.chassis.mass() });
    sim.run(1);
    expect(sim.vehicle.speed()).toBeGreaterThan(3);
    sim.run(40);
    expect(sim.vehicle.speed()).toBeLessThan(0.1);
    const z = sim.vehicle.position().z;
    sim.run(2);
    expect(Math.abs(sim.vehicle.position().z - z)).toBeLessThan(0.01);
  });

  it('junk off to one side makes it lean and pull that way', async () => {
    const withAnvil = async (x: number) => {
      const sim = await onSlope(makeBuild('twin-bed-frame', 'broom', 'toy-wheel-large', null, 7, [makeAttachment('anvil', { x, y: 0.28, z: 0 })]), SLOPE);
      sim.run(5);
      const r = sim.vehicle.chassis.rotation();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
      return { lean: -right.y, com: sim.vehicle.chassis.localCom().x };
    };
    const right = await withAnvil(0.4);
    const left = await withAnvil(-0.4);
    expect(right.com).toBeGreaterThan(0.1);
    expect(left.com).toBeLessThan(-0.1);
    expect(right.lean).toBeGreaterThan(0.01);
    expect(left.lean).toBeLessThan(-0.01);
  });

  it('top-heavy vehicles roll over when shoved sideways, low ones do not', async () => {
    const shove = async (build: VehicleBuild): Promise<number> => {
      const sim = await onSlope(build, 0);
      sim.run(0.5);
      sim.vehicle.applyImpulse({ x: 4.5 * sim.vehicle.chassis.mass(), y: 0, z: 0 });
      let least = 1;
      sim.run(3, () => (least = Math.min(least, sim.upright())));
      return least;
    };
    const stack = [0.5, 0.75, 1.0].map((y) => makeAttachment('anvil', { x: 0, y, z: 0 }));
    const low = await shove(makeBuild('pallet', 'rolling-pin', 'toy-wheel-large', null, 7, [makeAttachment('anvil', { x: 0, y: -0.1, z: 0 })]));
    const tall = await shove(makeBuild('pallet', 'rolling-pin', 'toy-wheel-large', 'bar-stool', 7, stack));
    expect(low).toBeGreaterThan(0.8);
    expect(tall).toBeLessThan(0.3);
  });

  it('slippery wheels slide further sideways than grippy ones', async () => {
    const slide = async (wheels: PartId): Promise<number> => {
      const sim = await onSlope(makeBuild('pallet', 'rolling-pin', wheels, null, 7, [makeAttachment('anvil', { x: 0, y: -0.1, z: 0 })]), 0);
      sim.run(0.5);
      sim.vehicle.applyImpulse({ x: 3 * sim.vehicle.chassis.mass(), y: 0, z: 0 });
      sim.run(3);
      return Math.abs(sim.vehicle.position().x);
    };
    expect(await slide('pizza-pan')).toBeGreaterThan((await slide('toy-wheel-large')) * 1.5);
  });

  it('survives the heaviest possible build without blowing up', async () => {
    const pile = Array.from({ length: 64 }, (_, i) => makeAttachment('anvil', { x: (i % 4) * 0.2 - 0.3, y: 0.4 + Math.floor(i / 16) * 0.22, z: (Math.floor(i / 4) % 4) * 0.3 - 0.45 }));
    const sim = await onSlope(makeBuild('cardboard-box', 'pool-noodle', 'vinyl-record', null, 1, pile), SLOPE);
    let fastest = 0;
    sim.run(10, (v) => (fastest = Math.max(fastest, v.speed())));
    expect(sim.vehicle.chassis.mass()).toBeGreaterThan(2800);
    expect(Number.isFinite(sim.vehicle.position().z)).toBe(true);
    expect(fastest).toBeLessThan(60);
    expect(sim.vehicle.position().y).toBeGreaterThan(-200);
  });

  it('runs with a different wheel on each corner', async () => {
    const build = { ...plain('twin-bed-frame', 'baseball-bat', 'toy-wheel-large'), wheelSet: ['bike-tire', 'toy-wheel-small', 'cheese-wheel', 'pizza-pan'] } as VehicleBuild;
    const sim = await onSlope(build, SLOPE);
    sim.run(6);
    expect(sim.travelled()).toBeGreaterThan(10);
    expect(Number.isFinite(sim.vehicle.speed())).toBe(true);
    // The preview shows four wheels too.
    let wheels = 0;
    sim.module.createBuildPreview({ ...build, attachments: [] }).traverse((o) => (wheels += o.name === 'wheel' ? 1 : 0));
    expect(wheels).toBe(4);
  });

  it('says what got hit, for the impact sounds', async () => {
    const sim = await onSlope(plain('bathtub', 'crowbar', 'pizza-pan'), 0, 2);
    sim.run(2);
    expect(sim.impacts.length).toBeGreaterThan(0);
    expect(sim.impacts[0]!.strength).toBeGreaterThan(0.1);
    expect(['metal', 'ceramic']).toContain(sim.impacts[0]!.material);
  });

  it('is exactly repeatable', async () => {
    const once = async (): Promise<number> => {
      const sim = await onSlope(makeBuild('couch', 'pool-noodle', 'stop-sign', 'toilet', 99, [makeAttachment('crt-tv', { x: 0.3, y: 0.5, z: 0.1 })]), SLOPE);
      sim.run(8);
      return sim.vehicle.position().z + sim.vehicle.position().x;
    };
    expect(await once()).toBe(await once());
  });
});
