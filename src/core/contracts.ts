/**
 * Shared contracts. This file is the agreement between the feature areas.
 * Each area implements its own interface in its own folder and talks to the
 * others only through these types, the event bus and GameContext.
 *
 * World axes (metres, kilograms, seconds):
 *   +Z  down the track (distance grows with z; the start line is z = 0)
 *   +Y  up
 *   +X  across the track (the track is centred on x = 0)
 *
 * Additive changes here (a new optional field, a new GadgetKind) are fine.
 * Changing an existing signature affects several areas: call it out in the
 * pull request description.
 */
import type { Collider, RigidBody, World } from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import type { Assets } from './assets';
import type { EventBus, Unsubscribe } from './events';
import type { Rng } from './rng';

// ---------------------------------------------------------------- basics

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** The game flow: menu -> build -> run -> results -> (build | menu). */
export type GameState = 'menu' | 'build' | 'run' | 'results';

/** Anything with per-step or per-frame work. All hooks are optional. */
export interface System {
  /**
   * Called once, after every module has been created. This is the first
   * moment `ctx.game.catalogue`, `.camera`, `.nudges`, `.leaderboard` and
   * `.vehicles` may be used; inside your create function they throw.
   */
  start?(): void;
  /** Called once per fixed physics step, before the world steps. */
  fixedUpdate?(dt: number): void;
  /** Called once per rendered frame, after physics. `dt` is real frame time. */
  update?(dt: number): void;
  dispose?(): void;
}

// ---------------------------------------------------------------- settings

export interface Settings {
  playerName: string;
  /** God-finger flicks per run. Default 3. */
  nudgeCount: number;
  /** Length of the build phase in seconds. */
  buildSeconds: number;
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
  /** Silences everything without losing the two volume levels. */
  muted: boolean;
  cameraMode: CameraMode;
  /** Tilt the phone (or hold arrow keys / A-D) to lean the rider and steer very gently. Default on. */
  tiltSteer: boolean;
  /** How little tilt gives a full lean: 1 is the default, 2 needs half the tilt. 0.25..3. */
  tiltSensitivity: number;
  /** How much the graphics may cost. `auto` picks for the device and steps down if frames drop. */
  quality: GraphicsQuality;
  /** The character picked on the select screen (an id from src/riders), or `random`. Stored in each new build. */
  rider: string;
}

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';

/** The skies a run can have. Chosen from the track seed by `src/atmosphere`. */
export type WeatherKind = 'clear' | 'sunset' | 'overcast' | 'rain' | 'storm' | 'snow' | 'mist' | 'dusk';

// ---------------------------------------------------------------- parts and builds

/**
 * `junk` is loose stuff glued onto the vehicle for weight distribution
 * (including the sticks that used to be axles: a rolling pin, a hockey
 * stick). `wing` is a plank (or something plank-like) sticking out of the
 * side as a stabiliser. There is no axle slot any more: wheels bolt
 * straight onto the frame.
 */
export type PartKind = 'frame' | 'wheel' | 'junk' | 'wing';

/** Stable, lowercase, `[a-z0-9-]+`. Stored in leaderboards: never rename one. */
export type PartId = string;

/**
 * What the player is allowed to see about a part. Stats (mass, grip, bounce,
 * drag, spring rate and so on) are deliberately absent: they stay private to
 * src/vehicle so the player has to learn them by testing.
 */
export interface PartInfo {
  id: PartId;
  kind: PartKind;
  /** Display name, e.g. "Twin Bed Frame". */
  name: string;
}

/**
 * A vehicle, as stored and shared. Small, JSON-safe and versioned, because
 * the leaderboard keeps these and replays them. A build plus the parts
 * catalogue must always produce the same vehicle.
 */
