/**
 * Smash-through obstacles: every kind stands still until something arrives,
 * gives points when a vehicle goes through it, takes speed off a light
 * vehicle and hardly any off a heavy one, and cleans up after itself.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import type { GameContext, Vec3, Vehicle } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { buildGadget, type GadgetEnv } from '../src/track/gadgets';
import { OBSTACLE_SPECS, type ObstacleType } from '../src/track/layout';
import type { Profile } from '../src/track/profile';
import { createPropWorld } from '../src/track/props';

// Road works are a whole stretch of road with its own test (roadwork.test.ts).
const KINDS = (Object.keys(OBSTACLE_SPECS) as ObstacleType[]).filter((kind) => kind !== 'roadwork');

async function rig(kind: ObstacleType, seed = 3, grade = 0) {
  const bus = createEventBus();
  const physics = await createPhysics();
  const scene = new THREE.Scene();
  const ctx = { bus, physics, assets: createNullAssets(), scene } as unknown as GameContext;
  const floor = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan(grade))));
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 150).setTranslation(0, -0.5, 0).setFriction(0.3).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), floor);
  floor.userData = { kind: 'track' };
  const profile = { heightAt: (z: number) => -grade * z, gradeAt: () => grade } as unknown as Profile;
  const material = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  scene.add(root);
  const props = createPropWorld(ctx, root);
  const env: GadgetEnv = { ctx, profile, root, fx: { burst() {}, update() {}, dispose() {} }, props, halfWidth: 5, mat: () => material };
  const gadget = buildGadget(env, { index: 1, kind, z: 20, length: OBSTACLE_SPECS[kind].length, seed });
  let points = 0;
  const shouts: string[] = [];
  bus.on('smash:score', (hit) => {
    expect(hit.kind.length).toBeGreaterThan(0);
    points += hit.points;
    if (hit.shout) shouts.push(hit.shout);
  });
  const vehicles: Vehicle[] = [];
  const step = (seconds: number, focusZ = 20): void => {
    for (let t = 0; t < seconds; t += physics.fixedDt) {
      gadget.fixedUpdate?.(physics.fixedDt, vehicles);
      props.fixedUpdate(physics.fixedDt, vehicles);
      physics.step();
      gadget.update?.(physics.fixedDt);
      props.update(physics.fixedDt, focusZ);
    }
  };
  /** A box on the floor, sliding down the track: the stand-in vehicle. */
  const send = (x: number, speed: number, mass: number): RAPIER.RigidBody => {
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.45, 8).setLinvel(0, 0, speed).setCcdEnabled(true).setCanSleep(false));
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.4, 1).setMass(mass).setFriction(0), body);
    const vehicle = { chassis: body, bodies: [body], position: (): Vec3 => body.translation(), velocity: (): Vec3 => body.linvel() } as unknown as Vehicle;
    body.userData = { kind: 'vehicle', vehicle };
    vehicles.push(vehicle);
    return body;
  };
  /** Where the obstacle stands across the track. */
  const centreX = (): number => {
    root.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3()).x;
  };
  return { physics, scene, props, gadget, step, send, centreX, score: () => points, shouts };
}

describe('smash-through obstacles', () => {
  for (const kind of KINDS) {
    it(`${kind}: stands still, scores when hit, cleans up`, async () => {
      const { physics, props, gadget, step, send, centreX, score, scene } = await rig(kind);
      const before = props.count;
      if (kind !== 'glass') expect(before).toBeGreaterThan(2);
      const bodies: RAPIER.RigidBody[] = [];
      physics.world.bodies.forEach((body) => {
        if ((body.userData as { kind?: string } | undefined)?.kind === 'prop') bodies.push(body);
      });
      const places = bodies.map((body) => ({ ...body.translation() }));
      step(2);
      bodies.forEach((body, i) => expect(body.translation()).toEqual(places[i]));
      expect(score()).toBe(0);

      // Something pulls up next to it and stops: let loose, but nothing falls over.
      const parked = send(centreX(), 0, 100);
      parked.setTranslation({ x: centreX(), y: 0.45, z: 17.5 }, true);
      step(3);
      expect(score()).toBe(0);
      parked.setTranslation({ x: 30, y: 0.45, z: -30 }, true);
      step(0.1);

      const body = send(centreX(), 16, 150);
      step(4);
      expect(score()).toBeGreaterThan(0);
      // 150 kg at 16 m/s goes straight through.
      expect(body.translation().z).toBeGreaterThan(40);
      expect(body.linvel().z).toBeGreaterThan(11);

      gadget.dispose();
      props.dispose();
      expect(physics.world.bodies.len()).toBe(3); // the floor and the two stand-in vehicles
      expect(scene.children[0]!.children).toHaveLength(0);
    }, 30_000);
  }

  it('stands still on a slope until something touches it', async () => {
    for (const kind of ['pins', 'boxes', 'balls', 'cans'] as const) {
      const { physics, step } = await rig(kind, 5, 0.3);
      const before: number[] = [];
      physics.world.bodies.forEach((body) => before.push(body.translation().z));
      step(3);
      const after: number[] = [];
      physics.world.bodies.forEach((body) => after.push(body.translation().z));
      expect(after).toEqual(before);
    }
  });

  it('a full rack of pins is a strike', async () => {
    const { step, send, centreX, score, shouts } = await rig('pins', 3);
    const x = centreX();
    for (const dx of [-2.4, -1.2, 0, 1.2, 2.4]) send(x + dx, 20, 200);
    step(5);
    expect(score()).toBeGreaterThanOrEqual(100);
    expect(shouts).toContain('STRIKE!');
  });

  it('slows a light vehicle more than a heavy one', async () => {
    const speedAfter = async (mass: number): Promise<number> => {
      const { step, send, centreX } = await rig('pins', 3);
      const body = send(centreX(), 14, mass);
      step(1.6);
      return body.linvel().z;
    };
    const light = await speedAfter(25);
    const heavy = await speedAfter(250);
    expect(heavy).toBeGreaterThan(12.5);
    expect(light).toBeLessThan(heavy - 1);
    expect(light).toBeGreaterThan(4);
  });
});
