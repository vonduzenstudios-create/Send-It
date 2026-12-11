import { MAX_ATTACHMENTS, MAX_EXTRA_WHEELS, MAX_WINGS, makeAttachment, makeBuild, makeSideMount } from './build';
import type {
  WheelCorner,
  Attachment,
  AudioModule,
  ExtraWheel,
  Wing,
  BuildSession,
  CameraRig,
  GameApi,
  GameState,
  JunkDump,
  LeaderboardService,
  NudgeController,
  PartId,
  RunInfo,
  RunResult,
  Settings,
  Track,
  TrackModule,
  UiModule,
  Vehicle,
  VehicleBuild,
  VehicleModule,
} from './contracts';
import type { EventBus } from './events';
import { createRng, randomSeed } from './rng';
import { sanitizeSettings, saveSettings } from './settings';

/** The feature areas, as core sees them. */
export interface Modules {
  vehicles: VehicleModule;
  tracks: TrackModule;
  camera: CameraRig;
  nudges: NudgeController;
  audio: AudioModule;
  leaderboard: LeaderboardService;
  ui: UiModule;
}

/** A run ends once the vehicle has been slower than this (m/s) ... */
const STOP_SPEED = 0.3;
/** ... for this long (s). */
const STOP_TIME = 1.5;
/** Below the track surface by this much (m) also ends the run: it fell off the world. */
const FALL_DEPTH = 20;

interface MutableBuild extends BuildSession {
  dump: JunkDump;
  seed: number;
  selection: { frame: PartId | null; wheels: PartId | null; wheelSet: (PartId | null)[]; extraWheels: ExtraWheel[]; wings: Wing[]; attachments: Attachment[] };
  remaining: number;
  truckloadsLeft: number;
}

/** Extra truckloads a player may call in per build. */
const EXTRA_TRUCKLOADS = 1;

interface MutableRun extends RunInfo {
  vehicle: Vehicle;
  track: Track;
  launched: boolean;
  distance: number;
  speed: number;
  smash: number;
  result: RunResult | null;
  time: number;
  topSpeed: number;
  stillFor: number;
}

export interface GameHost extends GameApi {
  /** Give the game its modules. Call once, before the loop starts. */
  attach(modules: Modules): void;
  fixedUpdate(dt: number): void;
  update(dt: number): void;
}

