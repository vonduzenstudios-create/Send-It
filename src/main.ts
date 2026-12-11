/**
 * Composition root. This is the only file that knows every area; it creates
 * the core services, then each module, then starts the loop.
 */
import { createAtmosphere } from './atmosphere';
import { createAudio } from './audio';
import { createAssets } from './core/assets';
import { createCameraRig } from './camera';
import type { GameContext } from './core/contracts';
import { createEventBus } from './core/events';
import { createGame } from './core/game';
import { startLoop } from './core/loop';
import { createTimeWarp } from './core/time';
import { createPhysics } from './core/physics';
import { createView } from './core/renderer';
import { createScreenGuard } from './core/screen';
import { loadSettings } from './core/settings';
import { createLeaderboard } from './leaderboard';
import { createNudgeController } from './nudge';
import { createRiders } from './riders';
import { createTiltControl } from './tilt';
import { createTrackModule } from './track';
import { createUi } from './ui';
import { createVehicleModule } from './vehicle';

async function boot(): Promise<void> {
  const stage = document.getElementById('stage') as HTMLElement;
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui') as HTMLElement;

  // Full screen and portrait on phones; a turn-your-phone card (and a pause) when held sideways.
  const screenGuard = createScreenGuard();
  const bus = createEventBus();
  const physics = await createPhysics();
  const view = createView(canvas, stage);
  const game = createGame(bus, loadSettings());

  const ctx: GameContext = {
    bus,
    game,
    physics,
    assets: createAssets(import.meta.env.BASE_URL),
    scene: view.scene,
    camera: view.camera,
    renderer: view.renderer,
    canvas,
    uiRoot,
  };

  const audio = createAudio(ctx);
  game.attach({
    vehicles: createVehicleModule(ctx),
    tracks: createTrackModule(ctx),
    camera: createCameraRig(ctx),
    nudges: createNudgeController(ctx),
    audio,
    leaderboard: createLeaderboard(ctx),
    ui: createUi(ctx),
  });

  // Looks only, so it sits outside the game's modules: it reads the run and changes nothing.
  const riders = createRiders(ctx);
  // Tilt steering: reads the phone's tilt (or arrow keys) and leans the rider and the vehicle, gently.
  const tilt = createTiltControl(ctx);
  // Sky, light, weather and the final picture. It draws the frame.
  const atmosphere = createAtmosphere(ctx);

  // Browsers keep audio locked until the first gesture.
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

  // Slow motion (the slingshot's release): game time runs slower than the wall clock.
  const time = createTimeWarp(bus);
  startLoop(physics.fixedDt, {
    fixed(dt) {
      tilt.fixedUpdate?.(dt);
      game.fixedUpdate(dt);
      physics.step();
    },
    frame(dt, alpha) {
      physics.alpha = alpha;
      // Before the game, so a shot the rider's intro asks for is the one the camera frames this frame.
      riders.update?.(dt);
      game.update(dt);
      atmosphere.update(dt);
      atmosphere.render();
    },
  }, (real) => (screenGuard.paused ? 0 : time.advance(real)));

  // Handy in the browser console while developing.
  if (import.meta.env.DEV) Object.assign(window, { sendIt: ctx });
}

boot().catch((error: unknown) => {
  console.error(error);
  const ui = document.getElementById('ui');
  if (ui) ui.textContent = `Send-It could not start: ${error instanceof Error ? error.message : String(error)}`;
});