export interface VehicleBuild {
  /** Format version. Bump only with a migration in core/build.ts. */
  v: 1;
  frame: PartId;
  /**
   * Old builds only. Vehicles once had an axle slot (rolling pin, broom...)
   * that the wheels hung from; builds saved then keep it and still drive on
   * it, so their scores replay. New builds never have it: their wheels bolt
   * onto the frame, and the old axle parts are junk.
   */
  axle?: PartId;
  /**
   * The wheel type. With `wheelSet` absent it is used at all four corners;
   * otherwise it equals `wheelSet[0]` (kept so older readers still work).
   */
  wheels: PartId;
  /**
   * One wheel type per corner, when they are not all the same. Use
   * `wheelAt(build, corner)` from core/build.ts instead of reading this.
   */
  wheelSet?: WheelSet;
  /**
   * Wheels beyond the four corners, each on its own stub with its own
   * suspension. Absent when there are none.
   */
  extraWheels?: ExtraWheel[];
  /** Planks sticking out of the sides as stabilisers. Absent when there are none. */
  wings?: Wing[];
  /** Junk glued onto the vehicle, in the order it was stuck on. May be empty. */
  attachments: Attachment[];
  /** Seeds per-vehicle variation (cosmetics, small tolerances). */
  seed: number;
  /**
   * Who rides it: a character id from src/riders, picked on the character
   * select screen. Looks only. Absent means random, picked from `seed`; an id
   * the game no longer has falls back the same way.
   */
  rider?: string;
}

/**
 * Wheels by corner, looking at the vehicle in its own space (+Z forward):
 * `[front -X, front +X, rear -X, rear +X]`.
 */
export type WheelSet = [PartId, PartId, PartId, PartId];
/** Index into a WheelSet. */
export type WheelCorner = 0 | 1 | 2 | 3;

/**
 * Something mounted on one side of the frame, at a point along its length.
 * `z` is in metres in the frame's local space (+Z forward), stored to the
 * millimetre. The vehicle clamps it to the frame's length, so a raw drop
 * point is fine.
 */
export interface SideMount {
  part: PartId;
  /** -1 is the -X side, +1 the +X side. */
  side: -1 | 1;
  z: number;
}
/**
 * A wheel beyond the four corners. Several dropped on the same spot stack
 * outwards, like the twin rear wheels of a lorry.
 */
export type ExtraWheel = SideMount;
/** A plank sticking out sideways from the top edge of the frame. */
export type Wing = SideMount;

/**
 * One piece of junk glued to the vehicle. The pose is in the frame's local
 * space (origin at the frame's centre, axes as the world axes when the
 * vehicle sits level and points down the track).
 *
 * Values are quantised by `makeAttachment` in core/build.ts (millimetres,
 * and thousandths for the quaternion) so a build survives a round trip
 * through text exactly. Normalise the quaternion before using it.
 */
export interface Attachment {
  part: PartId;
  /** [x, y, z] in metres. */
  position: [number, number, number];
  /** Quaternion [x, y, z, w]. */
  rotation: [number, number, number, number];
  /**
   * Index of the earlier attachment this one is glued onto, when it was
   * stuck on another piece of junk rather than the frame. Absent means the
   * frame. Knock the piece underneath off and everything on it goes too.
   */
  on?: number;
}

/**
 * The random pile of parts offered in one build phase. Every entry is one
 * physical thing that can be used once. Wheels, junk and wings often come as
 * several copies of the same part (the same id more than once); frames are
 * all different.
 */
export interface JunkDump {
  frames: PartId[];
  /** Always enough to fill the four corners. */
  wheels: PartId[];
  /** Loose objects that can be glued on. */
  junk: PartId[];
  /** Planks and the like that mount on the sides as stabilisers. */
  wings: PartId[];
}

/** The live state of a build phase. Owned by core; the UI reads it and calls GameApi. */
export interface BuildSession {
  readonly dump: JunkDump;
  /** Seed the dump was made from, and the seed the finished build will carry. */
  readonly seed: number;
  readonly selection: {
    frame: PartId | null;
    /** The wheel on the first filled corner, or null with no wheels on yet. */
    wheels: PartId | null;
    /** What is on each corner so far (see WheelSet for the order). */
    readonly wheelSet: readonly (PartId | null)[];
    /** Wheels beyond the four corners, in the order they were put on. */
    readonly extraWheels: readonly ExtraWheel[];
    /** Side planks, in the order they were put on. */
    readonly wings: readonly Wing[];
    readonly attachments: readonly Attachment[];
  };
  /** Seconds left on the build timer. */
  readonly remaining: number;
  /** How many more truckloads the player may still call in (`GameApi.extraTruckload`). */
  readonly truckloadsLeft: number;
  /** True once a frame and all four wheels are on. */
  readonly ready: boolean;
}

