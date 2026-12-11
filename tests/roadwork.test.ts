/**
 * Road works: a sign, a closed lane and a taped-off dig. Everything stands
 * still until something comes, the open lane is clear, the gravel and heap
 * are lumps the wheels can ride over, and caution tape catches on a vehicle,
 * rides along with it, then tears loose and goes away.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import type { GameContext, Vec3, Vehicle } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createPhysics } from '../src/core/physics';
import { buildGadget, type GadgetEnv } from '../src/track/gadgets';
import { createLayout, OBSTACLE_SPECS, type Placement } from '../src/track/layout';
import { createProfile, type Profile } from '../src/track/profile';
import { createPropWorld } from '../src/track/props';
import { createRelief } from '../src/track/relief';
import { roadworkHeight, roadworkShape } from '../src/track/roadwork';
import { createTapeWorld } from '../src/track/tape';

const placementFor = (seed: number): Placement => ({ index: 1, kind: 'roadwork', z: 20, length: OBSTACLE_SPECS.roadwork.length, seed });
/** A seed whose road works have tape right across the road, and one without. */
const seedWith = (across: boolean): number => {
  for (let seed = 1; ; seed++) if ((roadworkShape(placementFor(seed), 5).across !== null) === across) return seed;
};

async function rig(seed: number) {
  const bus = createEventBus();
  const physics = await createPhysics();
  const scene = new THREE.Scene();
  const ctx = { bus, physics, assets: createNullAssets(), scene } as unknown as GameContext;
  const floor = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 150).setTranslation(0, -0.5, 0).setFriction(0.3).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min), floor);
  floor.userData = { kind: 'track' };
  const profile = { heightAt: () => 0, gradeAt: () => 0, slopeAt: () => 0 } as unknown as Profile;
  const material = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  scene.add(root);
  const props = createPropWorld(ctx, root);
  const tape = createTapeWorld(root, props, { ground: () => 0 });
  const env: GadgetEnv = { ctx, profile, root, fx: { burst() {}, update() {}, dispose() {} }, props, tape, raised: false, halfWidth: 5, mat: () => material };
  const placement = placementFor(seed);
  const shape = roadworkShape(placement, 5);
  const gadget = buildGadget(env, placement);
  let points = 0;
  const kinds = new Set<string>();
  const shouts: string[] = [];
  bus.on('smash:score', (hit) => {
    points += hit.points;
    kinds.add(hit.kind);
    if (hit.shout) shouts.push(hit.shout);
  });
  const vehicles: Vehicle[] = [];
  let mostTape = 0;
  const step = (seconds: number, focusZ?: number): void => {
    for (let t = 0; t < seconds; t += physics.fixedDt) {
      gadget.fixedUpdate?.(physics.fixedDt, vehicles);
      props.fixedUpdate(physics.fixedDt, vehicles);
      tape.fixedUpdate(physics.fixedDt, vehicles);
      physics.step();
      const z = focusZ ?? vehicles[vehicles.length - 1]?.position().z ?? 20;
      gadget.update?.(physics.fixedDt);
      props.update(physics.fixedDt, z);
      tape.update(physics.fixedDt, z);
      for (const vehicle of vehicles) mostTape = Math.max(mostTape, tape.stuckTo(vehicle));
    }
  };
  /** A box on the floor, sliding down the track: the stand-in vehicle. */
  const send = (x: number, speed: number, mass: number): RAPIER.RigidBody => {
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.45, 8).setLinvel(0, 0, speed).setCcdEnabled(true).setCanSleep(false).lockRotations());
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.4, 1).setMass(mass).setFriction(0), body);
    const vehicle = { chassis: body, bodies: [body], position: (): Vec3 => body.translation(), velocity: (): Vec3 => body.linvel() } as unknown as Vehicle;
    body.userData = { kind: 'vehicle', vehicle };
    vehicles.push(vehicle);
    return body;
  };
  return { physics, scene, props, tape, gadget, shape, step, send, score: () => points, kinds, shouts, mostTape: () => mostTape };
}

