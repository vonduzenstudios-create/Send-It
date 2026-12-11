/**
 * Wall guide: a vehicle aimed at a side wall must not grind along it. With
 * the guide switched off the same vehicle scrapes along the wall for
 * seconds, which proves the test really puts it there.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { makeBuild } from '../src/core/build';
import type { GameContext } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createGame } from '../src/core/game';
import { createPhysics } from '../src/core/physics';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { createLocalLeaderboard } from '../src/leaderboard/local';
import { createTrackModule } from '../src/track';
import { WALL_TUNING } from '../src/track/walls';
import { createVehicleModule } from '../src/vehicle';

/** Seconds the vehicle spends touching a wall in 12 s after being pointed at the +X wall. */
async function timeOnWall(): Promise<{ onWall: number; longest: number }> {
  const bus = createEventBus();
  const physics = await createPhysics();
  const game = createGame(bus, { ...DEFAULT_SETTINGS });
  const ctx = { bus, game, physics, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
  game.attach({
    vehicles: createVehicleModule(ctx),
    tracks: createTrackModule(ctx),
    camera: { mode: 'follow', setMode: () => {}, cycleMode: () => 'follow' },
    nudges: { remaining: 0, flick: () => false },
    audio: { unlock: () => {} },
    leaderboard: createLocalLeaderboard({ getItem: () => null, setItem: () => {} }),
    ui: {},
  });
  const { world, fixedDt: dt } = physics;
  const step = (): void => {
    game.fixedUpdate(dt);
    physics.step();
    game.update(dt);
  };
  game.startRun(makeBuild('twin-bed-frame', 'toy-wheel-large', 1), { trackSeed: 3 });
  game.launch();
  for (let i = 0; i < 60; i++) step();
  // Aim it at the +X wall, rolling.
  const chassis = game.run!.vehicle.chassis;
  const yaw = 0.2;
  const t = chassis.translation();
  chassis.setTranslation({ x: 2.5, y: t.y, z: t.z }, true);
  const r = chassis.rotation();
  const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
  q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  chassis.setRotation(q, true);
  const speed = chassis.linvel().z;
  chassis.setLinvel({ x: Math.sin(yaw) * speed, y: chassis.linvel().y, z: Math.cos(yaw) * speed }, true);

  let onWall = 0;
  let streak = 0;
  let longest = 0;
  for (let i = 0; i < 60 * 12 && game.state === 'run'; i++) {
    step();
    let touching = false;
    world.forEachCollider((wall) => {
      if (touching || wall.friction() !== 0 || Math.abs(wall.translation().x) < 5.5 || wall.shape.type !== RAPIER.ShapeType.Cuboid) return;
      for (let c = 0; c < chassis.numColliders(); c++) {
        world.contactPair(chassis.collider(c), wall, (m) => {
          if (m.numContacts() > 0) touching = true;
        });
      }
    });
    streak = touching ? streak + dt : 0;
    if (touching) onWall += dt;
    longest = Math.max(longest, streak);
  }
  game.toMenu();
  return { onWall, longest };
}

describe('wall guide', () => {
  it('gets a vehicle aimed at a wall off it within a fraction of a second', async () => {
    const guided = await timeOnWall();
    expect(guided.onWall).toBeGreaterThan(0); // it did reach the wall
    expect(guided.longest).toBeLessThan(0.6);

    const saved = { ...WALL_TUNING };
    Object.assign(WALL_TUNING, { awayAccel: 0, turnBlend: 0 });
    try {
      const unguided = await timeOnWall();
      expect(unguided.longest).toBeGreaterThan(Math.max(1, guided.longest * 4));
    } finally {
      Object.assign(WALL_TUNING, saved);
    }
  }, 60_000);
});