export interface PartCatalogue {
  /** Every part of a kind, in a stable order. */
  parts(kind: PartKind): readonly PartInfo[];
  get(id: PartId): PartInfo | undefined;
  /** A reproducible junk dump for one build phase. */
  dump(rng: Rng): JunkDump;
  /** True if every part id in the build exists and is of the right kind. */
  isValid(build: VehicleBuild): boolean;
}

// ---------------------------------------------------------------- vehicle  (src/vehicle)

/** Where and how to place a vehicle: centre of the lane, on the surface. */
export interface SpawnPoint {
  /** A point on the track surface. */
  position: Vec3;
  /** Downhill slope of the surface there, in radians (0 = flat, positive = descending). */
  pitch: number;
}

export interface Vehicle {
  readonly build: VehicleBuild;
  /** Root of the visuals. The vehicle adds it to the scene and removes it on dispose. */
  readonly object: THREE.Object3D;
  /** The main body: what cameras follow, what distance is measured from. */
  readonly chassis: RigidBody;
  /** Every rigid body of the vehicle, chassis included. Blasts and (later) breakage use this. */
  readonly bodies: readonly RigidBody[];
  /** Where the chassis is in the physics world right now. Use it for rules: distance, gadgets, triggers. */
  position(): Vec3;
  /**
   * Where the chassis is drawn this frame: between the last two physics steps
   * (see `Physics.alpha`). Cameras and anything else that frames the vehicle
   * must use this, or the vehicle judders against the scenery.
   */
  renderPosition(): Vec3;
  /** The chassis rotation drawn this frame, to go with `renderPosition`. */
  renderRotation(): { x: number; y: number; z: number; w: number };
  velocity(): Vec3;
  /** Linear speed of the chassis in m/s. */
  speed(): number;
  /** True while no part of the vehicle touches anything. */
  isAirborne(): boolean;
  /** Held = frozen on the start line by the gate. Release to start rolling. */
  setHeld(held: boolean): void;
  /** A push at the centre of mass, in newton-seconds. Gadgets and nudges use this. */
  applyImpulse(impulse: Vec3): void;
  /** A twist, in newton-metre-seconds. */
  applyTorqueImpulse(impulse: Vec3): void;
  /** Suspension, drag and other forces, once per physics step. */
  fixedUpdate(dt: number): void;
  /** Copy physics poses onto the visuals, once per frame. */
  update(dt: number): void;
  dispose(): void;
}

export interface VehicleModule extends System {
  readonly catalogue: PartCatalogue;
  /** Assembles a physics vehicle from a build and puts it on the track. */
  spawn(build: VehicleBuild, at: SpawnPoint): Vehicle;
  /** A detached, physics-free model of one part, for the build screen. Caller disposes. */
  createPartPreview(id: PartId): THREE.Object3D;
  /**
   * A detached, physics-free model of a whole (possibly unfinished) vehicle,
   * centred on the frame's origin, so the build screen can show it and
   * raycast against it to find where a dragged piece of junk lands. Caller
   * disposes.
   */
  createBuildPreview(parts: {
    frame: PartId;
    /** Old builds only (see VehicleBuild.axle). */
    axle?: PartId | null;
    wheels: PartId | null;
    /** Per-corner wheels, when they differ. Wins over `wheels`. */
    wheelSet?: WheelSet;
    /** Wheels beyond the four corners. */
    extraWheels?: readonly ExtraWheel[];
    wings?: readonly Wing[];
    attachments: readonly Attachment[];
  }): THREE.Object3D;
}

/**
 * Put one of these on `rigidBody.userData` so collision handlers can tell
 * what they hit: `(collider.parent()?.userData as BodyTag | undefined)`.
 */
export type BodyTag =
  | { kind: 'vehicle'; vehicle: Vehicle }
  | { kind: 'track' }
  /** A piece that broke off a vehicle and is rolling around on its own. */
  | { kind: 'debris'; partId: PartId }
  | { kind: 'gadget'; gadget: GadgetKind }
  /** A loose thing on the track that is there to be smashed through (bowling pin, cone ...). */
  | { kind: 'prop'; prop: SmashKind };

/** The loose things a vehicle can smash through. The track area may add more. */
export type SmashKind =
  | 'pin'
  | 'cone'
  | 'can'
  | 'jello'
  | 'box'
  | 'gnome'
  | 'domino'
  | 'ball'
  | 'glass'
  // Road works
  | 'sign'
  | 'barricade'
  | 'post'
  | 'barrow'
  | 'potty'
  | 'tape'
  // Pets and troll kids
  | 'pet'
  | 'tripline';

