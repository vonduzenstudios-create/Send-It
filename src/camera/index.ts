/**
 * CAMERA AREA (with src/ui and src/nudge).
 *
 * Three run cameras, switchable at any time:
 *   follow    chase camera behind the vehicle; pulls back and widens with speed.
 *   directed  a little film director: side, trackside, drone and head-on
 *             shots that zoom out with speed and air, cutting on events.
 *   free      free fly around the vehicle (see free.ts for the controls).
 *
 * In follow and directed the player can hold the vehicle and drag to swing the
 * camera round it (orbit.ts); `resetView()` puts it back.
 *
 * Outside a run the camera holds whatever "stage" shot the UI asks for (menu,
 * build yard). Before the gate drops every mode shows the vehicle off; after
 * the run ends the camera circles the wreck.
 */
import * as THREE from 'three';
import type { CameraMode, CameraRig, CameraShot, GameContext, RunInfo } from '../core/contracts';
import { createRng } from '../core/rng';
import type { Rng } from '../core/rng';
import { createFreeFly } from './free';
import { createOrbit } from './orbit';

const ORDER: CameraMode[] = ['follow', 'directed', 'free'];
const BASE_FOV = 65;

type ShotKind = 'side' | 'trackside' | 'drone' | 'head-on';
const SHOTS: ShotKind[] = ['side', 'trackside', 'drone', 'head-on'];

interface Pose {
  position: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  /** How quickly the camera catches up with this pose (1/s). */
  stiffness: number;
}

