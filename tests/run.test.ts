/**
 * Headless end-to-end run: real Rapier, the placeholder vehicle and track,
 * and the game flow, with no renderer. Proves the loop works and that a run
 * always comes to an end.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { makeAttachment, makeBuild } from '../src/core/build';
import type { GameContext, RunResult } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createGame } from '../src/core/game';
import { createPhysics } from '../src/core/physics';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { createLocalLeaderboard } from '../src/leaderboard/local';
import { createTrackModule } from '../src/track';
import { createVehicleModule } from '../src/vehicle';

async function headlessGame() {
  const bus = createEventBus();
  const physics = await createPhysics();
  const game = createGame(bus, { ...DEFAULT_SETTINGS });
  const ctx = { bus, game, physics, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
  let nudges = 0;
  game.attach({
    vehicles: createVehicleModule(ctx),
    tracks: createTrackModule(ctx),
    camera: { mode: 'follow', setMode: () => {}, cycleMode: () => 'follow' },
    nudges: { remaining: 0, flick: () => (nudges++, false) },
    audio: { unlock: () => {} },
    leaderboard: createLocalLeaderboard({ getItem: () => null, setItem: () => {} }),
    ui: {},
  });
  const step = (): void => {
    game.fixedUpdate(physics.fixedDt);
    physics.step();
    game.update(physics.fixedDt);
  };
  return { bus, game, physics, step };
}

describe('a whole run', () => {
  it('goes menu -> build -> run -> results and the vehicle stops', async () => {
    const { bus, game, physics, step } = await headlessGame();
    const states: string[] = [];
    let result: RunResult | null = null;
    bus.on('state:change', ({ to }) => states.push(to));
    bus.on('run:end', (r) => (result = r));

    game.startBuild();
    const session = game.build!;
    expect(session.ready).toBe(false);
    expect(game.attachJunk(session.dump.junk[0]!, { x: 0, y: 0.5, z: 0 })).toBe(false); // wheels first
    game.pickPart(session.dump.frames[0]!);
    for (const wheel of session.dump.wheels.slice(0, 4)) game.pickPart(wheel);
    expect(session.ready).toBe(false); // still needs an axle
    game.pickPart(session.dump.axles[0]!);
    expect(game.attachJunk(session.dump.junk[0]!, { x: 0, y: 0.5, z: 0.3 })).toBe(true);
    game.finishBuild();
    expect(game.state).toBe('run');
    expect(game.run!.build.attachments).toHaveLength(1);

    // Held at the gate: nothing moves.
    for (let i = 0; i < 60; i++) step();
    expect(game.run!.vehicle.speed()).toBeLessThan(0.01);

    game.launch();
    let steps = 0;
    while (game.state === 'run' && steps < 60 * 600) {
      step();
      steps++;
    }
    expect(states).toEqual(['build', 'run', 'results']);
    expect(result).not.toBeNull();
    const r = result as unknown as RunResult;
    expect(r.distance).toBeGreaterThan(5);
    expect(r.topSpeed).toBeGreaterThan(3);
    expect(r.duration).toBeGreaterThan(1);

    // Cleaning up leaves an empty world.
    game.toMenu();
    expect(physics.world.bodies.len()).toBe(0);
    expect(physics.world.colliders.len()).toBe(0);
  }, 60_000);

  it('gives the same result for the same build and track seed', async () => {
    const distances: number[] = [];
    for (let i = 0; i < 2; i++) {
      const { game, step } = await headlessGame();
      game.startRun(makeBuild('cardboard-box', 'rolling-pin', 'toilet-seat', 1, [makeAttachment('bowling-ball', { x: 0, y: 0.4, z: 0.3 })]), { trackSeed: 1 });
      game.launch();
      for (let s = 0; s < 60 * 20; s++) step();
      distances.push(game.run!.vehicle.position().z);
    }
    expect(distances[0]).toBeGreaterThan(20);
    expect(distances[1]).toBe(distances[0]);
  }, 60_000);

  it('reports a gadget on the event bus when the vehicle reaches one', async () => {
    const { bus, game, step } = await headlessGame();
    const gadgets: string[] = [];
    bus.on('gadget:trigger', ({ kind }) => gadgets.push(kind));
    game.startRun(makeBuild('twin-bed-frame', 'rolling-pin', 'toy-wheel-large', 1), { trackSeed: 1 }); // round wheels, so it holds its line onto the pad
    game.launch();
    const before = { speed: 0 };
    for (let s = 0; s < 60 * 30 && gadgets.length === 0; s++) {
      before.speed = game.run!.vehicle.speed();
      step();
    }
    expect(gadgets).toEqual(['booster']);
    expect(game.run!.vehicle.speed()).toBeGreaterThan(before.speed + 4);
  }, 60_000);
});
