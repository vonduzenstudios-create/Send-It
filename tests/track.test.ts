/**
 * The track area: the gadget layout is pure and reproducible, and a real
 * (headless) track builds every kind of gadget, reports hits on the event
 * bus, and cleans up after itself.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import type { GameContext, Vec3, Vehicle } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { createTrackModule } from '../src/track';
import { createLayout, GADGET_SPECS } from '../src/track/layout';
import { createProfile } from '../src/track/profile';

describe('track profile', () => {
  it('flattens out with distance, so every run can end', () => {
    const profile = createProfile(7);
    const steepest = (from: number, to: number): number => {
      let max = 0;
      for (let z = from; z < to; z += 5) max = Math.max(max, profile.gradeAt(z));
      return max;
    };
    expect(steepest(0, 500)).toBeGreaterThan(0.3);
    expect(steepest(8000, 9000)).toBeLessThan(0.03);
  });

  it('splits into hills that only curve down and valleys that only curve up', () => {
    const profile = createProfile(11);
    for (let z = 0; z < 3000; ) {
      const part = profile.partAt(z);
      expect(part.z1).toBeGreaterThan(part.z0);
      let previous = profile.gradeAt(part.z0 + 0.01);
      for (let at = part.z0 + 1; at < part.z1; at += 1) {
        const grade = profile.gradeAt(at);
        if (part.kind === 'hill') expect(grade).toBeGreaterThanOrEqual(previous - 1e-9);
        else expect(grade).toBeLessThanOrEqual(previous + 1e-9);
        previous = grade;
      }
      z = part.z1 + 0.001;
    }
  });
});

describe('gadget layout', () => {
  it('is reproducible, in order, never overlapping, and uses every gadget', () => {
    const profile = createProfile(42);
    const a = createLayout(42, profile).between(0, 6000);
    const far = createLayout(42, createProfile(42));
    far.between(9000, 9500); // asking far ahead first must not change anything
    expect(far.between(0, 6000)).toEqual(a);
    expect(createLayout(43, createProfile(43)).between(0, 6000)).not.toEqual(a);

    expect(a[0]!.kind).toBe('booster');
    for (let i = 1; i < a.length; i++) {
      expect(a[i]!.z).toBeGreaterThan(a[i - 1]!.z + a[i - 1]!.length);
      expect(a[i]!.kind).not.toBe(a[i - 1]!.kind);
    }
    expect(new Set(a.map((p) => p.kind))).toEqual(new Set(Object.keys(GADGET_SPECS)));
  });

  it('thins out with distance', () => {
    const layout = createLayout(5, createProfile(5));
    expect(layout.between(0, 1000).length).toBeGreaterThan(layout.between(5000, 6000).length * 2);
  });
});

describe('a built track', () => {
  it('builds every gadget, reports hits on the event bus and leaves nothing behind', async () => {
    const bus = createEventBus();
    const physics = await createPhysics();
    const scene = new THREE.Scene();
    const ctx = { bus, physics, assets: createNullAssets(), scene } as unknown as GameContext;
    const track = createTrackModule(ctx).create(42);
    expect(track.slopeAt(0)).toBeGreaterThan(0.3);
    expect(track.start.position.y).toBe(track.heightAt(0));

    // A stand-in vehicle: one ball dragged down the middle of the track at a steady pace.
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
    physics.world.createCollider(RAPIER.ColliderDesc.ball(0.5).setMass(10), body);
    const vehicle = {
      chassis: body,
      bodies: [body],
      position: (): Vec3 => body.translation(),
      velocity: (): Vec3 => body.linvel(),
      speed: () => Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z),
      isAirborne: () => false,
      applyImpulse: (impulse: Vec3) => body.applyImpulse(impulse, true),
      applyTorqueImpulse: (impulse: Vec3) => body.applyTorqueImpulse(impulse, true),
    } as unknown as Vehicle;
    body.userData = { kind: 'vehicle', vehicle };

    const seen = new Set<string>();
    bus.on('gadget:trigger', ({ kind, position }) => {
      seen.add(kind);
      expect(Number.isFinite(position.x + position.y + position.z)).toBe(true);
    });
    for (let z = 0; z < 3000 && seen.size < Object.keys(GADGET_SPECS).length; z += 0.25) {
      // Sweep side to side so the narrow gadgets are met too.
      body.setTranslation({ x: Math.sin(z / 3) * 3.5, y: track.heightAt(z) + 0.6, z }, true);
      body.setLinvel({ x: 0, y: 0, z: 15 }, true);
      track.fixedUpdate(physics.fixedDt, [vehicle]);
      physics.step();
      track.update(physics.fixedDt, z);
    }
    expect(seen).toEqual(new Set(Object.keys(GADGET_SPECS)));

    track.dispose();
    physics.world.removeRigidBody(body);
    expect(physics.world.bodies.len()).toBe(0);
    expect(physics.world.colliders.len()).toBe(0);
    expect(scene.children).toHaveLength(0);
  }, 60_000);
});