// ---------------------------------------------------------------- track  (src/track)

/** Known gadget kinds. The track area may add more. */
export type GadgetKind =
  | 'ramp'
  | 'booster'
  | 'dynamite'
  | 'conveyor'
  | 'bump'
  | 'trampoline'
  | 'fan'
  | 'cannon'
  | 'geyser'
  | 'bumper'
  | 'log'
  | 'slick'
  | 'slingshot'
  | 'barrel'
  | (string & {});

/** How a track is dressed. Looks only; picked from the track seed. */
export type TrackThemeId = 'toy' | 'paved' | 'dirt' | 'desert' | 'snow';

/**
 * One run's track. Infinite, straight, never uphill. It must be a pure
 * function of its seed: the same seed gives the same surface and gadgets, no
 * matter how fast the vehicle travels or how far ahead has been generated.
 */
export interface Track {
  readonly seed: number;
  /** The road this track is dressed as (for matching weather, music or a label to it). Never changes how it drives. */
  readonly theme: { readonly id: TrackThemeId; readonly name: string };
  readonly start: SpawnPoint;
  /** Half the drivable width in metres. */
  readonly halfWidth: number;
  /** Surface height at distance z. Must never increase as z grows. */
  heightAt(z: number): number;
  /** Downhill slope at z in radians, always >= 0. */
  slopeAt(z: number): number;
  /** Gadget behaviour, once per physics step. */
  fixedUpdate(dt: number, vehicles: readonly Vehicle[]): void;
  /** Build what is ahead of `focusZ`, drop what is far behind. Once per frame. */
  update(dt: number, focusZ: number): void;
  dispose(): void;
}

export interface TrackModule extends System {
  create(seed: number): Track;
}

// ---------------------------------------------------------------- camera, nudge, ui  (src/camera, src/nudge, src/ui)

export type CameraMode = 'follow' | 'directed' | 'free';

/**
 * A fixed shot for screens that have no run to look at (the menu, the build
 * yard). World space.
 */
export interface CameraShot {
  position: Vec3;
  target: Vec3;
  /** Vertical field of view in degrees. Default 65. */
  fov?: number;
  /** Gentle side-to-side drift in metres, so a still screen feels alive. Default 0. */
  sway?: number;
  /** How quickly the camera catches up with this shot (1/s). Default 3.5. */
  glide?: number;
}

/** Drives `ctx.camera`. Finds its target through `ctx.game.run`. */
export interface CameraRig extends System {
  readonly mode: CameraMode;
  setMode(mode: CameraMode): void;
  /** follow -> directed -> free -> follow. Returns the new mode. */
  cycleMode(): CameraMode;
  /** True while the player has dragged the camera round the vehicle (follow, director). */
  readonly orbited?: boolean;
  /** Undo the player's orbit (and put free fly back behind the vehicle). */
  resetView?(): void;
  /** True if this pointer's gesture was used to move the camera, so it is not a flick. */
  ownsPointer?(pointerId: number): boolean;
  /**
   * Where the camera sits while there is no run (menu, build). The UI sets
   * this; a run always takes over. `cut` jumps there instead of gliding.
   */
  setStage?(shot: CameraShot | null, cut?: boolean): void;
  /**
   * A film shot that takes over the run camera, whatever the mode, until it is
   * set back to null (the riders' walk-around intro). Set it again every frame
   * to move the camera. `cut` jumps there instead of gliding; with null it cuts
   * straight back to the mode's own shot.
   */
  direct?(shot: CameraShot | null, cut?: boolean): void;
  /** A jolt, 0..1. The rig already shakes on `vehicle:impact` by itself. */
  shake?(strength: number): void;
}

/** The "god finger flick". Refills to `settings.nudgeCount` on every `run:ready`. */
export interface NudgeController extends System {
  readonly remaining: number;
  /**
   * Spend one nudge on the current vehicle. `direction` is a rough world
   * direction from the gesture; omit it for a plain forward-and-up flick.
   * Returns false (and emits `nudge:denied`) if none are left or no run is live.
   */
  flick(direction?: Vec3): boolean;
}

