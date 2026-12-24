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
import { buildGadget, type GadgetEnv } from '../src/track/gadgets';
import { createLayout, CROSSING_SPECS, GADGET_SPECS, OBSTACLE_SPECS, type GadgetType } from '../src/track/layout';
import { createPropWorld } from '../src/track/props';
import { logHeight, logShape } from '../src/track/log';
import { createProfile, type Profile } from '../src/track/profile';
import { createRelief } from '../src/track/relief';
import { createPropArt, PROP_IDS, variantsOf } from '../src/track/catalogue';
import { THEME_IDS, themeFor } from '../src/track/themes';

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
    // Seed 44 meets the rare slingshot within 6 km.
    const profile = createProfile(44);
    const a = createLayout(44, profile).between(0, 6000);
    const far = createLayout(44, createProfile(44));
    far.between(9000, 9500); // asking far ahead first must not change anything
    expect(far.between(0, 6000)).toEqual(a);
    expect(createLayout(45, createProfile(45)).between(0, 6000)).not.toEqual(a);

    expect(a[0]!.kind).toBe('booster');
    for (let i = 1; i < a.length; i++) {
      expect(a[i]!.z).toBeGreaterThan(a[i - 1]!.z + a[i - 1]!.length);
      expect(a[i]!.kind).not.toBe(a[i - 1]!.kind);
    }
    expect(new Set(a.map((p) => p.kind))).toEqual(new Set([...Object.keys(GADGET_SPECS), ...Object.keys(OBSTACLE_SPECS), ...Object.keys(CROSSING_SPECS)]));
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
    const track = createTrackModule(ctx).create(44);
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
      // The troll kids' trip line reports itself too; this test is about the gadgets.
      if (kind in GADGET_SPECS) seen.add(kind);
      expect(Number.isFinite(position.x + position.y + position.z)).toBe(true);
    });
    for (let z = 0; z < 5000 && seen.size < Object.keys(GADGET_SPECS).length; z += 0.25) {
      // Sweep side to side, quickly, so the narrow gadgets are met too (the cannon only takes a vehicle lined up with its mouth).
      body.setTranslation({ x: Math.sin(z / 0.7) * 3.5, y: track.heightAt(z) + 0.6, z }, true);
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

/** One gadget on a flat floor, and a ball (or a box) standing in for a vehicle. */
async function rig(kind: GadgetType, seed = 3) {
    const bus = createEventBus();
    const physics = await createPhysics();
    const scene = new THREE.Scene();
    const ctx = { bus, physics, assets: createNullAssets(), scene } as unknown as GameContext;
    const floor = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 100).setTranslation(0, -0.5, 50).setFriction(0), floor);
    const profile = { heightAt: () => 0, gradeAt: () => 0 } as unknown as Profile;
    const material = new THREE.MeshStandardMaterial();
    const root = new THREE.Group();
    scene.add(root);
    const env: GadgetEnv = { ctx, profile, root, fx: { burst() {}, update() {}, dispose() {} }, props: createPropWorld(ctx, root), halfWidth: 5, mat: () => material };
    const gadget = buildGadget(env, { index: 1, kind, z: 20, length: GADGET_SPECS[kind].length, seed });
    const hits: string[] = [];
    bus.on('gadget:trigger', (hit) => hits.push(hit.kind));

    /** `yaw` turns the box's nose (+z) away from down the track; without it the stand-in is a ball. */
    const send = (x: number, speed: number, seconds = 3, yaw?: number) => {
      const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.5, 10).setLinvel(0, 0, speed));
      if (yaw === undefined) physics.world.createCollider(RAPIER.ColliderDesc.ball(0.5).setMass(50).setFriction(0), body);
      else {
        body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), true);
        physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 0.4, 1.2).setMass(50).setFriction(0), body);
      }
      let maxY = -Infinity;
      let maxVy = -Infinity;
      const vehicle = {
        chassis: body,
        bodies: [body],
        position: (): Vec3 => body.translation(),
        velocity: (): Vec3 => body.linvel(),
        isAirborne: () => false,
        applyTorqueImpulse: (impulse: Vec3) => body.applyTorqueImpulse(impulse, true),
      } as unknown as Vehicle;
      let minVz = Infinity;
      let maxVz = -Infinity;
      for (let t = 0; t < seconds; t += physics.fixedDt) {
        gadget.fixedUpdate?.(physics.fixedDt, [vehicle]);
        physics.step();
        gadget.update?.(physics.fixedDt);
        minVz = Math.min(minVz, body.linvel().z);
        maxVz = Math.max(maxVz, body.linvel().z);
        maxY = Math.max(maxY, body.translation().y);
        maxVy = Math.max(maxVy, body.linvel().y);
      }
      const r = body.rotation();
      const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
      const at = { ...body.translation() };
      physics.world.removeRigidBody(body);
      return { at, minVz, maxVz, maxY, maxVy, nose };
    };
    /** Where the gadget stands across the track: the middle of everything it draws. */
    const centreX = new THREE.Box3().setFromObject(scene).getCenter(new THREE.Vector3()).x;
    const width = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()).x;
    return { send, hits, centreX, width, physics, bus };
}

