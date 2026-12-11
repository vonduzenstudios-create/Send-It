/**
 * TRACK AREA: the infinite downhill track and its gadgets.
 *
 * PLACEHOLDER implementation: flat slabs streamed in around the vehicle,
 * side walls, and one sample gadget (a booster pad on each flat stretch) to
 * show how a gadget finds the vehicle and reports itself on the event bus.
 * Replace the insides freely; keep `createTrackModule` and the `Track` /
 * `TrackModule` contracts.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { disposeObject } from '../core/assets';
import type { BodyTag, GameContext, Track, TrackModule } from '../core/contracts';
import type { Unsubscribe } from '../core/events';
import { createProfile, SEGMENT_LENGTH, START_RUNUP } from './profile';
import type { Segment } from './profile';

const HALF_WIDTH = 5;
const THICKNESS = 1;
const WALL_HEIGHT = 1.2;
/** The invisible part of the wall is much taller, so tumbling vehicles stay on the track. */
const WALL_COLLIDER_HEIGHT = 8;
/** Keep this much track built behind and ahead of the vehicle (metres). */
const KEEP_BEHIND = 80;
const KEEP_AHEAD = 320;
/** Booster: speed added along the slope, in m/s. */
const BOOST = 9;

const TRACK_TAG: BodyTag = { kind: 'track' };

interface BuiltSegment {
  body: RAPIER.RigidBody;
  group: THREE.Group;
  unsubscribes: Unsubscribe[];
}

function createTrack(ctx: GameContext, seed: number): Track {
  const { world } = ctx.physics;
  const profile = createProfile(seed);
  const built = new Map<number, BuiltSegment>();
  /** Simulated seconds, so gadget timing replays exactly. */
  let clock = 0;
  const root = new THREE.Group();
  root.name = 'track';
  ctx.scene.add(root);

  const materials = {
    a: new THREE.MeshStandardMaterial({ color: 0x8fcf6a, flatShading: true }),
    b: new THREE.MeshStandardMaterial({ color: 0x7fc05c, flatShading: true }),
    wall: new THREE.MeshStandardMaterial({ color: 0xe9d8a6, flatShading: true }),
    booster: new THREE.MeshStandardMaterial({ color: 0xffd23f, flatShading: true, emissive: 0x805000 }),
  };

  function buildSegment(segment: Segment): BuiltSegment {
    // The first slab also covers the run-up behind the start line.
    const from = segment.index === 0 ? -START_RUNUP : segment.z0;
    const to = segment.z0 + SEGMENT_LENGTH;
    const zMid = (from + to) / 2;
    const half = (to - from) / 2 / Math.cos(segment.slope);
    const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), segment.slope);
    const surfaceMid = new THREE.Vector3(0, profile.heightAt(zMid), zMid);

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(surfaceMid.x, surfaceMid.y, surfaceMid.z).setRotation(tilt),
    );
    body.userData = TRACK_TAG;
    const group = new THREE.Group();
    group.position.copy(surfaceMid);
    group.quaternion.copy(tilt);
    const unsubscribes: Unsubscribe[] = [];

    // Everything below is in the slab's own tilted space: y = 0 is the surface.
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(HALF_WIDTH, THICKNESS / 2, half).setTranslation(0, -THICKNESS / 2, 0).setFriction(0.9),
      body,
    );
    const slab = new THREE.Mesh(new THREE.BoxGeometry(HALF_WIDTH * 2, THICKNESS, half * 2), segment.index % 2 ? materials.b : materials.a);
    slab.position.y = -THICKNESS / 2;
    group.add(slab);

    for (const side of [-1, 1]) {
      const x = side * (HALF_WIDTH + 0.15);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.15, WALL_COLLIDER_HEIGHT / 2, half).setTranslation(x, WALL_COLLIDER_HEIGHT / 2, 0).setFriction(0.2),
        body,
      );
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, WALL_HEIGHT, half * 2), materials.wall);
      wall.position.set(x, WALL_HEIGHT / 2, 0);
      group.add(wall);
    }

    // Sample gadget: a booster pad in the middle of each flat stretch.
    if (!segment.steep) {
      const sensor = world.createCollider(
        RAPIER.ColliderDesc.cuboid(HALF_WIDTH * 0.6, 0.4, 2).setTranslation(0, 0.4, 0).setSensor(true),
        body,
      );
      const pad = new THREE.Mesh(new THREE.BoxGeometry(HALF_WIDTH * 1.2, 0.06, 4), materials.booster);
      pad.position.y = 0.03;
      group.add(pad);
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(tilt);
      let lastFired = -Infinity;
      unsubscribes.push(
        ctx.physics.onCollision(sensor, (other, started) => {
          const tag = other.parent()?.userData as BodyTag | undefined;
          // Several parts of one vehicle enter one after another: fire once.
          if (!started || tag?.kind !== 'vehicle' || clock - lastFired < 1) return;
          lastFired = clock;
          const { vehicle } = tag;
          const mass = vehicle.bodies.reduce((sum, b) => sum + b.mass(), 0);
          vehicle.applyImpulse({ x: 0, y: forward.y * BOOST * mass, z: forward.z * BOOST * mass });
          ctx.bus.emit('gadget:trigger', { kind: 'booster', position: vehicle.position() });
        }),
      );
    }

    root.add(group);
    return { body, group, unsubscribes };
  }

  function dropSegment(index: number): void {
    const segment = built.get(index);
    if (!segment) return;
    for (const off of segment.unsubscribes) off();
    world.removeRigidBody(segment.body);
    root.remove(segment.group);
    for (const child of segment.group.children) if (child instanceof THREE.Mesh) child.geometry.dispose();
    built.delete(index);
  }

  function stream(focusZ: number): void {
    const first = Math.max(0, Math.floor((focusZ - KEEP_BEHIND) / SEGMENT_LENGTH));
    const last = Math.floor((focusZ + KEEP_AHEAD) / SEGMENT_LENGTH);
    for (const index of [...built.keys()]) if (index < first || index > last) dropSegment(index);
    for (let index = first; index <= last; index++) {
      if (!built.has(index)) built.set(index, buildSegment(profile.segment(index)));
    }
  }

  stream(0);

  // Start gate: looks only. A model from the Toy Car Kit, with a code-drawn arch until it loads.
  const gate = ctx.assets.visual(
    'kenney-toy-car-kit/gate',
    () => new THREE.Mesh(new THREE.BoxGeometry(HALF_WIDTH * 2, 0.4, 0.4), materials.wall.clone()).translateY(3.3),
    { size: [HALF_WIDTH * 2 + 0.6, 3.5, 0.8], anchor: 'bottom' },
  );
  gate.position.set(0, profile.heightAt(1.5), 1.5);
  root.add(gate);

  return {
    seed,
    start: { position: { x: 0, y: profile.heightAt(0), z: 0 }, pitch: profile.slopeAt(0) },
    halfWidth: HALF_WIDTH,
    heightAt: profile.heightAt,
    slopeAt: profile.slopeAt,
    fixedUpdate(dt) {
      clock += dt;
      // Gadgets that push continuously (conveyors, fans) do their work here.
    },
    update(_dt, focusZ) {
      stream(focusZ);
    },
    dispose() {
      for (const index of [...built.keys()]) dropSegment(index);
      disposeObject(gate);
      ctx.scene.remove(root);
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

export function createTrackModule(ctx: GameContext): TrackModule {
  return { create: (seed) => createTrack(ctx, seed) };
}
