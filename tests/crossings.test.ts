/**
 * Pets and troll kids: animals wander but stay near their spot, get out of
 * the way or tumble when hit and clear off, a trip line trips a vehicle on
 * its wheels but not one flying over it, and only ever once.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import type { GameContext, Vec3, Vehicle } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { buildGadget, type GadgetEnv } from '../src/track/gadgets';
import { CROSSING_SPECS, type CrossingType } from '../src/track/layout';
import type { Profile } from '../src/track/profile';
import { createPropWorld } from '../src/track/props';

async function rig(kind: CrossingType, seed = 3) {
  const bus = createEventBus();
  const physics = await createPhysics();
  const scene = new THREE.Scene();
  const ctx = { bus, physics, assets: createNullAssets(), scene } as unknown as GameContext;
  const floor = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 150).setTranslation(0, -0.5, 0).setFriction(0.3).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), floor);
  floor.userData = { kind: 'track' };
  const profile = { heightAt: () => 0, gradeAt: () => 0 } as unknown as Profile;
  const material = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  scene.add(root);
  const props = createPropWorld(ctx, root);
  const env: GadgetEnv = { ctx, profile, root, fx: { burst() {}, update() {}, dispose() {} }, props, halfWidth: 5, mat: () => material };
  const gadget = buildGadget(env, { index: 1, kind, z: 20, length: CROSSING_SPECS[kind].length, seed });
  const shouts: string[] = [];
  const triggers: string[] = [];
  bus.on('smash:score', (hit) => hit.shout && shouts.push(hit.shout));
  bus.on('gadget:trigger', (hit) => triggers.push(String(hit.kind)));
  const vehicles: Vehicle[] = [];
  const step = (seconds: number): void => {
    for (let t = 0; t < seconds; t += physics.fixedDt) {
      gadget.fixedUpdate?.(physics.fixedDt, vehicles);
      props.fixedUpdate(physics.fixedDt, vehicles);
      physics.step();
      gadget.update?.(physics.fixedDt);
    }
  };
  /** A box sliding down the track: the stand-in vehicle. */
  const send = (x: number, speed: number, mass: number, y = 0.45, z = 8): RAPIER.RigidBody => {
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(0, 0, speed).setCcdEnabled(true).setCanSleep(false));
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.4, 1).setMass(mass).setFriction(0), body);
    const vehicle = {
      chassis: body,
      bodies: [body],
      position: (): Vec3 => body.translation(),
      velocity: (): Vec3 => body.linvel(),
      applyTorqueImpulse: (w: Vec3) => body.applyTorqueImpulse(w, true),
    } as unknown as Vehicle;
    body.userData = { kind: 'vehicle', vehicle };
    vehicles.push(vehicle);
    return body;
  };
  const pets = (): RAPIER.RigidBody[] => {
    const out: RAPIER.RigidBody[] = [];
    physics.world.bodies.forEach((body) => {
      if ((body.userData as { prop?: string } | undefined)?.prop === 'pet') out.push(body);
    });
    return out;
  };
  return { physics, scene, root, props, gadget, step, send, pets, shouts, triggers };
}

