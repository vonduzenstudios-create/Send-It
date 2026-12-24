/**
 * RIDERS AREA: somebody clinging to the vehicle for dear life.
 *
 *   roster.ts     who they are: names, lines, heights
 *   people.ts     what they look like, sculpted in code on person.ts, sculpt.ts and skeleton.ts
 *   characters/   drop a rigged <id>.glb in here to replace a sculpted character
 *   face.ts       blinking, wide eyes and screaming
 *   rig.ts        finds the bones and bends them
 *   mount.ts      finds where to sit and what to hold on a vehicle
 *   motion.ts     how the body is thrown about by the chassis
 *   rider.ts      the pose, every frame
 *   intro.ts      the proud walk-around on the start line before each run
 *   clips.glb     the walk, idle, kick, pat and wave the intro plays (Quaternius, shared by every character)
 *
 * Looks only. A rider weighs nothing and touches nothing: it reads the
 * chassis and never changes the run.
 */
import type { GameContext, System, Vehicle, VehicleBuild } from '../core/contracts';
import { createRng } from '../core/rng';
import { hasLooks, loadClips, loadRider } from './cast';
import { Actor, Intro } from './intro';
import { findMount, meshCount } from './mount';
import type { Rider } from './rider';
import { characterById, ROSTER } from './roster';
import { createCharacterSelect } from './select';

export { RANDOM_CARD, RANDOM_RIDER, ROSTER, characterById } from './roster';

/** Rider height in metres. A little under life size, so they fit on a bathtub. Each character has its own, near this. */
export const RIDER_HEIGHT = 1.5;

/** Every character that can ride: those in the roster with a look in people.ts or a model in `characters/`. */
export const CHARACTERS: readonly string[] = ROSTER.filter((character) => hasLooks(character.id))
  .map((character) => character.id)
  .sort();

/** Which character rides a build when it does not name one. The same vehicle always gets the same rider. */
export function characterFor(buildSeed: number, characters: readonly string[] = CHARACTERS): string | null {
  return characters.length ? createRng(buildSeed).fork('rider').pick(characters) : null;
}

/** Who rides this build: the one the player picked, or (random, or a rider we no longer have) one from its seed. */
export function riderOf(build: Pick<VehicleBuild, 'seed' | 'rider'>): string | null {
  return build.rider && CHARACTERS.includes(build.rider) ? build.rider : characterFor(build.seed);
}

export function createRiders(ctx: GameContext): System {
  const loading = new Map<string, Promise<Rider | null>>();
  let vehicle: Vehicle | null = null;
  let rider: Rider | null = null;
  let meshes = -1;
  let sinceLook = 0;
  const actors = new WeakMap<Rider, Actor>();
  let actor: Actor | null = null;
  let intro: Intro | null = null;
  /** The vehicle whose intro has been played (or given up on). */
  let introduced: Vehicle | null = null;

  const load = (name: string): Promise<Rider | null> => {
    let pending = loading.get(name);
    if (!pending) {
      const character = characterById(name);
      pending = character ? loadRider(character) : Promise.resolve(null);
      loading.set(name, pending);
    }
    return pending;
  };

  const dismount = (): void => {
    if (intro && !intro.done) intro.skip();
    intro = null;
    actor = null;
    if (rider) ctx.scene.remove(rider.group);
    rider = null;
    meshes = -1;
  };

  const board = (next: Vehicle | null): void => {
    dismount();
    vehicle = next;
    const name = next && riderOf(next.build);
    if (!next || !name) return;
    void Promise.all([load(name), loadClips()]).then(([loaded, animations]) => {
      if (!loaded || vehicle !== next) return;
      rider = loaded;
      rider.motion.reset();
      let cast = actors.get(loaded);
      if (!cast && animations.length) actors.set(loaded, (cast = new Actor(loaded, animations)));
      actor = cast?.complete ? cast : null;
      ctx.scene.add(rider.group);
    });
  };

  const chassisOf = (current: Vehicle) => ({
    // Drawn pose, not the raw physics pose, so the rider stays glued to the vehicle between physics steps.
    position: current.renderPosition(),
    rotation: current.renderRotation(),
    velocity: current.chassis.linvel(),
    spin: current.chassis.angvel(),
    airborne: current.isAirborne(),
  });

  // Fetch the people and their moves while the player builds, so the intro is ready on the start line.
  ctx.bus.on('build:start', () => {
    void loadClips();
    const picked = ctx.game.settings.rider;
    for (const name of CHARACTERS.includes(picked) ? [picked] : CHARACTERS) void load(name);
  });

  // The character select screen, before the build. Asked for by the menu's PLAY.
  const select = createCharacterSelect(ctx, CHARACTERS);
  ctx.bus.on('intro:skip', () => intro?.skip());

  ctx.bus.on('vehicle:impact', ({ strength }) => rider?.kick(strength * 0.8, Math.sin(strength * 91)));
  ctx.bus.on('nudge:used', () => rider?.kick(1));
  // Tilt steering: the rider leans the way the player does. Kept between riders so a new one starts leaning too.
  let lean = 0;
  let forward = 0;
  ctx.bus.on('steer:lean', (event) => {
    lean = event.lean;
    forward = event.forward;
  });
  ctx.bus.on('gadget:trigger', ({ kind }) => {
    // Called every frame by some gadgets, so only the sudden ones count.
    if (/dynamite|barrel|cannon|trampoline|geyser|bumper|slingshot/.test(kind) && rider && rider.motion.jolt < 0.3) rider.kick(0.7);
  });

  return {
    update(dt) {
      const current = ctx.game.run?.vehicle ?? null;
      if (current !== vehicle) board(current);
      if (!rider || !vehicle) return;

      // Models arrive after the vehicle does, and change its shape: look again when they do.
      sinceLook += dt;
      if (meshes < 0 || sinceLook > 0.3) {
        sinceLook = 0;
        const count = meshCount(vehicle.object);
        if (count !== meshes) {
          meshes = count;
          rider.sit(findMount(vehicle.object, rider.size));
          if (import.meta.env.DEV) Object.assign(window, { sendItRider: rider });
        }
      }

      // On the start line for the first time: show it off before climbing on.
      const run = ctx.game.run;
      if (introduced !== vehicle && run && run.vehicle === vehicle && rider.seated) {
        introduced = vehicle;
        if (actor && !run.launched && !run.result) {
          const current = vehicle;
          const performer = rider;
          intro = new Intro(ctx, run, actor, {
            boast: characterById(riderOf(current.build))?.boast,
            cling: (step) => performer.update(step, chassisOf(current)) });
          intro.start();
        }
      }
      if (intro) {
        intro.update(dt);
        if (intro.done) intro = null;
        return;
      }

      rider.motion.lean = lean;
      rider.motion.forward = forward;
      rider.update(dt, chassisOf(vehicle));
    },
    dispose() {
      select.dispose();
      dismount();
      vehicle = null;
    },
  };
}