describe('road works', () => {
  it('stands still until something comes, then the closed lane catches tape and the tape lets go again', async () => {
    const { physics, scene, props, tape, gadget, shape, step, send, score, kinds, mostTape } = await rig(seedWith(false));
    const bodies: RAPIER.RigidBody[] = [];
    physics.world.bodies.forEach((body) => {
      if ((body.userData as { kind?: string } | undefined)?.kind === 'prop') bodies.push(body);
    });
    expect(bodies.length).toBeGreaterThan(15);
    expect(tape.count).toBe(4);
    const places = bodies.map((body) => ({ ...body.translation() }));
    step(2, 20);
    bodies.forEach((body, i) => expect(body.translation()).toEqual(places[i]));

    // Straight down the middle of the closed lane.
    const body = send(shape.side * (shape.inner + shape.outer) / 2, 16, 150);
    step(2.2);
    expect(mostTape()).toBeGreaterThan(0);
    expect(kinds.has('tape')).toBe(true);
    expect(score()).toBeGreaterThan(20);
    // Nothing in there stops a 150 kg vehicle.
    expect(body.linvel().z).toBeGreaterThan(9);
    // Some while later it has all torn loose and blown away.
    step(16);
    expect(tape.stuckTo({ chassis: body } as unknown as Vehicle)).toBe(0);
    expect(tape.count).toBeLessThan(4);

    gadget.dispose();
    tape.dispose();
    props.dispose();
    expect(physics.world.bodies.len()).toBe(2); // the floor and the stand-in vehicle
    expect(scene.children[0]!.children).toHaveLength(0);
  }, 30_000);

  it('leaves the open lane clear', async () => {
    const { step, send, score, mostTape, shape } = await rig(seedWith(false));
    const body = send(-shape.side * 2.6, 16, 60);
    step(4);
    expect(mostTape()).toBe(0);
    expect(score()).toBe(0);
    expect(body.linvel().z).toBeGreaterThan(15.5);
  }, 30_000);

  it('tape across the road catches anyone', async () => {
    const { step, send, mostTape, shape, kinds } = await rig(seedWith(true));
    send(-shape.side * 2.6, 16, 60);
    step(4.5);
    expect(mostTape()).toBe(1);
    expect(kinds.has('tape')).toBe(true);
  }, 30_000);

  it('gravel and a spoil heap in the closed lane, ridable, and in the road lumps', () => {
    const shape = roadworkShape(placementFor(7), 5);
    let tallest = 0;
    let steepest = 0;
    for (let z = shape.z0; z < shape.z1; z += 0.05) {
      for (let x = -5; x <= 5; x += 0.05) {
        const h = roadworkHeight(shape, x, z);
        expect(h).toBeGreaterThanOrEqual(0);
        if (Math.sign(x) !== shape.side || z < shape.digFrom || z > shape.digTo) expect(h).toBe(0);
        tallest = Math.max(tallest, h);
        steepest = Math.max(steepest, Math.abs(roadworkHeight(shape, x, z + 0.05) - h) / 0.05);
      }
    }
    expect(tallest).toBeGreaterThan(0.2);
    expect(tallest).toBeLessThan(0.45);
    // Gentler than a log.
    expect(steepest).toBeLessThan(0.75);

    // The track's road lumps include it.
    for (let seed = 1; seed < 40; seed++) {
      const layout = createLayout(seed, createProfile(seed));
      const works = layout.between(0, 3000).find((p) => p.kind === 'roadwork');
      if (!works) continue;
      const s = roadworkShape(works, 5);
      expect(createRelief(seed, layout, 5)(s.heap.x, s.heap.z)).toBeGreaterThanOrEqual(roadworkHeight(s, s.heap.x, s.heap.z));
      return;
    }
    throw new Error('no road works in 40 tracks');
  });
});
