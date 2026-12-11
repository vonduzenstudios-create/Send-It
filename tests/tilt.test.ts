import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createNullAssets } from '../src/core/assets';
import { makeBuild } from '../src/core/build';
import type { GameContext, VehicleBuild } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createGame } from '../src/core/game';
import { createPhysics } from '../src/core/physics';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/core/settings';
import { createLocalLeaderboard } from '../src/leaderboard/local';
import { createTiltControl, forwardFromPitch, leanFromRoll, screenPitch, screenRoll, TILT_TUNING } from '../src/tilt';
import { createTrackModule } from '../src/track';
import { createVehicleModule } from '../src/vehicle';

describe('tilt input', () => {
  it('reads a right-edge-down roll as positive, however upright the phone is', () => {
    expect(screenRoll(0, 10)).toBeCloseTo(10, 3);
    expect(screenRoll(0, -10)).toBeCloseTo(-10, 3);
    expect(screenRoll(45, 8)).toBeGreaterThan(4);
    // Held nearly upright and turned like a steering wheel, clockwise by 10 degrees.
    expect(screenRoll(80.15, 90 - 1e-6)).toBeGreaterThan(5);
    expect(screenRoll(60, 0)).toBeCloseTo(0, 6);
  });

  it('has a dead zone, is very sensitive past it, and is capped', () => {
    expect(leanFromRoll(TILT_TUNING.deadZoneDegrees * 0.9, 1)).toBe(0);
    expect(leanFromRoll(3, 1)).toBeGreaterThan(0.2);
    expect(leanFromRoll(-3, 1)).toBeLessThan(-0.2);
    expect(leanFromRoll(40, 1)).toBe(1);
    expect(leanFromRoll(3, 2)).toBeGreaterThan(leanFromRoll(3, 1));
  });

  it('reads lifting the phone upright as leaning back, laying it flatter as forward', () => {
    expect(screenPitch(0, 0)).toBeCloseTo(0, 6);
    expect(screenPitch(90, 0)).toBeCloseTo(90, 6);
    expect(screenPitch(50, 0) - screenPitch(40, 0)).toBeCloseTo(10, 6);
    expect(forwardFromPitch(10, 1)).toBeLessThan(-0.5); // lifted: back
    expect(forwardFromPitch(-10, 1)).toBeGreaterThan(0.5); // laid down: forward
    expect(forwardFromPitch(TILT_TUNING.pitchDeadZoneDegrees * 0.9, 1)).toBe(0);
  });

  it('keeps settings in range', () => {
    expect(sanitizeSettings({}).tiltSteer).toBe(true);
    expect(sanitizeSettings({ tiltSteer: false }).tiltSteer).toBe(false);
    expect(sanitizeSettings({ tiltSensitivity: 99 }).tiltSensitivity).toBe(3);
  });
});

async function runWithLean(build: VehicleBuild, trackSeed: number, hold: number, seconds: number): Promise<{ x: number; leans: number[] }> {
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
  const leans: number[] = [];
  bus.on('steer:lean', ({ lean }) => leans.push(lean));
  const tilt = createTiltControl(ctx);
  tilt.hold(hold);
  game.startRun(build, { trackSeed });
  game.launch();
  for (let t = 0; t < seconds && !game.run!.result; t += physics.fixedDt) {
    tilt.fixedUpdate!(physics.fixedDt);
    game.fixedUpdate(physics.fixedDt);
    physics.step();
    game.update(physics.fixedDt);
  }
  return { x: game.run!.vehicle.position().x, leans };
}

describe('tilt steering', () => {
  it('leaning right steers towards -X (the player\'s right), leaning left towards +X', async () => {
    const builds = [makeBuild('fridge', 'bike-tire', 3), makeBuild('bathtub', 'pizza-pan', 1)];
    let right = { x: 0, leans: [] as number[] };
    let left = right;
    for (const [i, build] of builds.entries()) {
      right = await runWithLean(build, 100 + i, 1, 4);
      left = await runWithLean(build, 100 + i, -1, 4);
      expect(right.x).toBeLessThan(left.x - 1);
    }
    expect(Math.max(...right.leans)).toBeGreaterThan(0.9);
    expect(Math.min(...left.leans)).toBeLessThan(-0.9);
  }, 60000);
});
