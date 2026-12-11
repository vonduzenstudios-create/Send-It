/** Wings, extra wheels and glued junk break off on hard knocks; the frame, axles and corner wheels never do. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { makeAttachment, makeBuild } from '../src/core/build';
import type { BodyTag, GameContext, SideMount, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import type { GameEvents } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { createVehicleModule } from '../src/vehicle';
import { DEFAULT_BREAK_AT, JUNK, WHEELS, WINGS, breakStrength } from '../src/vehicle/catalogue';

const mount = (part: string, side: -1 | 1, z: number): SideMount => ({ part, side, z });

/** A vehicle on flat ground, spawned `height` metres up so it can be dropped. */
async function dropped(build: VehicleBuild, height: number) {
  const physics = await createPhysics();
  const bus = createEventBus();
  const scene = new THREE.Scene();
  const ctx = { bus, physics, assets: createNullAssets(), scene } as unknown as GameContext;
  const ground = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 150).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
  physics.step();
  const vehicle = createVehicleModule(ctx).spawn(build, { position: { x: 0, y: height, z: 0 }, pitch: 0 });
  const breaks: GameEvents['vehicle:break'][] = [];
  bus.on('vehicle:break', (event) => breaks.push(event));
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      vehicle.fixedUpdate(physics.fixedDt);
      physics.step();
      vehicle.update(physics.fixedDt);
    }
  };
  const debris = (): RAPIER.RigidBody[] => {
    const found: RAPIER.RigidBody[] = [];
    physics.world.bodies.forEach((body) => {
      if ((body.userData as BodyTag | undefined)?.kind === 'debris') found.push(body);
    });
    return found;
  };
  return { physics, scene, vehicle, breaks, run, debris };
}

const loaded = (): VehicleBuild =>
  makeBuild(
    'twin-bed-frame',
    'broom',
    'toy-wheel-large',
    7,
    [makeAttachment('anvil', { x: 0.35, y: 0.3, z: 0.2 }), makeAttachment('smelly-sock', { x: -0.2, y: 0.2, z: -0.4 }), makeAttachment('crt-tv', { x: -0.1, y: 0.4, z: -0.6 })],
    undefined,
    { extraWheels: [mount('bike-tire', -1, 0), mount('bike-tire', 1, 0)], wings: [mount('wood-plank', -1, 0.2), mount('surfboard', 1, 0.2)] },
  );

describe('break strength', () => {
  it('is a property of each part, with a figure per kind for parts that do not set one', () => {
    expect(breakStrength('junk', { breakAt: 3 })).toBe(3);
    expect(breakStrength('junk', {})).toBe(DEFAULT_BREAK_AT.junk);
    expect(breakStrength('junk', { silly: true })).toBe(DEFAULT_BREAK_AT.silly);
    expect(breakStrength('wing', {})).toBe(DEFAULT_BREAK_AT.wing);
    expect(breakStrength('wheel', {})).toBe(DEFAULT_BREAK_AT.wheel);
    for (const part of [...JUNK, ...WINGS, ...WHEELS]) expect(breakStrength(part.kind, part.stats)).toBeGreaterThan(1);
  });
});

