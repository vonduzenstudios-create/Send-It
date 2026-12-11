/**
 * Physics steps at 60 Hz, screens draw at 60, 90, 120 Hz or unevenly. The
 * vehicle and every camera must use the pose between steps, or the vehicle
 * judders against the scenery and looks blurry (most of all in the director
 * camera's side shots, where it crosses the screen).
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCameraRig } from '../src/camera';
import { createNullAssets } from '../src/core/assets';
import { makeBuild } from '../src/core/build';
import type { CameraMode, GameContext } from '../src/core/contracts';
import { createEventBus } from '../src/core/events';
import { createGame } from '../src/core/game';
import { createStepper } from '../src/core/loop';
import { createPhysics } from '../src/core/physics';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { createLocalLeaderboard } from '../src/leaderboard/local';
import { createTrackModule } from '../src/track';
import { createVehicleModule } from '../src/vehicle';

const listeners = { addEventListener: () => {}, removeEventListener: () => {} };

/** The free-fly camera listens for keys on window; lend it one just while it is made (a lasting fake window upsets Rapier). */
function makeRig(ctx: GameContext) {
  const global = globalThis as unknown as { window?: unknown };
  global.window = listeners;
  try {
    return createCameraRig(ctx);
  } finally {
    delete global.window;
  }
}

async function drive(mode: CameraMode, frameDt: number, seconds: number) {
  const bus = createEventBus();
  const physics = await createPhysics();
  const game = createGame(bus, { ...DEFAULT_SETTINGS, cameraMode: mode });
  const camera = new THREE.PerspectiveCamera(65, 9 / 16, 0.1, 600);
  const canvas = listeners as unknown as HTMLCanvasElement;
  const ctx = { bus, game, physics, camera, canvas, assets: createNullAssets(), scene: new THREE.Scene() } as unknown as GameContext;
  const rig = makeRig(ctx);
  game.attach({
    vehicles: createVehicleModule(ctx),
    tracks: createTrackModule(ctx),
    camera: rig,
    nudges: { remaining: 0, flick: () => false },
    audio: { unlock: () => {} },
    leaderboard: createLocalLeaderboard({ getItem: () => null, setItem: () => {} }),
    ui: {},
  });
  game.startRun(makeBuild('twin-bed-frame', 'rolling-pin', 'toy-wheel-large', 1), { trackSeed: 1 });
  game.launch();

  const screenX: number[] = [];
  const travel: number[] = [];
  let last = 0;
  const advance = createStepper(physics.fixedDt, {
    fixed(dt) {
      game.fixedUpdate(dt);
      physics.step();
    },
    frame(dt, alpha) {
      physics.alpha = alpha;
      game.update(dt);
      const run = game.run!;
      const p = run.vehicle.renderPosition();
      camera.updateMatrixWorld(true);
      screenX.push(new THREE.Vector3(p.x, p.y, p.z).project(camera).x);
      travel.push(p.z - last);
      last = p.z;
    },
  });
  for (let t = 0; t < seconds; t += frameDt) advance(frameDt);
  return { screenX, travel, speed: game.run!.speed };
}

/** Median frame-to-frame change in on-screen speed: near 0 when smooth, large when it judders. */
function judder(values: number[]): number {
  const bumps: number[] = [];
  for (let i = 2; i < values.length; i++) bumps.push(Math.abs(values[i]! - 2 * values[i - 1]! + values[i - 2]!));
  bumps.sort((a, b) => a - b);
  return bumps[Math.floor(bumps.length / 2)]!;
}

describe('smooth drawing between physics steps', () => {
  it('moves the drawn vehicle the same distance every frame on a 120 Hz screen', async () => {
    const { travel, speed } = await drive('follow', 1 / 120, 6);
    expect(speed).toBeGreaterThan(8);
    const late = travel.slice(-120);
    const min = Math.min(...late);
    const max = Math.max(...late);
    // Drawn straight from physics it would alternate 0 and a whole step.
    expect(min).toBeGreaterThan(max * 0.6);
  }, 60_000);

  it('keeps the vehicle steady on screen in the director camera', async () => {
    const { screenX } = await drive('directed', 1 / 120, 6);
    expect(judder(screenX.slice(-360))).toBeLessThan(0.002);
  }, 60_000);
});