/** Menu, build screen, HUD, results, settings. Renders into `ctx.uiRoot`. */
export type UiModule = System;

// ---------------------------------------------------------------- audio  (src/audio)

/** Chiptune music and synthesised sfx. Listens to the event bus on its own. */
export interface AudioModule extends System {
  /** Browsers only allow sound after a gesture; core calls this on the first tap. */
  unlock(): void;
}

// ---------------------------------------------------------------- leaderboard  (src/leaderboard)

export interface LeaderboardEntry {
  id: string;
  name: string;
  build: VehicleBuild;
  /** Metres. */
  distance: number;
  /** Track the run was made on, so it can be replayed exactly. */
  trackSeed: number;
  /** Unix time in milliseconds. */
  createdAt: number;
}

export type NewLeaderboardEntry = Pick<LeaderboardEntry, 'name' | 'build' | 'distance' | 'trackSeed'> & {
  /** Seconds the run took (RunResult.duration). The online board refuses a run faster than is possible. */
  duration?: number;
};

/** Async on purpose: the local-storage version will be swapped for a hosted one. */
export interface LeaderboardService {
  submit(entry: NewLeaderboardEntry): Promise<{ entry: LeaderboardEntry; rank: number }>;
  /** Best first. */
  top(limit?: number): Promise<LeaderboardEntry[]>;
  get(id: string): Promise<LeaderboardEntry | null>;
}

// ---------------------------------------------------------------- run

export interface RunResult {
  build: VehicleBuild;
  trackSeed: number;
  /** Metres from the start line to where the vehicle stopped. */
  distance: number;
  /** Seconds from launch to stop. */
  duration: number;
  /** m/s */
  topSpeed: number;
  /** Smash points: knocked-over pins, cones and the like. Just for fun; never saved or ranked. */
  smash: number;
  /** True when this was someone's leaderboard vehicle taken for a spin. */
  testRun: boolean;
}

/** The run in progress (or just finished, while results are showing). */
export interface RunInfo {
  readonly build: VehicleBuild;
  readonly trackSeed: number;
  readonly testRun: boolean;
  readonly vehicle: Vehicle;
  readonly track: Track;
  /** False while the vehicle waits at the gate. */
  readonly launched: boolean;
  readonly distance: number;
  readonly speed: number;
  /** Smash points so far. */
  readonly smash: number;
  /** Set once the vehicle has stopped. */
  readonly result: RunResult | null;
}

// ---------------------------------------------------------------- core services

export interface Physics {
  /**
   * The Rapier world. It is stepped by core at `fixedDt`; do not step it
   * yourself. For Rapier's constructors, `import RAPIER from
   * '@dimforge/rapier3d-compat'` directly: core has initialised it before
   * any module is created.
   */
  readonly world: World;
  readonly fixedDt: number;
  /**
   * How far the frame being drawn sits between the last physics step and the
   * next (0..1). Physics runs at a fixed 60 Hz but screens draw at 60, 90, 120
   * Hz or unevenly, so anything drawn straight from a body's pose stutters
   * (and looks blurry or doubled when it moves across the screen). Draw it at
   * `previous + alpha * (current - previous)` instead. Core sets this each frame.
   */
  readonly alpha: number;
  /** Start/stop of contact or sensor overlap for this collider. Enables the needed events for you. */
  onCollision(collider: Collider, handler: (other: Collider, started: boolean) => void): Unsubscribe;
  /** Contact force above the collider's threshold, in newtons. Enables the needed events for you. */
  onContactForce(collider: Collider, handler: (other: Collider, force: number) => void): Unsubscribe;
  /** The lumps and bumps of the ground the vehicle is rolling on. The track sets it; wheels read it. */
  readonly relief: Relief;
}

/**
 * Small lumps on top of the solid ground. The solid track stays perfectly
 * smooth (lumpy colliders snag wheels and wrecks); instead the track
 * describes its lumps as a height, and each wheel's suspension rides over
 * them. Only wheels feel relief; a wreck sliding on its roof does not.
 */
export interface Relief {
  /** Height of the lumps above the solid surface at (x, z), in metres, never negative. 0 when there are none. */
  heightAt(x: number, z: number): number;
  /**
   * Set by whoever owns the ground (the track). Applies to bodies tagged `track`.
   * Returns a function that takes it away again (unless someone else has set theirs since).
   */
  set(source: (x: number, z: number) => number): () => void;
}