describe('pets on the track', () => {
  it('wander about their spot and stay on the road', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { step, pets } = await rig('pets', seed);
      expect(pets().length).toBeGreaterThan(0);
      const start = pets().map((body) => ({ ...body.translation() }));
      step(8);
      const now = pets();
      expect(now.length).toBe(start.length);
      for (const body of now) {
        const p = body.translation();
        expect(Math.abs(p.x)).toBeLessThan(5);
        expect(p.z).toBeGreaterThan(20 - 4);
        expect(p.z).toBeLessThan(30 + 4);
        expect(p.y).toBeGreaterThan(-0.05);
        expect(p.y).toBeLessThan(0.2);
      }
      // They do move.
      expect(now.some((body, i) => Math.hypot(body.translation().x - start[i]!.x, body.translation().z - start[i]!.z) > 0.3)).toBe(true);
    }
  }, 60_000);

  it('a vehicle through them goes on; anything hit tumbles off and leaves', async () => {
    let bonks = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const { step, send, pets, shouts, gadget, physics } = await rig('pets', seed);
      step(1);
      const count = pets().length;
      const target = pets()[0]!.translation();
      const body = send(target.x, 15, 150, 0.45, 2);
      step(1.5);
      expect(body.translation().z).toBeGreaterThan(20);
      expect(body.linvel().z).toBeGreaterThan(9);
      bonks += shouts.length;
      step(18);
      // Anything hit has picked itself up and run off; the rest are back on their feet, pottering about.
      if (shouts.length > 0) expect(pets().length).toBeLessThan(count);
      for (const pet of pets()) {
        const r = pet.rotation();
        expect(new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).y).toBeGreaterThan(0.95);
        expect(Math.abs(pet.translation().x)).toBeLessThan(5);
      }
      gadget.dispose();
      expect(physics.world.bodies.len()).toBe(2);
      void count;
    }
    expect(bonks).toBeGreaterThan(0);
  }, 60_000);
});

describe('pets and a parked vehicle', () => {
  it('never shove a vehicle that has stopped among them', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const { step, send, pets } = await rig('pets', seed);
      step(0.5);
      const at = pets()[0]!.translation();
      // Parked across the road right where the animals walk, sitting on the floor with some grip.
      const body = send(at.x > 0 ? at.x - 1.6 : at.x + 1.6, 0, 100, 0.41, at.z);
      body.collider(0).setFriction(0.3);
      const moved: number[] = [];
      let last = { ...body.translation() };
      for (let t = 0; t < 30; t++) {
        step(1);
        const p = body.translation();
        moved.push(Math.hypot(p.x - last.x, p.z - last.z));
        last = { ...p };
      }
      // Once it has settled (it may have been dropped onto a duckling), any knock is brief: it is never pushed along.
      expect(moved.slice(6).filter((m) => m > 0.03).length).toBeLessThan(3);
    }
  }, 60_000);
});

describe('troll kids with a trip line', () => {
  /** Where the rope is across the track, from the drawn segments. */
  const ropeX = (root: THREE.Object3D): number => {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry.type === 'CylinderGeometry') box.expandByObject(o);
    });
    return box.getCenter(new THREE.Vector3()).x;
  };

  it('trips a vehicle on its wheels: slower, thrown up and pitching over', async () => {
    for (const seed of [1, 2, 3, 4]) {
      const { step, send, root, triggers, shouts } = await rig('trolls', seed);
      step(0.2);
      const body = send(ropeX(root), 16, 120);
      let maxUp = 0;
      let maxPitch = 0;
      for (let i = 0; i < 90; i++) {
        step(1 / 60);
        maxUp = Math.max(maxUp, body.linvel().y);
        maxPitch = Math.max(maxPitch, body.angvel().x);
      }
      expect(triggers).toContain('trolls');
      expect(shouts).toContain('TRIPPED!');
      expect(maxUp).toBeGreaterThan(1.5);
      expect(maxPitch).toBeGreaterThan(3);
      expect(body.linvel().z).toBeLessThan(14);
    }
  });

  it('a vehicle flying over clears it, one beside it misses it, and it never trips twice', async () => {
    {
      const { step, send, root, triggers, shouts } = await rig('trolls', 2);
      step(0.2);
      const body = send(ropeX(root), 16, 120, 2.5);
      body.setGravityScale(0, true);
      step(1.5);
      expect(triggers).toHaveLength(0);
      expect(shouts).toContain('CLEARED!');
    }
    {
      const { step, send, root, triggers } = await rig('trolls', 2);
      step(0.2);
      const x = ropeX(root);
      send(x > 0 ? -4 : 4, 16, 120);
      step(1.5);
      expect(triggers).toHaveLength(0);
    }
    {
      const { step, send, root, triggers } = await rig('trolls', 3);
      step(0.2);
      const x = ropeX(root);
      send(x, 16, 120);
      step(1.5);
      send(x, 16, 120, 0.45, 4);
      step(1.5);
      expect(triggers).toHaveLength(1);
    }
  });
});