describe('breaking off', () => {
  it('leaves everything on when the vehicle is simply set down and rolls', async () => {
    const sim = await dropped(loaded(), 0);
    const mass = sim.vehicle.chassis.mass();
    sim.vehicle.applyImpulse({ x: 0, y: 0, z: 6 * mass });
    sim.run(6);
    expect(sim.breaks).toEqual([]);
    expect(sim.vehicle.chassis.mass()).toBeCloseTo(mass, 3);
    expect(sim.debris()).toHaveLength(0);
  });

  it('sheds wings, extra wheels and junk in a big crash, and keeps the frame, axles and four wheels', async () => {
    const sim = await dropped(loaded(), 60);
    const before = { mass: sim.vehicle.chassis.mass(), com: sim.vehicle.chassis.localCom().x, colliders: sim.vehicle.chassis.numColliders() };
    expect(before.com).toBeGreaterThan(0.05); // the anvil sits off to one side
    sim.run(6);

    // Everything that can come off did, each announced once with what it was.
    const kinds = sim.breaks.map((b) => b.kind).sort();
    expect(kinds).toEqual(['junk', 'junk', 'junk', 'wheel', 'wheel', 'wing', 'wing']);
    expect(sim.breaks.map((b) => b.partId).sort()).toEqual(['anvil', 'bike-tire', 'bike-tire', 'crt-tv', 'smelly-sock', 'surfboard', 'wood-plank']);
    for (const b of sim.breaks) {
      expect(b.mass).toBeGreaterThan(0);
      expect(typeof b.material).toBe('string');
    }

    // The vehicle is lighter by exactly what it lost, and its balance moved back to the middle.
    const lost = sim.breaks.reduce((sum, b) => sum + b.mass, 0);
    expect(sim.vehicle.chassis.mass()).toBeCloseTo(before.mass - lost, 2);
    expect(Math.abs(sim.vehicle.chassis.localCom().x)).toBeLessThan(0.01);
    // What is left: the frame, two axles and four wheels.
    expect(sim.vehicle.chassis.numColliders()).toBe(7);
    expect(before.colliders).toBe(14);
    expect(sim.vehicle.bodies).toEqual([sim.vehicle.chassis]);

    // The pieces are loose bodies of their own, each with its visual out in the world.
    const debris = sim.debris();
    expect(debris).toHaveLength(7);
    expect(debris.reduce((sum, body) => sum + body.mass(), 0)).toBeCloseTo(lost, 2);
    let wheelsDrawn = 0;
    sim.vehicle.object.children[0]!.traverse((o) => (wheelsDrawn += o.name === 'wheel' ? 1 : 0));
    expect(wheelsDrawn).toBe(4);
    expect(sim.vehicle.object.children).toHaveLength(1 + 7);

    // It still comes to rest on its wheels, so the run can end.
    sim.run(30); // it lands with some speed and coasts a while
    expect(sim.vehicle.speed()).toBeLessThan(0.3);
    const r = sim.vehicle.chassis.rotation();
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).y).toBeGreaterThan(0.9);

    // Disposing takes the debris with it.
    sim.vehicle.dispose();
    expect(sim.physics.world.bodies.len()).toBe(1);
    expect(sim.scene.children).toHaveLength(0);
  });

  it('never breaks a plain vehicle, however hard it lands', async () => {
    const sim = await dropped(makeBuild('fridge', 'rolling-pin', 'bike-tire', 3), 40);
    const mass = sim.vehicle.chassis.mass();
    sim.run(8);
    expect(sim.breaks).toEqual([]);
    expect(sim.vehicle.chassis.mass()).toBeCloseTo(mass, 3);
    expect(sim.vehicle.chassis.numColliders()).toBe(7);
  });

  it('lets debris pass through the vehicle instead of tripping it', async () => {
    const sim = await dropped(loaded(), 25);
    sim.run(4);
    expect(sim.debris().length).toBeGreaterThan(0);
    const chassis = sim.vehicle.chassis;
    for (const body of sim.debris()) {
      const piece = body.collider(0);
      for (let i = 0; i < chassis.numColliders(); i++) {
        const part = chassis.collider(i);
        const [a, b] = [piece.collisionGroups(), part.collisionGroups()];
        const interacts = ((a >>> 16) & (b & 0xffff)) !== 0 && ((b >>> 16) & (a & 0xffff)) !== 0;
        expect(interacts).toBe(false);
      }
    }
  });

  it('breaks the same way every time', async () => {
    const order: string[] = [];
    for (let i = 0; i < 2; i++) {
      const sim = await dropped(loaded(), 25);
      sim.run(5);
      const p = sim.vehicle.position();
      order.push(`${sim.breaks.map((b) => b.partId).join(',')} ${p.x} ${p.y} ${p.z}`);
    }
    expect(order[1]).toBe(order[0]);
  });
});