/** What modules may ask the game to do, and what they may read from it. */
export interface GameApi {
  readonly state: GameState;
  readonly settings: Readonly<Settings>;
  updateSettings(patch: Partial<Settings>): void;

  readonly build: BuildSession | null;
  readonly run: RunInfo | null;

  /** menu/results -> build: dumps fresh junk and starts the timer. */
  startBuild(): void;
  /**
   * Put a part from the dump into its slot. The first frame picked is
   * locked in: later frames are refused. A wheel goes onto the first bare corner; use `mountWheel` to choose one.
   * Each wheel, plank and piece of junk in the dump is used once: a second
   * copy only goes on if the dump holds a second copy.
   */
  pickPart(id: PartId): void;
  /**
   * Put one wheel from the dump on a bare corner. Corners may carry
   * different wheel types. A wheel stays on once it is on: a filled corner
   * refuses another wheel. Returns false if refused.
   */
  mountWheel(id: PartId, corner: WheelCorner): boolean;
  /** Take the wheel off one corner (the build screen's undo). Junk stays glued. */
  unmountWheel(corner: WheelCorner): void;
  /**
   * Add a wheel beyond the four corners: on one side of the frame (`side`
   * -1 for -X, +1 for +X), `z` metres along it in the frame's local space.
   * It gets its own stub and its own suspension. Needs a frame; the four
   * corners still decide `build.ready`. Returns
   * false if refused (wrong phase, not in the dump, or `MAX_EXTRA_WHEELS`).
   */
  mountExtraWheel(id: PartId, side: -1 | 1, z: number): boolean;
  /** Take off the extra wheel at `index` (omit for the most recent one). */
  removeExtraWheel(index?: number): void;
  /**
   * Fix a plank from `dump.wings` to one side of the frame, `z` metres
   * along it. Needs a frame. Returns false if refused (`MAX_WINGS`).
   */
  mountWing(id: PartId, side: -1 | 1, z: number): boolean;
  /** Take off the wing at `index` (omit for the most recent one). */
  removeWing(index?: number): void;
  /**
   * Glue a piece of junk from the dump onto the vehicle, at a pose in the
   * frame's local space. `on` is the index of an attachment it is stuck to
   * (stacking), omitted for the frame. Needs a frame and all four wheels
   * first. Returns false if refused (wrong phase, not in the dump, the
   * build is full, or `on` is not an attachment).
   */
  attachJunk(id: PartId, position: Vec3, rotation?: { x: number; y: number; z: number; w: number }, on?: number): boolean;
  /**
   * Call in another truckload: a smaller dump that joins the pile (allowed
   * once per build). Returns what it brought, or null if refused.
   */
  extraTruckload(): JunkDump | null;
  /** Unstick the attachment at `index` (omit for the most recent one), and everything glued onto it. */
  removeAttachment(index?: number): void;
  /** Lock the build in now and go to the start line. Needs `build.ready`. */
  finishBuild(): void;
  /** Skip the rest of the build timer: send it now, filling empty slots as when the timer runs out. */
  skipTimer(): void;
  /**
   * Go straight to the start line with a given build. This is how a
   * leaderboard vehicle is taken for a test run.
   */
  startRun(build: VehicleBuild, options?: { trackSeed?: number; testRun?: boolean }): void;
  /** Drop the gate. */
  launch(): void;
  /** Same build, same track, again. */
  retry(): void;
  toMenu(): void;

  // The other areas. Available from `System.start()` onwards, not inside
  // your own create function.
  readonly catalogue: PartCatalogue;
  readonly camera: CameraRig;
  readonly nudges: NudgeController;
  readonly leaderboard: LeaderboardService;
  readonly vehicles: VehicleModule;
}

/** Handed to every module's create function. */
export interface GameContext {
  readonly bus: EventBus;
  readonly game: GameApi;
  readonly physics: Physics;
  /** GLB models from public/models, and visuals that can swap between a model and generated geometry. */
  readonly assets: Assets;
  readonly scene: THREE.Scene;
  /** The one camera. Only src/camera moves it. */
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  /** Overlay for DOM UI. It ignores pointer events; set `pointer-events: auto` on your controls. */
  readonly uiRoot: HTMLElement;
}