export function createCameraRig(ctx: GameContext): CameraRig {
  const { camera, bus } = ctx;
  let mode: CameraMode = ctx.game.settings.cameraMode;

  const want: Pose = { position: new THREE.Vector3(), look: new THREE.Vector3(), fov: BASE_FOV, stiffness: 5 };
  const look = new THREE.Vector3(0, 0, 4);
  const anchor = new THREE.Vector3();
  let cut = true;
  let clock = 0;

  // Per-run state.
  let size = 1.3;
  let sinceLaunch = 0;
  let orbit = 0;
  let zoom = 1;
  let rng: Rng = createRng(1);

  // Directed camera state.
  const shot = { kind: 'side' as ShotKind, side: 1, age: 0, length: 5, anchor: new THREE.Vector3() };

  // Stage (menu, build).
  let stage: CameraShot | null = null;
  // A film shot someone else is directing during a run (the riders' intro).
  let cinema: CameraShot | null = null;

  // Shake.
  let trauma = 0;

  /**
   * A cinematic beat that takes over follow and directed (not free): the
   * slingshot. A wide side shot that watches the band stretch, then pulls out
   * to follow the vehicle flying back up the track, until it lands.
   */
  const beat = { active: false, side: 1, age: 0, fired: -1, landed: -1, at: new THREE.Vector3() };

  const free = createFreeFly(ctx.canvas, () => mode === 'free' && ctx.game.run !== null);
  const view = createOrbit(ctx.canvas, camera, () => {
    const run = ctx.game.run;
    return run && mode !== 'free' && !cinema && !beat.active && ctx.game.state === 'run' ? run.vehicle.object : null;
  });

  function measure(run: RunInfo): void {
    const box = new THREE.Box3().setFromObject(run.vehicle.object);
    const extent = box.getSize(new THREE.Vector3());
    size = THREE.MathUtils.clamp(Math.max(extent.x, extent.y, extent.z) / 2, 0.9, 3);
  }

  function startShot(run: RunInfo, kind?: ShotKind): void {
    const speed = run.speed;
    const options = SHOTS.filter((k) => k !== shot.kind && (k !== 'trackside' || speed > 5));
    shot.kind = kind ?? rng.pick(options);
    shot.side = rng.chance() ? 1 : -1;
    shot.age = 0;
    shot.length = rng.range(3.5, 6);
    if (shot.kind === 'trackside') {
      // A tripod beside the track, ahead of the vehicle, that pans as it goes by.
      const p = run.vehicle.position();
      const z = p.z + Math.max(16, speed * 1.5);
      shot.anchor.set(shot.side * (run.track.halfWidth + 1.6), run.track.heightAt(z) + 2.2, z);
      shot.length = 8;
    }
    cut = true;
  }

  bus.on('run:ready', () => {
    const run = ctx.game.run;
    if (!run) return;
    measure(run);
    rng = createRng(run.trackSeed).fork('camera');
    sinceLaunch = 0;
    beat.active = false;
    cinema = null;
    orbit = 0;
    zoom = 1;
    trauma = 0;
    cut = true;
    view.reset();
    if (mode === 'free') {
      // Start free fly from a sensible spot instead of wherever the menu left the camera.
      const p = run.vehicle.position();
      anchor.set(p.x, p.y, p.z);
      camera.position.set(p.x + size * 2.4, p.y + size * 1.6, p.z + size * 4.2);
      camera.lookAt(anchor);
      free.enter(camera, anchor);
    }
  });
  bus.on('run:launch', () => {
    const run = ctx.game.run;
    if (run && mode === 'directed') startShot(run, 'side');
  });
  bus.on('vehicle:airborne', () => {
    const run = ctx.game.run;
    if (run?.launched && !run.result && mode === 'directed' && shot.age > 1.4 && run.speed > 8) {
      startShot(run, shot.kind === 'side' ? 'drone' : 'side');
    }
  });
  bus.on('gadget:catch', ({ position }) => {
    const run = ctx.game.run;
    if (!run?.launched || run.result) return;
    beat.active = true;
    beat.age = 0;
    beat.fired = -1;
    beat.landed = -1;
    beat.at.set(position.x, position.y, position.z);
    // Film from the open side of the track, so the posts do not block the view.
    beat.side = position.x > 0 ? -1 : 1;
  });
  bus.on('gadget:trigger', ({ kind }) => {
    const run = ctx.game.run;
    if (beat.active && kind === 'slingshot' && beat.fired < 0) {
      beat.fired = beat.age;
      trauma = Math.min(1, trauma + 0.35);
      return;
    }
    if (run?.launched && !run.result && mode === 'directed' && shot.age > 1.8 && !beat.active) startShot(run);
    trauma = Math.min(1, trauma + 0.25);
  });
  bus.on('vehicle:landed', () => {
    if (beat.active && beat.fired >= 0 && beat.landed < 0 && beat.age - beat.fired > 0.4) beat.landed = beat.age;
  });
  bus.on('vehicle:impact', ({ strength }) => {
    trauma = Math.min(1, trauma + strength * 0.6);
  });
  bus.on('nudge:used', () => {
    trauma = Math.min(1, trauma + 0.45);
  });

  /** Keep a camera position out of the ground. */
  function clearOfTrack(run: RunInfo, position: THREE.Vector3, margin: number): void {
    const floor = run.track.heightAt(position.z) + margin;
    if (position.y < floor) position.y = floor;
  }

  function showOff(run: RunInfo, p: THREE.Vector3): void {
    // At the gate: a slow three-quarter view from down the hill, looking back up at the build.
    const sway = Math.sin(clock * 0.45) * 0.9;
    want.position.set(p.x + (2.1 + sway) * size, p.y + 1.5 * size, p.z + 3.9 * size);
    want.look.set(p.x, p.y + 0.15 * size, p.z);
    want.fov = 58;
    want.stiffness = 3;
    clearOfTrack(run, want.position, 0.6);
  }

  function circle(run: RunInfo, p: THREE.Vector3, dt: number): void {
    orbit += dt * 0.3;
    const radius = 4.2 * size + 1.5;
    want.position.set(p.x + Math.sin(orbit) * radius, p.y + 1.6 * size + 1, p.z - Math.cos(orbit) * radius);
    want.look.set(p.x, p.y + 0.3, p.z);
    want.fov = 55;
    want.stiffness = 1.8;
    clearOfTrack(run, want.position, 1);
  }

  function follow(run: RunInfo, p: THREE.Vector3, speed: number): void {
    const back = 4.2 * size + 2 + Math.min(10, speed * 0.24);
    const height = 1.5 * size + 1 + Math.min(4.5, speed * 0.11);
    const ahead = 4 + Math.min(14, speed * 0.4);
    want.position.set(p.x * 0.55, p.y + height, p.z - back);
    clearOfTrack(run, want.position, 1.4 + size * 0.5);
    want.look.set(p.x * 0.8, THREE.MathUtils.lerp(p.y, run.track.heightAt(p.z + ahead), 0.45) + 0.5, p.z + ahead);
    want.fov = BASE_FOV + Math.min(22, speed * 0.55);
    // Ease in from the show-off shot, then stay tight on the vehicle.
    want.stiffness = sinceLaunch < 1.2 ? 2.4 : 6;
  }

  function directed(run: RunInfo, p: THREE.Vector3, speed: number, dt: number): void {
    shot.age += dt;
    const passed = shot.kind === 'trackside' && p.z > shot.anchor.z + 12 + speed * 0.4;
    if (shot.age > shot.length || passed) startShot(run);

    const wantZoom = 1 + Math.min(1.7, speed / 20) + (run.vehicle.isAirborne() ? 0.6 : 0);
    zoom += (wantZoom - zoom) * (1 - Math.exp(-dt * 1.8));
    const { side } = shot;
    want.stiffness = 4.5;
    want.fov = 55;
    switch (shot.kind) {
      case 'side':
        want.position.set(p.x + side * (4 * size + 4.5 * zoom), p.y + 1 + 1.9 * zoom, p.z + 1.5 + speed * 0.14);
        want.look.set(p.x, p.y + 0.4, p.z + 1 + speed * 0.12);
        break;
      case 'drone':
        want.position.set(p.x + side * 3, p.y + 4 * size + 6 * zoom, p.z - (3 * size + 5 * zoom));
        want.look.set(p.x, p.y, p.z + 3 + speed * 0.25);
        want.fov = 60;
        break;
      case 'head-on':
        want.position.set(p.x + side * 1.8 * size, p.y + 0.9 * size + 0.5 * zoom, p.z + 4 * size + 2.5 * zoom + speed * 0.3);
        want.look.set(p.x, p.y + 0.4, p.z);
        want.fov = 60;
        break;
      case 'trackside': {
        want.position.copy(shot.anchor);
        want.look.set(p.x, p.y + 0.3, p.z);
        // Long lens while the vehicle is far, widening as it sweeps past.
        const distance = want.position.distanceTo(want.look);
        want.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((3 * size + 3) / distance)), 14, 62);
        want.stiffness = 30;
        break;
      }
    }
    if (shot.kind !== 'trackside') clearOfTrack(run, want.position, 0.8);
  }

  /** The slingshot beat. Returns false once it is over. */
  function cinematic(run: RunInfo, p: THREE.Vector3, dt: number): boolean {
    beat.age += dt;
    const over = (beat.landed >= 0 && beat.age - beat.landed > 0.6) || (beat.fired >= 0 && beat.age - beat.fired > 4) || beat.age > 7;
    if (over) {
      beat.active = false;
      if (mode === 'directed') startShot(run, 'side');
      else sinceLaunch = Math.min(sinceLaunch, 0.6); // glide back behind the vehicle
      return false;
    }
    const { side, at } = beat;
    if (beat.fired < 0) {
      // Wind-up: a three-quarter view from behind the band on the open side, the
      // posts in the foreground and the vehicle out beyond them, stretching the rubber.
      const spread = Math.max(0, p.z - at.z);
      want.position.set(at.x + side * (5 + 1.5 * size + spread * 0.35), Math.max(at.y, p.y) + 2.2 + size * 0.6, at.z - 5 - spread * 0.4);
      want.look.set(at.x * 0.4 + p.x * 0.6, (at.y + p.y) / 2 + 0.3, at.z * 0.35 + p.z * 0.65);
      want.fov = 52;
      want.stiffness = 3;
    } else {
      // Release: side on to the flight, easing up and out a little to keep the hill it will land on in frame.
      const since = beat.age - beat.fired;
      const out = Math.min(1, since / 1.2);
      want.position.set(p.x + side * (6 + 2 * size + 4 * out), p.y + 1.5 + 2 * out, p.z + 2 + 3 * out);
      want.look.set(p.x, p.y - 0.3 * out, p.z - 1.5 * out);
      want.fov = 55 + 5 * out;
      want.stiffness = 4;
    }
    clearOfTrack(run, want.position, 1);
    return true;
  }

  function applyShake(dt: number): void {
    trauma = Math.max(0, trauma - dt * 1.6);
    if (trauma <= 0) return;
    const amount = trauma * trauma;
    const t = clock * 40;
    camera.position.x += Math.sin(t * 1.3) * 0.22 * amount;
    camera.position.y += Math.sin(t * 1.7 + 1) * 0.22 * amount;
    camera.rotateZ(Math.sin(t * 1.1 + 2) * 0.03 * amount);
  }

  function setFov(fov: number, blend: number): void {
    const next = camera.fov + (fov - camera.fov) * blend;
    if (Math.abs(next - camera.fov) < 0.01) return;
    camera.fov = next;
    camera.updateProjectionMatrix();
  }

  const rig: CameraRig = {
    get mode() {
      return mode;
    },
    get orbited() {
      return view.active;
    },
    resetView() {
      view.reset();
      if (mode === 'free' && ctx.game.run) {
        // Back to the spot free fly starts from: behind and above, looking at the vehicle.
        camera.position.set(anchor.x + size * 2.4, anchor.y + size * 1.6, anchor.z - size * 4.2);
        camera.lookAt(anchor);
        free.enter(camera, anchor);
      }
    },
    ownsPointer(id) {
      return view.owns(id);
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      view.reset();
      const run = ctx.game.run;
      if (run) {
        if (mode === 'free') free.enter(camera, anchor);
        else if (mode === 'directed') startShot(run, 'side');
        else sinceLaunch = Math.min(sinceLaunch, 0.6); // glide back behind the vehicle
      }
      bus.emit('camera:mode', { mode });
    },
    cycleMode() {
      rig.setMode(ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length] as CameraMode);
      return mode;
    },
    setStage(next, snap = false) {
      stage = next;
      if (snap) cut = true;
    },
    direct(next, snap = false) {
      const was = cinema;
      cinema = next;
      if (snap) cut = true;
      // Free fly picks up from wherever the film left the camera.
      if (was && !next && mode === 'free' && ctx.game.run) free.enter(camera, anchor);
    },
    shake(strength) {
      trauma = Math.min(1, trauma + strength);
    },
    update(dt) {
      clock += dt;
      const run = ctx.game.run;

      if (!run) {
        if (!stage) return;
        const sway = Math.sin(clock * 0.35) * (stage.sway ?? 0);
        want.position.set(stage.position.x + sway, stage.position.y, stage.position.z);
        want.look.set(stage.target.x, stage.target.y, stage.target.z);
        want.fov = stage.fov ?? BASE_FOV;
        want.stiffness = 3.5;
      } else {
        // Frame where the vehicle is drawn, not where physics last put it: physics
        // steps at 60 Hz, screens draw faster or unevenly, and chasing the raw pose
        // makes the vehicle judder (looks blurry) against the smoothly moving camera.
        const p = run.vehicle.renderPosition();
        anchor.set(p.x, p.y, p.z);
        const speed = run.speed;
        const live = run.launched && !run.result;
        if (live) sinceLaunch += dt;

        if (cinema) {
          want.position.set(cinema.position.x, cinema.position.y, cinema.position.z);
          want.look.set(cinema.target.x, cinema.target.y, cinema.target.z);
          want.fov = cinema.fov ?? BASE_FOV;
          want.stiffness = cinema.glide ?? 3.5;
        } else if (mode === 'free') {
          setFov(BASE_FOV, 1 - Math.exp(-dt * 6));
          free.apply(camera, anchor, dt, (_x, z) => run.track.heightAt(z) + 0.4);
          cut = false;
          return;
        } else if (run.result) circle(run, anchor, dt);
        else if (!run.launched) showOff(run, anchor);
        else if (beat.active && cinematic(run, anchor, dt)) {
          // The beat has the camera.
        } else if (mode === 'follow') follow(run, anchor, speed);
        else directed(run, anchor, speed, dt);
        // The player's orbit, except while a film shot or the slingshot beat has the camera.
        if (!cinema && !beat.active) {
          view.apply(want.position, want.look, anchor);
          if (view.active) clearOfTrack(run, want.position, 0.6);
          // Follow the finger closely while it drags.
          if (view.dragging) want.stiffness = Math.max(want.stiffness, 12);
        }
      }

      const blend = cut ? 1 : 1 - Math.exp(-dt * want.stiffness);
      const lookBlend = cut ? 1 : 1 - Math.exp(-dt * Math.max(8, want.stiffness * 1.5));
      cut = false;
      camera.position.lerp(want.position, blend);
      look.lerp(want.look, lookBlend);
      setFov(want.fov, blend);
      camera.lookAt(look);
      applyShake(dt);
    },
    dispose() {
      free.dispose();
      view.dispose();
    },
  };
  return rig;
}
