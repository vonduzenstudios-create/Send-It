/**
 * RIDERS AREA: somebody clinging to the vehicle for dear life.
 *
 *   characters/   the people. Drop a rigged .glb in and it joins the pool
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
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GameContext, System, Vehicle } from '../core/contracts';
import { createRng } from '../core/rng';
import { Actor, Intro } from './intro';
import { findMount, meshCount } from './mount';
import { Rider } from './rider';
import { createRig } from './rig';

/** Rider height in metres. A little under life size, so they fit on a bathtub. */
export const RIDER_HEIGHT = 1.5;

// Every .glb in characters/ is a rider. The file name is the character's name.
const FILES = import.meta.glob<string>('./characters/*.glb', { query: '?url', import: 'default', eager: true });
// Movements for the intro. Every character shares the Quaternius skeleton, so one set of clips fits them all.
const CLIPS_URL = new URL('./clips.glb', import.meta.url).href;

export const CHARACTERS: readonly string[] = Object.keys(FILES)
  .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.glb'.length))
  .sort();

/** Which character rides a build. The same vehicle always gets the same rider. */
export function characterFor(buildSeed: number, characters: readonly string[] = CHARACTERS): string | null {
  return characters.length ? createRng(buildSeed).fork('rider').pick(characters) : null;
}

export function createRiders(ctx: GameContext): System {
  const loader = new GLTFLoader();
  const loading = new Map<string, Promise<Rider | null>>();
  let vehicle: Vehicle | null = null;
  let rider: Rider | null = null;
  let meshes = -1;
  let sinceLook = 0;
  let clips: Promise<THREE.AnimationClip[]> | null = null;
  const actors = new WeakMap<Rider, Actor>();
  let actor: Actor | null = null;
  let intro: Intro | null = null;
  /** The vehicle whose intro has been played (or given up on). */
  let introduced: Vehicle | null = null;

  const loadClips = (): Promise<THREE.AnimationClip[]> =>
    (clips ??= loader.loadAsync(CLIPS_URL).then(
      (gltf) => gltf.animations,
      (error: unknown) => {
        console.warn('[riders] intro clips did not load; riders will just hop on', error);
        return [];
      },
    ));

  const load = (name: string): Promise<Rider | null> => {
    let pending = loading.get(name);
    if (!pending) {
      pending = loader.loadAsync(FILES[`./characters/${name}.glb`]!).then(
        (gltf) => {
          gltf.scene.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
              // Match the game's flat, matt low-poly look.
              const standard = material as THREE.MeshStandardMaterial;
              if (!standard.isMeshStandardMaterial) continue;
              standard.metalness = 0;
              standard.roughness = 0.9;
              standard.flatShading = true;
              standard.needsUpdate = true;
            }
          });
          const rig = createRig(gltf.scene);
          if (typeof rig === 'string') {
            console.warn(`[riders] "${name}" cannot be posed (${rig}); it needs a Quaternius-style skeleton`);
            return null;
          }
          return new Rider(rig, RIDER_HEIGHT);
        },
        (error: unknown) => {
          console.warn(`[riders] "${name}" did not load`, error);
          return null;
        },
      );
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
    const name = next && characterFor(next.build.seed);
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
    for (const name of CHARACTERS) void load(name);
  });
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
          intro = new Intro(ctx, run, actor, { cling: (step) => performer.update(step, chassisOf(current)) });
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
      dismount();
      vehicle = null;
    },
  };
}