/** The state flow and run bookkeeping. No rendering, no DOM: it runs headless in tests. */
export function createGame(bus: EventBus, initialSettings: Settings): GameHost {
  let modules: Modules | null = null;
  let state: GameState = 'menu';
  let settings = initialSettings;
  let build: MutableBuild | null = null;
  let run: MutableRun | null = null;

  const mods = (): Modules => {
    if (!modules) throw new Error('Game modules are not attached yet (use System.start() instead of your create function)');
    return modules;
  };

  function setState(to: GameState): void {
    if (to === state) return;
    const from = state;
    state = to;
    bus.emit('state:change', { from, to });
  }

  function disposeRun(): void {
    if (!run) return;
    run.vehicle.dispose();
    run.track.dispose();
    run = null;
  }

  function completeBuild(timedOut: boolean): void {
    if (!build) return;
    const { dump, selection, seed } = build;
    if (timedOut) {
      // Out of time: the pile decides for you.
      const rng = createRng(seed).fork('autofill');
      selection.frame ??= dump.frames.length ? rng.pick(dump.frames) : null;
      // Bare corners get a lucky dip from the wheels still lying in the pile.
      const left = [...dump.wheels];
      for (const id of [...selection.wheelSet, ...selection.extraWheels.map((wheel) => wheel.part)]) {
        const at = id === null ? -1 : left.indexOf(id);
        if (at >= 0) left.splice(at, 1);
      }
      const spares = rng.shuffle(left);
      selection.wheelSet = selection.wheelSet.map((id) => id ?? spares.pop() ?? null);
      selection.wheels = selection.wheelSet[0] ?? null;
    }
    if (!selection.frame || !selection.wheels || selection.wheelSet.includes(null)) return;
    const finished = makeBuild(selection.frame, selection.wheels, seed, selection.attachments, selection.wheelSet as PartId[], {
      extraWheels: selection.extraWheels,
      wings: selection.wings,
      ...(settings.rider !== 'random' ? { rider: settings.rider } : {}),
    });
    build = null;
    bus.emit('build:complete', { build: finished, timedOut });
    game.startRun(finished);
  }

  // Smash points are counted from the moment the gate drops until the vehicle stops.
  bus.on('smash:score', ({ points }) => {
    if (run && run.launched && !run.result) run.smash += points;
  });
  /** How many copies of a part are still lying in the pile: each one in the dump is used once. */
  function spare(id: PartId): number {
    if (!build) return 0;
    const { dump, selection } = build;
    const count = (ids: readonly (PartId | null)[]): number => ids.filter((other) => other === id).length;
    return (
      count(dump.wheels) + count(dump.wings) + count(dump.junk)
      - count(selection.wheelSet) - count(selection.extraWheels.map((wheel) => wheel.part))
      - count(selection.wings.map((wing) => wing.part)) - count(selection.attachments.map((junk) => junk.part))
    );
  }

  function endRun(): void {
    if (!run || run.result) return;
    run.result = {
      build: run.build,
      trackSeed: run.trackSeed,
      distance: run.distance,
      duration: run.time,
      topSpeed: run.topSpeed,
      smash: run.smash,
      testRun: run.testRun,
    };
    bus.emit('run:end', run.result);
    setState('results');
  }

  const game: GameHost = {
    attach(m) {
      modules = m;
      for (const system of [m.vehicles, m.tracks, m.camera, m.nudges, m.audio, m.ui]) system.start?.();
    },

    get state() {
      return state;
    },
    get settings() {
      return settings;
    },
    updateSettings(patch) {
      settings = sanitizeSettings({ ...settings, ...patch });
      saveSettings(settings);
      bus.emit('settings:change', { settings });
    },

    get build() {
      return build;
    },
    get run() {
      return run;
    },

    startBuild() {
      disposeRun();
      const seed = randomSeed();
      const dump = mods().vehicles.catalogue.dump(createRng(seed).fork('dump'));
      build = {
        dump,
        seed,
        selection: { frame: null, wheels: null, wheelSet: [null, null, null, null], extraWheels: [], wings: [], attachments: [] },
        remaining: settings.buildSeconds,
        truckloadsLeft: EXTRA_TRUCKLOADS,
        get ready() {
          return this.selection.frame !== null && !this.selection.wheelSet.includes(null);
        },
      };
      setState('build');
      bus.emit('build:start', { seconds: settings.buildSeconds });
    },

    pickPart(id) {
      if (!build) return;
      const { dump, selection } = build;
      if (dump.frames.includes(id)) {
        // The first frame chosen is locked in for the rest of the build (the person's call).
        if (selection.frame) return;
        selection.frame = id;
        bus.emit('build:pick', { kind: 'frame', partId: id });
      } else if (dump.wheels.includes(id)) {
        const corner = selection.wheelSet.indexOf(null);
        if (corner >= 0) game.mountWheel(id, corner as WheelCorner);
      }
    },

    extraTruckload() {
      if (!build || build.truckloadsLeft <= 0) return null;
      build.truckloadsLeft--;
      const { dump } = build;
      const load = mods().vehicles.catalogue.dump(createRng(build.seed).fork(`truckload-${build.truckloadsLeft}`));
      // A smaller load than the first, and no frame the pile already has (frames are all different).
      const half = (ids: PartId[]): PartId[] => ids.slice(0, Math.ceil(ids.length / 2));
      const added: JunkDump = {
        // Once a frame is on, no more frames come: the frame is locked.
        frames: build.selection.frame ? [] : load.frames.filter((id) => !dump.frames.includes(id)).slice(0, 3),
        wheels: half(load.wheels),
        junk: half(load.junk),
        wings: half(load.wings),
      };
      dump.frames.push(...added.frames);
      dump.wheels.push(...added.wheels);
      dump.junk.push(...added.junk);
      dump.wings.push(...added.wings);
      bus.emit('build:refill', { added });
      return added;
    },

    mountWheel(id, corner) {
      if (!build || !build.dump.wheels.includes(id) || !(corner >= 0 && corner < 4)) return false;
      const { selection } = build;
      if (selection.wheelSet[corner] === id) return true;
      // A wheel stays on once it is on: no swapping (only `unmountWheel`, the undo, takes it off).
      if (selection.wheelSet[corner] !== null) return false;
      if (spare(id) < 1) return false;
      selection.wheelSet[corner] = id;
      selection.wheels = selection.wheelSet.find((wheel) => wheel !== null) ?? null;
      bus.emit('build:pick', { kind: 'wheel', partId: id });
      return true;
    },

    unmountWheel(corner) {
      if (!build || !(corner >= 0 && corner < 4)) return;
      const { selection } = build;
      if (selection.wheelSet[corner] === null) return;
      selection.wheelSet[corner] = null;
      selection.wheels = selection.wheelSet.find((wheel) => wheel !== null) ?? null;
      bus.emit('build:detach', { count: selection.attachments.length });
    },

    mountExtraWheel(id, side, z) {
      if (!build || !build.dump.wheels.includes(id)) return false;
      const { selection } = build;
      if (!selection.frame || selection.extraWheels.length >= MAX_EXTRA_WHEELS || spare(id) < 1) return false;
      selection.extraWheels.push(makeSideMount(id, side, z));
      bus.emit('build:pick', { kind: 'wheel', partId: id });
      return true;
    },

    removeExtraWheel(index) {
      if (!build) return;
      const { extraWheels, attachments } = build.selection;
      const at = index ?? extraWheels.length - 1;
      if (at < 0 || at >= extraWheels.length) return;
      extraWheels.splice(at, 1);
      bus.emit('build:detach', { count: attachments.length });
    },

    mountWing(id, side, z) {
      if (!build || !(build.dump.wings ?? []).includes(id)) return false;
      const { selection } = build;
      if (!selection.frame || selection.wings.length >= MAX_WINGS || spare(id) < 1) return false;
      selection.wings.push(makeSideMount(id, side, z));
      bus.emit('build:pick', { kind: 'wing', partId: id });
      return true;
    },

    removeWing(index) {
      if (!build) return;
      const { wings, attachments } = build.selection;
      const at = index ?? wings.length - 1;
      if (at < 0 || at >= wings.length) return;
      wings.splice(at, 1);
      bus.emit('build:detach', { count: attachments.length });
    },

    attachJunk(id, position, rotation, on) {
      if (!build?.ready || !build.dump.junk.includes(id)) return false;
      const { attachments } = build.selection;
      if (attachments.length >= MAX_ATTACHMENTS || spare(id) < 1) return false;
      if (on !== undefined && !(Number.isInteger(on) && on >= 0 && on < attachments.length)) return false;
      attachments.push(makeAttachment(id, position, rotation, on));
      bus.emit('build:attach', { partId: id, count: attachments.length });
      return true;
    },

    removeAttachment(index) {
      if (!build) return;
      const { attachments } = build.selection;
      const at = index ?? attachments.length - 1;
      if (at < 0 || at >= attachments.length) return;
      // It goes with everything stacked on it (and on those, and so on); the rest keep their links.
      const gone = new Set([at]);
      attachments.forEach((a, i) => {
        if (a.on !== undefined && gone.has(a.on)) gone.add(i);
      });
      const kept = attachments.filter((_, i) => !gone.has(i));
      const newIndex = new Map<number, number>();
      attachments.forEach((_, i) => {
        if (!gone.has(i)) newIndex.set(i, newIndex.size);
      });
      attachments.length = 0;
      for (const a of kept) {
        const { on: parent, ...rest } = a;
        attachments.push(parent === undefined ? rest : { ...rest, on: newIndex.get(parent)! });
      }
      bus.emit('build:detach', { count: attachments.length });
    },

    finishBuild() {
      if (build?.ready) completeBuild(false);
    },

    skipTimer() {
      // As if the timer had just run out: anything missing is filled from the pile.
      if (build) completeBuild(!build.ready);
    },

    startRun(vehicleBuild: VehicleBuild, options = {}) {
      const { vehicles, tracks } = mods();
      if (!vehicles.catalogue.isValid(vehicleBuild)) {
        console.warn('[game] startRun: build uses unknown parts', vehicleBuild);
        return;
      }
      disposeRun();
      build = null;
      const trackSeed = (options.trackSeed ?? randomSeed()) >>> 0;
      const track = tracks.create(trackSeed);
      const vehicle = vehicles.spawn(vehicleBuild, track.start);
      vehicle.setHeld(true);
      const testRun = options.testRun ?? false;
      run = {
        build: vehicleBuild,
        trackSeed,
        testRun,
        vehicle,
        track,
        launched: false,
        distance: 0,
        speed: 0,
        smash: 0,
        result: null,
        time: 0,
        topSpeed: 0,
        stillFor: 0,
      };
      setState('run');
      bus.emit('run:ready', { build: vehicleBuild, trackSeed, testRun });
    },

    launch() {
      if (!run || run.launched || state !== 'run') return;
      run.launched = true;
      run.vehicle.setHeld(false);
      bus.emit('run:launch', {});
    },

    retry() {
      if (run) game.startRun(run.build, { trackSeed: run.trackSeed, testRun: run.testRun });
    },

    toMenu() {
      disposeRun();
      build = null;
      setState('menu');
    },

    get catalogue() {
      return mods().vehicles.catalogue;
    },
    get camera() {
      return mods().camera;
    },
    get nudges() {
      return mods().nudges;
    },
    get leaderboard() {
      return mods().leaderboard;
    },
    get vehicles() {
      return mods().vehicles;
    },

    fixedUpdate(dt) {
      const m = mods();
      m.nudges.fixedUpdate?.(dt);
      m.vehicles.fixedUpdate?.(dt);
      m.tracks.fixedUpdate?.(dt);
      if (run) {
        run.vehicle.fixedUpdate(dt);
        run.track.fixedUpdate(dt, [run.vehicle]);
      }
    },

    update(dt) {
      const m = mods();

      if (state === 'build' && build) {
        const before = Math.ceil(build.remaining);
        build.remaining = Math.max(0, build.remaining - dt);
        const after = Math.ceil(build.remaining);
        if (after !== before) bus.emit('build:tick', { remaining: after });
        if (build.remaining <= 0) completeBuild(true);
      }

      if (run) {
        const { vehicle, track } = run;
        vehicle.update(dt);
        const position = vehicle.position();
        track.update(dt, position.z);

        if (run.launched && !run.result) {
          run.time += dt;
          run.speed = vehicle.speed();
          run.distance = Math.max(0, position.z - track.start.position.z);
          run.topSpeed = Math.max(run.topSpeed, run.speed);
          bus.emit('run:progress', { distance: run.distance, speed: run.speed, airborne: vehicle.isAirborne() });

          run.stillFor = run.speed < STOP_SPEED ? run.stillFor + dt : 0;
          const fellOff = position.y < track.heightAt(position.z) - FALL_DEPTH;
          if (run.stillFor >= STOP_TIME || fellOff) endRun();
        }
      }

      m.vehicles.update?.(dt);
      m.tracks.update?.(dt);
      m.nudges.update?.(dt);
      m.camera.update?.(dt);
      m.audio.update?.(dt);
      m.ui.update?.(dt);
    },
  };

  return game;
}