describe('the slingshot and the cannon', () => {

  it('slingshot is small, soaks up the speed, then flings a vehicle high back uphill, once, in slow motion', async () => {
    const { send, hits, centreX, width, bus } = await rig('slingshot');
    expect(width).toBeLessThan(5);
    const caught: number[] = [];
    const slow: number[] = [];
    bus.on('gadget:catch', ({ seconds }) => caught.push(seconds));
    bus.on('time:slowmo', ({ scale }) => slow.push(scale));

    // Past the posts on the open side: nothing happens.
    const missX = centreX > 0 ? centreX - 3.2 : centreX + 3.2;
    const miss = send(missX, 15);
    expect(hits).toEqual([]);
    expect(miss.at.z).toBeGreaterThan(40);

    // Into the band: stretched to a stop, then thrown back the way it came, high.
    const hit = send(centreX, 20, 2.5);
    expect(caught).toHaveLength(1);
    expect(slow).toHaveLength(1);
    expect(slow[0]).toBeLessThan(0.5);
    expect(hits).toEqual(['slingshot']);
    expect(hit.minVz).toBeLessThan(-18);
    expect(hit.maxVy).toBeGreaterThan(10);
    expect(hit.at.z).toBeLessThan(10);

    // The band snapped, so the next one rolls straight through.
    const again = send(centreX, 15);
    expect(hits).toEqual(['slingshot']);
    expect(caught).toHaveLength(1);
    expect(again.at.z).toBeGreaterThan(40);
  });

  it('cannon is a pipe on one side: lined up you are fired out of the far end, otherwise you are shouldered past', async () => {
    const { send, hits, centreX, width } = await rig('cannon');
    expect(width).toBeLessThan(6);
    expect(Math.abs(centreX)).toBeGreaterThan(2);

    // Down the open lane: untouched.
    const clear = send(-Math.sign(centreX) * 3, 8);
    expect(hits).toEqual([]);
    expect(clear.maxVz).toBeLessThan(8.5);

    // Clipping the pipe without being lined up: pushed aside into the open lane, not fired.
    const clip = send(centreX - Math.sign(centreX) * 1.8, 8);
    expect(hits).toEqual([]);
    expect(clip.maxVz).toBeLessThan(8.5);
    expect(Math.abs(clip.at.x - centreX)).toBeGreaterThan(2.8);

    // Lined up with the mouth: carried through and shot out.
    const shot = send(centreX + 0.6, 8);
    expect(hits).toEqual(['cannon']);
    expect(shot.maxVz).toBeGreaterThan(19);
    expect(shot.at.z).toBeGreaterThan(45);
  });

  it('cannon fires a vehicle out nose first, even one that went in crooked', async () => {
    const { send, centreX } = await rig('cannon');
    const shot = send(centreX + 0.3, 8, 3, 2.2);
    expect(shot.maxVz).toBeGreaterThan(19);
    expect(shot.nose.z).toBeGreaterThan(0.95);
  });
});

describe('lucky-lane gadgets', () => {
  it('conveyor covers a third of the track, boosts what rolls onto it and turns it to face down the track', async () => {
    const { send, hits, centreX, width } = await rig('conveyor', 5);
    expect(width).toBeLessThan(4.5);

    // Beside the belt: nothing.
    const miss = send(centreX > 0 ? centreX - 3.5 : centreX + 3.5, 10, 2);
    expect(hits).toEqual([]);
    expect(miss.maxVz).toBeLessThan(10.5);

    // On it, going backwards: spun round and sped up.
    const ride = send(centreX, 10, 2.5, Math.PI - 0.1);
    expect(hits).toEqual(['conveyor']);
    expect(ride.maxVz).toBeGreaterThan(20);
    expect(ride.nose.z).toBeGreaterThan(0.9);

    // Arriving sideways: straightened too.
    const sideways = send(centreX, 10, 2.5, -Math.PI / 2);
    expect(sideways.nose.z).toBeGreaterThan(0.9);
  });

  it('geyser throws a direct hit high and only lifts a graze', async () => {
    const direct = await rig('geyser', 7);
    const vent = direct.centreX;
    const hit = direct.send(vent, 8, 4);
    expect(direct.hits).toEqual(['geyser']);
    expect(hit.maxVy).toBeGreaterThan(17);
    expect(hit.maxY).toBeGreaterThan(14);

    const edge = await rig('geyser', 7);
    const graze = edge.send(vent + (vent > 0 ? -2.7 : 2.7), 8, 4);
    expect(edge.hits).toEqual(['geyser']);
    expect(graze.maxY).toBeLessThan(hit.maxY / 2);
  });

  it('bumpers stand alone or in a pair, leaving most of the track open', async () => {
    for (let seed = 1; seed < 12; seed++) {
      const { width } = await rig('bumper', seed);
      expect(width).toBeLessThan(5.5);
    }
  });

  it('a log is a sharp lump across one lane that only the wheels feel', () => {
    const profile = createProfile(11);
    const layout = createLayout(11, profile);
    const placement = layout.between(0, 6000).find((p) => p.kind === 'log')!;
    expect(placement).toBeDefined();
    const shape = logShape(placement, 5);
    const relief = createRelief(11, layout, 5);
    expect(relief(shape.x, shape.z)).toBeGreaterThan(0.12);
    expect(relief(shape.x, shape.z)).toBeCloseTo(shape.height, 2);
    expect(shape.length).toBeLessThan(4);
    // The far lane is open road.
    const farX = shape.x > 0 ? -4.5 : 4.5;
    expect(relief(farX, shape.z)).toBeLessThan(0.15);
    expect(logHeight(shape, farX, shape.z)).toBe(0);
    // Steep: it rises inside half a metre.
    expect(logHeight(shape, shape.x, shape.z + 0.5)).toBe(0);
  });
});

describe('scenery props', () => {
  it('all draw, stand on the ground and stay cheap', () => {
    const art = createPropArt({} as GameContext);
    for (const id of PROP_IDS) {
      for (let variant = 0; variant < variantsOf(id); variant++) {
        const geometry = art.geometry(id, variant);
        const positions = geometry.getAttribute('position');
        expect(positions.array.every(Number.isFinite), id).toBe(true);
        expect(positions.count / 3, id).toBeLessThan(2000);
        if (!['sails', 'pumpHead'].includes(id)) expect(geometry.boundingBox!.min.y, id).toBeLessThan(0.3);
      }
    }
    art.dispose();
  });
  it('keep off the road, whatever the theme', async () => {
    const physics = await createPhysics();
    const scene = new THREE.Scene();
    const ctx = { bus: createEventBus(), physics, assets: createNullAssets(), scene } as unknown as GameContext;
    for (let seed = 1; seed <= 12; seed++) {
      const track = createTrackModule(ctx).create(seed);
      const at = new THREE.Matrix4();
      const box = new THREE.Box3();
      scene.traverse((child) => {
        if (!(child instanceof THREE.InstancedMesh) || child.parent?.name === 'barriers') return;
        // Lamps are meant to reach over the kerb, far above it.
        if (child.name === 'lamp') return;
        for (let i = 0; i < child.count; i++) {
          child.getMatrixAt(i, at);
          box.copy(child.geometry.boundingBox!).applyMatrix4(at);
          expect(Math.min(Math.abs(box.min.x), Math.abs(box.max.x)), `${child.name} on seed ${seed}`).toBeGreaterThan(5);
          expect(box.min.x * box.max.x, child.name).toBeGreaterThan(0);
        }
      });
      track.dispose();
    }
  }, 60_000);
});

describe('track themes', () => {
  it('come from the seed alone, and every theme comes up', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      expect(themeFor(seed)).toBe(themeFor(seed));
      seen.add(themeFor(seed).id);
    }
    expect(seen).toEqual(new Set(THEME_IDS));
  });

  it('dress the same hill and gadgets, with barriers on every road, and clean up', async () => {
    const physics = await createPhysics();
    const scene = new THREE.Scene();
    const ctx = { bus: createEventBus(), physics, assets: createNullAssets(), scene } as unknown as GameContext;
    const tracks = createTrackModule(ctx);
    // One seed per theme.
    const seeds = new Map<string, number>();
    for (let seed = 1; seeds.size < THEME_IDS.length; seed++) if (!seeds.has(themeFor(seed).id)) seeds.set(themeFor(seed).id, seed);
    for (const [id, seed] of seeds) {
      const track = tracks.create(seed);
      expect(track.theme.id).toBe(id);
      // Looks only: the hill is the one the seed gives, whatever it is dressed as.
      const profile = createProfile(seed);
      for (const z of [0, 60, 400, 1500]) expect(track.heightAt(z)).toBe(profile.heightAt(z));
      for (let z = 0; z < 900; z += 40) track.update(1 / 60, z);
      let props = 0;
      scene.traverse((child) => {
        if (child instanceof THREE.InstancedMesh && child.parent?.name !== 'barriers') props += child.count;
      });
      expect(props).toBeGreaterThan(200);
      let barriers = 0;
      scene.traverse((child) => {
        if (child instanceof THREE.InstancedMesh && child.parent?.name === 'barriers') barriers += child.count;
      });
      if (id === 'toy') expect(barriers).toBe(0);
      else expect(barriers).toBeGreaterThan(50);
      const colliders = physics.world.colliders.len();
      track.dispose();
      expect(scene.children).toHaveLength(0);
      expect(physics.world.colliders.len()).toBe(0);
      expect(colliders).toBeGreaterThan(0);
    }
  }, 60_000);
});
