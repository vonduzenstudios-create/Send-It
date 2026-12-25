/**
 * The build yard: the 3D half of the build screen.
 *
 * A dump truck backs up to the pile bay and tips the round's parts out, one
 * kind at a time: first the frames, then (once a frame is chosen) the wheels,
 * then (once the four corners are on) the planks, then the junk. The heap is
 * real physics: things land on top of each other, so the player digs. Every item is one real thing: it is used once, and comes
 * back to the pile only when it is taken off the vehicle again. There are
 * often several of the same wheel in a pile, but the others have to be found.
 * Any item is picked up with a plain drag:
 *   - while it is held over the bay it is down in the heap, shoving the rest
 *     about (rummaging); let go and it stays there,
 *   - flick it and let go mid-swipe to fling it out of the bay for good,
 *   - a swipe on bare floor in the bay pushes stuff around too,
 *   - let go anywhere else and it falls where it is, to be picked up again,
 *   - a frame goes on the turntable, then wheels one at a time, bolted
 *     straight onto it (any mix of types; drop on a wheel to swap it),
 *   - once the four corners are on, more wheels can go anywhere along either
 *     side, plank wings stick out of the sides,
 *   - loose junk (sticks too: the rolling pin, the broom...) glues exactly
 *     where it touches the vehicle, including on top of other junk,
 *   - anything stuck on after the corners (junk, planks, extra wheels) comes
 *     off again by dragging it off the vehicle.
 * Dragging anywhere else turns the vehicle; pinch or the mouse wheel zooms.
 * The camera follows the work: both halves at first, the pile while digging,
 * leaning towards the vehicle while something is carried up to it.
 * Once per build the player can call in a second, smaller truckload.
 *
 * Core owns the build itself; this only shows it and calls GameApi. Nothing
 * here knows a part's stats: sizes are measured from the preview models.
 *
 * The yard also doubles as the backdrop of the main menu.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { disposeObject } from '../../core/assets';
import type { CameraShot, GameContext, PartId, PartKind, WheelCorner, WheelSet } from '../../core/contracts';
import { createRng, randomSeed } from '../../core/rng';
import type { Rng } from '../../core/rng';
import { fitOverview } from './framing';
import { addOutline } from './outline';
import type { Outline } from './outline';
import { createGround, createTurntable, TURNTABLE_HEIGHT, TURNTABLE_RADIUS } from './props';
import { createDumpTruck, TRUCK_BED_HEIGHT } from './truck';
import { Tweens, easeInQuad, easeOutBack, easeOutQuad, easeInOutQuad } from '../tween';

/** Where the yard sits in the world: far from any track, hidden in the fog. */
const ORIGIN = new THREE.Vector3(0, 400, -900);
/** The vehicle is shown larger than life on the turntable so small junk is easy to place. */
const DISPLAY = 1.45;
const STAND = new THREE.Vector3(0, 0, -3.3);
/** The pile bay, yard-local. Invisible walls keep the heap inside it, clear of the HUD. */
const BAY = { halfWidth: 2.45, back: -0.35, front: 4.7 };
/** Where the truck sits behind the menu. */
const TRUCK_PARKED = { x: 2.6, z: -6.4, yaw: -2.2 };
/** Longest side of an item as it lies in the pile, by kind (metres). Real sizes return on the vehicle. */
const PILE_SIZE: Record<string, number> = { frame: 1.6, wheel: 0.85, junk: 0.75, wing: 1.35 };
export const KIND_COLOR: Record<string, number> = { frame: 0x3fa7d6, wheel: 0xff7a1a, junk: 0x39d98a, wing: 0xffd23f };
const pileSize = (kind: string): number => PILE_SIZE[kind] ?? 0.75;
const kindColor = (kind: string): number => KIND_COLOR[kind] ?? 0x39d98a;
const CARRY_HEIGHT = 2.1;
/** How high a held item is dragged through the heap, and how hard it is pulled after the finger. */
const RUMMAGE = { height: 0.6, pull: 13, speed: 10 };
/** The invisible fingertip that pushes the pile on a swipe over bare floor. */
const SWEEP = { radius: 0.3, halfHeight: 0.45, pull: 18, speed: 14 };
/** A release this fast (screen pixels a second) flings the held item out of the bay. */
const FLING = { speed: 1100, window: 0.12, time: 0.55 };
/** The yard ground a dropped item may lie on; anything past it comes back on top of the pile. */
const GROUND = { halfWidth: 8, back: -9, front: BAY.front + 3 };
/** Seconds without a touch before the camera goes back to showing the vehicle and the pile equally. */
const SETTLE_AFTER = 2.2;
const STAGE_FOV = 50;
const WHEEL_COUNT = 4;

/** The dump show, in seconds from the start of the build. */
const SHOW = { arrive: 1.5, tip: 1.35, tipTime: 0.7, pour: 1.85, pourTime: 1.9, glide: 2.9 };
/** When the truck is out of sight again and the next dump may start. */
const SHOW_END = SHOW.pour + SHOW.pourTime + 1.95;
/** Later dumps play faster than the first, so the player is not kept waiting. */
const LATER_PACE = 1.5;
/**
 * The dumps of a build, in order. Each kind comes in its own truckload once
 * the one before is dealt with (the person's call: good wheels were too hard
 * to find in one big heap).
 */
const STAGES: readonly PartKind[] = ['frame', 'wheel', 'wing', 'junk'];
/** Seconds after the planks land before the junk comes anyway, if no plank went on. */
const JUNK_AFTER_WINGS = 4;

export type BuildStep = 'frame' | 'wheels' | 'wings' | 'junk';
export interface BuildProgress {
  step: BuildStep;
  /** Wheels on, the four corners and any extras together. */
  wheelsOn: number;
  /** Glued junk. */
  junkCount: number;
  /** Plank wings. */
  wingCount: number;
  /** Something placed can be taken back with `undo`. */
  canUndo: boolean;
}
export type HintTone = 'info' | 'warn' | 'good';

export interface YardCallbacks {
  progress(progress: BuildProgress): void;
  hint(text: string, tone: HintTone): void;
  /** The name tag of the item under the finger, or null to hide it. Client coordinates. */
  label(text: string | null, x: number, y: number, kind?: string): void;
  /** How many pixels of the view the build HUD covers at the top and at the bottom. */
  insets(): { top: number; bottom: number };
}

export interface Yard {
  setScene(scene: 'hidden' | 'menu' | 'build'): void;
  /** Outline the pile items of one kind with a glow (from the category chips), or none. */
  highlight(kind: PartKind | null): void;
  /** Take back the last thing put on the vehicle (never the frame: it is locked). */
  undo(): void;
  /** Fling every loose item of one kind out of the yard. */
  blast(kind: PartKind): void;
  /** The second truckload is on its way (after `GameApi.extraTruckload`). */
  readonly dumping: boolean;
  /** Which kinds the truck has brought (or is bringing) so far this build. */
  readonly dumped: readonly PartKind[];
  update(dt: number): void;
}

type Side = -1 | 1;
/** Something stuck onto the vehicle after the corners, by its index in the build. */
type Piece = { kind: 'junk' | 'wing' | 'wheel'; index: number; id: PartId };
/** One thing put on the vehicle, newest last, for the undo button. The frame is locked, so never here. */
type Placement = { kind: 'corner'; corner: WheelCorner } | { kind: 'extra' | 'wing' | 'junk' };
/** What the camera is looking at. */
type Focus = 'both' | 'pile' | 'vehicle';

interface Item {
  id: PartId;
  kind: PartKind;
  name: string;
  holder: THREE.Group;
  /** The glowing outline a category chip switches on; it shows through the heap. */
  outline: Outline;
  glow: number;
  pileScale: number;
  /** Real size in metres, measured from the preview. */
  size: THREE.Vector3;
  body: RAPIER.RigidBody | null;
  /**
   * truck: not poured yet. loose: lying in the pile under physics. held: in
   * the player's hand. flying: on its way back to the pile. stowed: on the vehicle.
   * tossed: flung out of the yard, out of play.
   */
  state: 'truck' | 'loose' | 'held' | 'flying' | 'stowed' | 'tossed';
  /** Where it was last picked up from (yard-local). */
  grab: THREE.Vector3;
}

interface Carry {
  item: Item;
  pointerId: number;
  scale: number;
  spin: number;
  over: boolean;
  /** Junk: the exact spot it would glue to. */
  /** Where it would glue, and the attachment it would be stuck to (none: the frame). */
  snap: { position: THREE.Vector3; rotation: THREE.Quaternion; on?: number } | null;
  /** Extra wheels and wings: which side of the frame, and how far along it. */
  side: { side: Side; z: number } | null;
  /** True while it is down in the heap as a solid thing, pushing the rest about. */
  rummage: boolean;
  /** Where the finger wants it (yard-local). */
  target: THREE.Vector3;
  /** The finger's recent positions (client px, seconds), to tell a fling from a drop. */
  trail: { x: number; y: number; t: number }[];
  /** Where the finger last was, so the hold can be re-aimed while the camera moves. */
  client: { x: number; y: number; touch: boolean };
  /** What is left of the jump between the heap and the carrying height, eased away. */
  lag: THREE.Vector3;
}

type Gesture =
  | { type: 'none' }
  | { type: 'press'; pointerId: number; item: Item; x: number; y: number; touch: boolean }
  /** On something stuck to the vehicle: a drag pulls it off. */
  | { type: 'pluck'; pointerId: number; piece: Piece; x: number; y: number; at: THREE.Vector3 }
  | { type: 'turn'; pointerId: number }
  | { type: 'sweep'; pointerId: number; target: THREE.Vector3 }
  | { type: 'pinch'; spread: number }
  | { type: 'carry'; carry: Carry };

export function createYard(ctx: GameContext, callbacks: YardCallbacks): Yard {
  const { game, bus, camera, canvas } = ctx;
  const { world } = ctx.physics;
  const tweens = new Tweens();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let scene: 'hidden' | 'menu' | 'build' = 'hidden';
  let clock = 0;
  let rng: Rng = createRng(1);
  const scatter = createRng(randomSeed());

  // ------------------------------------------------------------ scene graph
  const root = new THREE.Group();
  root.name = 'build-yard';
  root.position.copy(ORIGIN);
  root.visible = false;
  ctx.scene.add(root);
  root.add(createGround(ctx.assets, BAY));

  const truck = createDumpTruck(ctx.assets);
  root.add(truck.object);
  function parkTruck(): void {
    truck.object.visible = true;
    truck.object.position.set(TRUCK_PARKED.x, 0, TRUCK_PARKED.z);
    truck.object.rotation.y = TRUCK_PARKED.yaw;
    truck.setTip(0);
    truck.setLoad(1);
    truck.setBrake(0);
  }
  parkTruck();

  const turntable = createTurntable(ctx.assets);
  turntable.object.position.copy(STAND);
  root.add(turntable.object);
  const vehicleGroup = new THREE.Group();
  vehicleGroup.position.y = TURNTABLE_HEIGHT;
  vehicleGroup.scale.setScalar(DISPLAY);
  turntable.spin.add(vehicleGroup);
  /** Frame-local space: the frame's centre is the origin. Attachments are stored in this space. */
  const frameSpace = new THREE.Group();
  vehicleGroup.add(frameSpace);
  let preview: THREE.Object3D | null = null;
  const extras = new THREE.Group();
  frameSpace.add(extras);

  // "Put the frame here" marker.
  const dropMarker = new THREE.Mesh(
    new THREE.RingGeometry(1.35, 1.6, 24),
    new THREE.MeshBasicMaterial({ color: kindColor('frame'), transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
  );
  dropMarker.rotation.x = -Math.PI / 2;
  dropMarker.position.y = TURNTABLE_HEIGHT + 0.03;
  turntable.object.add(dropMarker);

  // Where the next wheels go: the four corners, plus one that follows an extra wheel or a wing.
  const mountMarkers: THREE.Mesh[] = [];
  const mountMaterial = new THREE.MeshBasicMaterial({ color: kindColor('wheel'), transparent: true, opacity: 0.85 });
  for (let i = 0; i < WHEEL_COUNT + 1; i++) {
    const marker = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 6, 14), mountMaterial);
    marker.rotation.y = Math.PI / 2;
    marker.visible = false;
    frameSpace.add(marker);
    mountMarkers.push(marker);
  }
  const sideMarker = mountMarkers.pop() as THREE.Mesh;

  const pileGroup = new THREE.Group();
  root.add(pileGroup);

  // ------------------------------------------------------------ physics: the bay
  // The pile lives in the shared world, far from any track. The yard floor, the
  // turntable (dropped things land on it) and four invisible walls round the
  // bay; nothing here ever meets a vehicle.
  /** The walls' footprints (yard-local x/z boxes), so nothing is ever let go on top of one. */
  const walls: { x0: number; x1: number; z0: number; z1: number }[] = [];
  {
    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(ORIGIN.x, ORIGIN.y, ORIGIN.z));
    const depth = BAY.front - BAY.back;
    const mid = (BAY.front + BAY.back) / 2;
    const add = (hx: number, hy: number, hz: number, x: number, y: number, z: number): void => {
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(1).setRestitution(0), fixed);
    };
    const wall = (hx: number, hz: number, x: number, z: number): void => {
      add(hx, 6, hz, x, 6, z);
      walls.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz });
    };
    add(GROUND.halfWidth, 0.5, (GROUND.front - GROUND.back) / 2, 0, -0.5, (GROUND.front + GROUND.back) / 2);
    for (const side of [-1, 1]) wall(0.5, depth / 2 + 1, side * (BAY.halfWidth + 0.5), mid);
    wall(BAY.halfWidth + 1, 0.5, 0, BAY.back - 0.5);
    wall(BAY.halfWidth + 1, 0.5, 0, BAY.front + 0.5);
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(TURNTABLE_HEIGHT / 2, TURNTABLE_RADIUS + 0.3)
        .setTranslation(STAND.x, TURNTABLE_HEIGHT / 2, STAND.z)
        .setFriction(1),
      fixed,
    );
  }

  // The fingertip for swiping at the pile: only there while a swipe is on.
  const finger = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicVelocityBased().setTranslation(ORIGIN.x, ORIGIN.y, ORIGIN.z));
  world.createCollider(RAPIER.ColliderDesc.capsule(SWEEP.halfHeight, SWEEP.radius).setFriction(0.4), finger);
  finger.setEnabled(false);
  const sweepMarker = new THREE.Mesh(
    new THREE.RingGeometry(SWEEP.radius * 0.75, SWEEP.radius * 1.05, 20),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
  );
  sweepMarker.rotation.x = -Math.PI / 2;
  sweepMarker.renderOrder = 9;
  sweepMarker.visible = false;
  root.add(sweepMarker);

  // ------------------------------------------------------------ build state
  let items: Item[] = [];
  let yaw = -0.55;
  let elevation = 0.62;
  let zoom = 0;
  let mounts: THREE.Vector3[] = [];
  let gesture: Gesture = { type: 'none' };
  const pointers = new Map<number, { x: number; y: number }>();
  /** The dump in progress: seconds since it began, and what is still in the truck. */
  let show: { time: number; queue: Item[]; poured: number; glided: boolean; braked: boolean; pace: number } | null = null;
  /** Loads waiting for the truck to come back. */
  let pending: Item[][] = [];
  /** How far through STAGES the dumps have got (index of the last kind called in). */
  let stage = 0;
  /** Counts down once the planks are in; the junk comes at zero. */
  let junkIn: number | null = null;
  let lastHint = '';
  /** What was put on, oldest first, for undo. */
  let placed: Placement[] = [];
  /** The kind the category chips have lit up, if any. */
  let highlighted: PartKind | null = null;
  let focus: Focus = 'both';
  /** Seconds since the last touch, to bring the camera back to the wide view. */
  let idle = 0;

  const selection = () => game.build?.selection ?? null;
  const cornersOn = (): number => selection()?.wheelSet.filter((id) => id !== null).length ?? 0;
  const extraWheelCount = (): number => selection()?.extraWheels.length ?? 0;
  const wingCount = (): number => selection()?.wings.length ?? 0;

  // ------------------------------------------------------------ helpers
  function makeVisual(id: PartId): { holder: THREE.Group; size: THREE.Vector3 } {
    const visual = game.vehicles.createPartPreview(id);
    const boxed = new THREE.Box3().setFromObject(visual);
    const size = boxed.getSize(new THREE.Vector3());
    if (boxed.isEmpty()) size.set(0.4, 0.4, 0.4);
    else visual.position.sub(boxed.getCenter(new THREE.Vector3()));
    const holder = new THREE.Group();
    holder.add(visual);
    return { holder, size };
  }

  const maxSide = (size: THREE.Vector3): number => Math.max(size.x, size.y, size.z, 0.05);

  function setRay(clientX: number, clientY: number): THREE.Ray {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray;
  }

  const projected = new THREE.Vector3();
  function toScreen(worldPoint: THREE.Vector3): { x: number; y: number; distance: number } {
    const rect = canvas.getBoundingClientRect();
    projected.copy(worldPoint).project(camera);
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - projected.y) / 2) * rect.height,
      distance: camera.position.distanceTo(worldPoint),
    };
  }

  const worldPos = new THREE.Vector3();
  /** The item under the finger: whatever is on top there, or failing that a thin thing lying close by. */
  function itemAt(clientX: number, clientY: number): Item | null {
    const loose = items.filter((item) => item.state === 'loose');
    setRay(clientX, clientY);
    root.updateWorldMatrix(true, true);
    const hit = raycaster.intersectObjects(loose.map((item) => item.holder), true)[0];
    if (hit) {
      for (let object: THREE.Object3D | null = hit.object; object; object = object.parent) {
        const found = loose.find((item) => item.holder === object);
        if (found) return found;
      }
    }
    // Brooms and pool noodles are hard to hit dead on: allow a near miss, nearest the camera first.
    let best: Item | null = null;
    let bestDistance = Infinity;
    for (const item of loose) {
      const screen = toScreen(item.holder.getWorldPosition(worldPos));
      if (Math.hypot(screen.x - clientX, screen.y - clientY) <= 26 && screen.distance < bestDistance) {
        best = item;
        bestDistance = screen.distance;
      }
    }
    return best;
  }

  const standCentre = new THREE.Vector3();
  const standSphere = new THREE.Sphere();
  function overStand(ray: THREE.Ray): boolean {
    standCentre.copy(STAND).add(ORIGIN);
    standCentre.y += 1.1;
    standSphere.set(standCentre, 2.7);
    return ray.intersectsSphere(standSphere);
  }

  function hint(text: string, tone: HintTone = 'info'): void {
    if (tone === 'info' && text === lastHint) return;
    if (tone === 'info') lastHint = text;
    callbacks.hint(text, tone);
  }

  function step(): BuildStep {
    const s = selection();
    if (!s?.frame) return 'frame';
    if (cornersOn() < WHEEL_COUNT) return 'wheels';
    return stage < STAGES.indexOf('junk') ? 'wings' : 'junk';
  }

  function announce(): void {
    const s = selection();
    if (!s) return;
    const now = step();
    const stuckOn = s.attachments.length + wingCount();
    // Pieces dragged off (or a stack that went with them) drop out of the undo list.
    const counts = { extra: extraWheelCount(), wing: wingCount(), junk: s.attachments.length };
    const seen = { extra: 0, wing: 0, junk: 0 };
    placed = placed.filter((entry) =>
      entry.kind === 'corner' ? s.wheelSet[entry.corner] !== null : ++seen[entry.kind] <= counts[entry.kind],
    );
    callbacks.progress({
      step: now,
      wheelsOn: cornersOn() + extraWheelCount(),
      junkCount: s.attachments.length,
      wingCount: wingCount(),
      canUndo: placed.length > 0,
    });
    const left = WHEEL_COUNT - cornersOn();
    hint(
      now === 'frame'
        ? 'Dig out a FRAME and drag it to the turntable'
        : now === 'wheels'
          ? left === WHEEL_COUNT
            ? 'Drag on WHEELS, one at a time'
            : `${left} more wheel${left === 1 ? '' : 's'} to go`
          : now === 'wings'
            ? 'Stick PLANKS on the sides for balance'
            : stuckOn + extraWheelCount()
              ? 'Keep going! It sends when the time runs out'
              : 'Glue on junk for weight, sticks, even more wheels',
    );
  }

  // ------------------------------------------------------------ camera
  /**
   * What each focus must keep in view. both: from the back of the turntable to
   * the front of the pile. pile: the whole bay, with the front of the turntable
   * at the top to drag things up to. vehicle: the turntable, with the top of the
   * pile still showing below it.
   */
  const FOCUS_SPAN: Record<Focus, { halfWidth: number; frontZ: number; backZ: number; backY: number; down: number }> = {
    both: { halfWidth: BAY.halfWidth + 0.45, frontZ: BAY.front + 0.35, backZ: STAND.z - 1.4, backY: 2.7, down: 1.05 },
    pile: { halfWidth: BAY.halfWidth + 0.3, frontZ: BAY.front + 0.3, backZ: STAND.z + 1.2, backY: 0.4, down: 1.12 },
    vehicle: { halfWidth: BAY.halfWidth, frontZ: BAY.back + 2.2, backZ: STAND.z - 1.6, backY: 2.9, down: 0.92 },
  };
  const framed = new Map<string, { position: THREE.Vector3; target: THREE.Vector3 }>();
  function overview(which: Focus = focus): { position: THREE.Vector3; target: THREE.Vector3 } {
    const rect = canvas.getBoundingClientRect();
    const insets = callbacks.insets();
    const key = `${which}:${Math.round(rect.width)}x${Math.round(rect.height)}:${Math.round(insets.top)}:${Math.round(insets.bottom)}`;
    let found = framed.get(key);
    if (!found) {
      const height = Math.max(rect.height, 1);
      found = fitOverview({ aspect: camera.aspect || 9 / 16, fov: STAGE_FOV, top: insets.top / height, bottom: insets.bottom / height, ...FOCUS_SPAN[which] });
      framed.set(key, found);
    }
    return found;
  }

  function setFocus(next: Focus): void {
    if (next === focus) return;
    focus = next;
    applyShot();
  }

  function shot(): CameraShot {
    const aspect = camera.aspect || 9 / 16;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(STAGE_FOV) / 2);
    const wide = overview();
    // Close-up: orbiting the turntable.
    const closeTarget = STAND.clone().setY(TURNTABLE_HEIGHT + 0.85);
    const closeDistance = Math.min(16, 2.6 / (tanHalf * aspect));
    const close = closeTarget.clone().add(new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation)).multiplyScalar(closeDistance));
    const k = easeInOutQuad(zoom);
    const position = wide.position.clone().lerp(close, k).add(ORIGIN);
    const target = wide.target.clone().lerp(closeTarget, k).add(ORIGIN);
    return { position, target, fov: STAGE_FOV };
  }

  /** Watching the truck back in, from beside the bay. */
  function dumpShot(): CameraShot {
    const aspect = camera.aspect || 9 / 16;
    const back = THREE.MathUtils.clamp(0.95 / aspect, 1, 2.4);
    const target = new THREE.Vector3(0, 1.2, BAY.front + 1.6);
    const position = target.clone().add(new THREE.Vector3(8.2, 6.6, 6.2).multiplyScalar(back));
    return { position: position.add(ORIGIN), target: target.add(ORIGIN), fov: STAGE_FOV };
  }

  function menuShot(): CameraShot {
    const target = new THREE.Vector3(0, 2.4, -5.6).add(ORIGIN);
    const position = target.clone().add(new THREE.Vector3(3.2, 0.6, 11.5));
    return { position, target, fov: 55, sway: 1.1 };
  }

  function applyShot(cut = false): void {
    if (scene === 'hidden') return;
    if (scene === 'menu') game.camera.setStage?.(menuShot(), cut);
    else game.camera.setStage?.(show && !show.glided ? dumpShot() : shot(), cut);
  }

  // ------------------------------------------------------------ the pile
  function clearPile(): void {
    for (const item of items) {
      pileGroup.remove(item.holder);
      item.outline.dispose();
      disposeObject(item.holder);
      if (item.body) world.removeRigidBody(item.body);
      item.body = null;
    }
    items = [];
    show = null;
    pending = [];
    stage = 0;
    junkIn = null;
  }

  function wakePile(): void {
    for (const item of items) if (item.state === 'loose') item.body?.wakeUp();
  }

  /** Give an item its body: a box the size it is drawn at, or a disc for a wheel. */
  function makeBody(item: Item, at: THREE.Vector3, rotation: THREE.Quaternion): RAPIER.RigidBody {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(at.x + ORIGIN.x, at.y + ORIGIN.y, at.z + ORIGIN.z)
        .setRotation(rotation)
        .setLinearDamping(0.25)
        .setAngularDamping(0.9),
    );
    const s = item.size.clone().multiplyScalar(item.pileScale / 2);
    let desc: RAPIER.ColliderDesc;
    if (item.kind === 'wheel') {
      const thin = Math.min(s.x, s.y, s.z);
      const radius = Math.max(s.x, s.y, s.z);
      desc = RAPIER.ColliderDesc.cylinder(Math.max(thin, 0.05), radius);
      // Rapier's cylinder stands along Y: lay it along the wheel's own axle.
      if (thin === s.x) desc.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
      else if (thin === s.z) desc.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    } else {
      desc = RAPIER.ColliderDesc.cuboid(Math.max(s.x, 0.06), Math.max(s.y, 0.06), Math.max(s.z, 0.06));
    }
    world.createCollider(desc.setFriction(0.85).setRestitution(0.05).setDensity(item.kind === 'frame' ? 0.5 : 1), body);
    return body;
  }

  /** Hand an item (back) to physics at a spot in the yard. */
  function setLoose(item: Item, at: THREE.Vector3, velocity?: THREE.Vector3, spin?: THREE.Vector3): void {
    if (!items.includes(item)) return;
    item.holder.visible = true;
    item.holder.position.copy(at);
    item.holder.scale.setScalar(item.pileScale);
    if (!item.body) item.body = makeBody(item, at, item.holder.quaternion);
    const { body } = item;
    body.setEnabled(true);
    body.setGravityScale(1, false);
    body.setTranslation({ x: at.x + ORIGIN.x, y: at.y + ORIGIN.y, z: at.z + ORIGIN.z }, true);
    body.setRotation(item.holder.quaternion, true);
    body.setLinvel(velocity ?? { x: 0, y: 0, z: 0 }, true);
    body.setAngvel(spin ?? { x: 0, y: 0, z: 0 }, true);
    item.state = 'loose';
  }

  /** Take an item out of the physics pile (in the hand, or on the vehicle). */
  function lift(item: Item, state: 'held' | 'flying' | 'stowed' | 'tossed'): void {
    item.body?.setEnabled(false);
    item.state = state;
    wakePile();
  }

  const intoBay = (at: THREE.Vector3, y = at.y): THREE.Vector3 =>
    new THREE.Vector3(
      THREE.MathUtils.clamp(at.x, -BAY.halfWidth + 0.7, BAY.halfWidth - 0.7),
      Math.max(y, 0.5),
      THREE.MathUtils.clamp(at.z, BAY.back + 0.7, BAY.front - 0.7),
    );

  /** Toss an item through the air to a spot in the bay, where it drops back into the pile. */
  function flyTo(item: Item, to: THREE.Vector3, from?: THREE.Vector3): void {
    lift(item, 'flying');
    item.holder.visible = true;
    const start = (from ?? item.holder.position).clone();
    const startScale = item.holder.scale.x;
    tweens.add(
      0.3,
      (k) => {
        if (item.state !== 'flying') return;
        item.holder.position.lerpVectors(start, to, k);
        item.holder.position.y += 1.1 * 4 * k * (1 - k);
        item.holder.scale.setScalar(THREE.MathUtils.lerp(startScale, item.pileScale, k));
      },
      { ease: easeOutQuad, done: () => item.state === 'flying' && setLoose(item, to) },
    );
  }

  /** Make pile items (still in the truck) for a load of parts. */
  function load(dump: { frames: readonly PartId[]; wheels: readonly PartId[]; wings: readonly PartId[]; junk: readonly PartId[] }): Item[] {
    const made: Item[] = [];
    const add = (kind: PartKind, ids: readonly PartId[]): void => {
      for (const id of ids) {
        const { holder, size } = makeVisual(id);
        const pileScale = pileSize(kind) / maxSide(size);
        holder.visible = false;
        holder.scale.setScalar(pileScale);
        pileGroup.add(holder);
        const outline = addOutline(holder, kindColor(kind));
        outline.setStrength(0);
        made.push({ id, kind, name: game.catalogue.get(id)?.name ?? id, holder, outline, glow: 0, pileScale, size, body: null, state: 'truck', grab: new THREE.Vector3() });
      }
    };
    add('frame', dump.frames);
    add('wheel', dump.wheels);
    add('wing', dump.wings);
    add('junk', dump.junk);
    items.push(...made);
    return made;
  }

  /** The truck backs up and tips `queue` out, first to last. `watch`: the camera films it from the side. */
  function startShow(queue: Item[], watch: boolean, pace = 1): void {
    show = { time: 0, queue, poured: 0, glided: !watch, braked: false, pace };
    truck.object.visible = true;
    truck.object.rotation.y = 0;
    truck.setTip(0);
    truck.setLoad(1);
    moveTruck(0);
    if (watch) applyShot(true);
  }

  function spill(): void {
    const build = game.build;
    if (!build) return;
    clearPile();
    rng = createRng(build.seed).fork('yard');
    // Everything is made now, but only the frames come out of the first truck;
    // the rest waits for its own dump (`callIn`).
    const made = load(build.dump);
    startShow(rng.shuffle(made.filter((item) => item.kind === 'frame')), true);
  }

  const waiting = (item: Item): boolean => item.state === 'truck' && !show?.queue.includes(item) && !pending.some((queue) => queue.includes(item));

  /** Send the truck in with whatever of these kinds is still waiting for it; after the one in progress, if any. */
  function sendTruck(kinds: readonly PartKind[]): boolean {
    const queue = rng.shuffle(items.filter((item) => kinds.includes(item.kind) && waiting(item)));
    if (!queue.length) return false;
    if (show) pending.push(queue);
    else startShow(queue, false, LATER_PACE);
    return true;
  }

  /** Call in the dumps up to stage `next` (the frames are the first truck, at the start). */
  function callIn(next: number): void {
    while (stage < Math.min(next, STAGES.length - 1)) {
      stage++;
      junkIn = null;
      const kind = STAGES[stage] as PartKind;
      if (sendTruck([kind])) bus.emit('ui:dump', { kind });
    }
  }

  /** Move the dumps along once the step before is done. */
  function advance(): void {
    if (!game.build) return;
    if (selection()?.frame) callIn(Math.max(stage, 1));
    if (cornersOn() >= WHEEL_COUNT) callIn(Math.max(stage, 2));
    // A plank on, or none left to put on: the junk comes now.
    if (stage === 2 && (wingCount() > 0 || !items.some((item) => item.kind === 'wing' && item.state !== 'tossed'))) callIn(3);
  }

  /** The frame is chosen and locked: every other frame is flung out, and any still in the truck never comes out. */
  function lockFrame(): void {
    const chosen = selection()?.frame;
    let n = 0;
    for (const item of items) {
      if (item.kind !== 'frame' || item.id === chosen) continue;
      if (item.state === 'truck') {
        if (show) show.queue = show.queue.filter((queued) => queued !== item);
        item.state = 'tossed';
        continue;
      }
      if (item.state !== 'loose' && item.state !== 'flying') continue;
      const side = Math.sign(item.holder.position.x) || (n % 2 ? 1 : -1);
      window.setTimeout(() => {
        if (!items.includes(item) || (item.state !== 'loose' && item.state !== 'flying')) return;
        tossAway(item, new THREE.Vector3(side, 0, scatter.range(-0.2, 0.6)));
      }, 250 + n++ * 70);
    }
  }

  /** The second truckload: it tips onto the pile as it is, the camera stays put. */
  function refill(added: { frames: readonly PartId[]; wheels: readonly PartId[]; wings: readonly PartId[]; junk: readonly PartId[] }): void {
    load(added);
    // Only the kinds already dumped come now; the rest ride along with their own dump later.
    sendTruck(STAGES.slice(0, stage + 1));
  }

  /** Where the truck's tail is at a moment of the show, and how its bed stands. */
  function moveTruck(time: number): void {
    const stop = BAY.front - 0.1;
    const pourEnd = SHOW.pour + SHOW.pourTime;
    const before = truck.object.position.z;
    let z = stop + 13 * (1 - easeOutQuad(Math.min(1, time / SHOW.arrive)));
    if (time > pourEnd + 0.45) z = stop + 22 * easeInQuad(Math.min(1, (time - pourEnd - 0.45) / 1.5));
    truck.object.position.set(0, 0, z);
    if (time > 0) truck.roll(z - before);
    const up = easeInOutQuad(THREE.MathUtils.clamp((time - SHOW.tip) / SHOW.tipTime, 0, 1));
    const down = easeInOutQuad(THREE.MathUtils.clamp((time - pourEnd - 0.15) / 0.6, 0, 1));
    // The bed judders while the load slides out.
    const judder = time > SHOW.pour && time < pourEnd ? Math.sin(time * 46) * 0.012 : 0;
    truck.setTip(up - down + judder);
    truck.setLoad(1 - THREE.MathUtils.clamp((time - SHOW.pour) / SHOW.pourTime, 0, 1));
    const sinceStop = time - SHOW.arrive;
    truck.setBrake(sinceStop > 0 && sinceStop < 0.5 ? -Math.sin((sinceStop / 0.5) * Math.PI) * (1 - sinceStop / 0.5) * 2 : 0);
  }

  function pour(item: Item): void {
    const at = new THREE.Vector3(rng.range(-0.8, 0.8), TRUCK_BED_HEIGHT + rng.range(0.25, 0.9), BAY.front - rng.range(0.75, 1.15));
    item.holder.quaternion.setFromEuler(new THREE.Euler(rng.range(-3, 3), rng.range(-3, 3), rng.range(-3, 3)));
    setLoose(
      item,
      at,
      new THREE.Vector3(rng.range(-1.1, 1.1), rng.range(-0.5, 0.6), -rng.range(1.4, 4.4)),
      new THREE.Vector3(rng.range(-4, 4), rng.range(-2, 2), rng.range(-4, 4)),
    );
  }

  function runShow(dt: number): void {
    if (junkIn !== null && !show && !pending.length) {
      junkIn -= dt;
      if (junkIn <= 0) callIn(3);
    }
    if (!show) return;
    show.time += dt * show.pace;
    moveTruck(show.time);
    if (!show.braked && show.time >= SHOW.arrive) {
      show.braked = true;
      game.camera.shake?.(0.35);
    }
    const total = show.queue.length + show.poured;
    const due = Math.min(total, Math.ceil(((show.time - SHOW.pour) / SHOW.pourTime) * total));
    while (show.poured < due) {
      const item = show.queue.shift();
      if (!item) break;
      pour(item);
      show.poured++;
      if (show.poured % 6 === 1) game.camera.shake?.(0.22);
    }
    if (!show.glided && show.time >= SHOW.glide) {
      show.glided = true;
      applyShot();
    }
    if (show.time > SHOW_END && !show.queue.length) {
      show = null;
      truck.object.visible = false;
      const next = pending.shift();
      if (next) startShow(next, false, LATER_PACE);
      // The planks are in: the junk follows shortly, plank or no plank.
      else if (stage === 2 && junkIn === null) junkIn = JUNK_AFTER_WINGS;
    }
  }

  // ------------------------------------------------------------ the vehicle on the turntable
  function frameSize(): THREE.Vector3 | null {
    const s = selection();
    return items.find((i) => i.id === s?.frame)?.size ?? null;
  }

  function estimateMounts(): void {
    const s = selection();
    mounts = [];
    const f = frameSize();
    if (!s?.frame || !f) return;
    // WheelSet order: front -X, front +X, rear -X, rear +X.
    for (const sz of [1, -1]) {
      for (const sx of [-1, 1]) {
        const wheel = items.find((i) => i.id === s.wheelSet[mounts.length]);
        const width = wheel ? Math.min(wheel.size.x, wheel.size.y, wheel.size.z) : 0.1;
        mounts.push(new THREE.Vector3(sx * (f.x / 2 + width / 2 + 0.1), -f.y / 2, sz * f.z * 0.375));
      }
    }
  }

  function refreshPreview(pop = false): void {
    const s = selection();
    if (preview) {
      frameSpace.remove(preview);
      disposeObject(preview);
      preview = null;
    }
    for (const child of [...extras.children]) {
      extras.remove(child);
      disposeObject(child);
    }
    dropMarker.visible = !s?.frame;
    if (!s?.frame) {
      for (const marker of mountMarkers) marker.visible = false;
      return;
    }
    estimateMounts();
    const frame = items.find((i) => i.id === s.frame);
    const complete = cornersOn() >= WHEEL_COUNT;
    // Until all four corners are on, the running gear is shown piece by piece
    // from the loose part models; after that the vehicle area draws the real thing.
    const parts = {
      frame: s.frame,
      wheels: complete ? s.wheels : null,
      ...(complete ? { wheelSet: [...s.wheelSet] as WheelSet } : {}),
      attachments: s.attachments,
      ...(complete ? { extraWheels: s.extraWheels } : {}),
      wings: s.wings,
    };
    preview = game.vehicles.createBuildPreview(parts);
    frameSpace.add(preview);
    const frameHeight = frame?.size.y ?? 0.5;
    const wheelRadius = Math.max(0.3, ...s.wheelSet.map((id) => {
      const wheel = items.find((i) => i.id === id);
      return wheel ? Math.max(wheel.size.y, wheel.size.z) / 2 : 0;
    }));
    frameSpace.position.y = frameHeight / 2 + wheelRadius + 0.02;

    if (!complete) {
      mounts.forEach((mount, index) => {
        const id = s.wheelSet[index];
        if (!id) return;
        const { holder } = makeVisual(id);
        holder.position.copy(mount);
        extras.add(holder);
      });
    }
    if (pop) tweens.add(0.3, (k) => vehicleGroup.scale.setScalar(DISPLAY * (0.86 + 0.14 * easeOutBack(k))));
  }

  function showMountMarkers(showThem: boolean): void {
    mountMarkers.forEach((marker, index) => {
      const mount = mounts[index];
      marker.visible = showThem && !!mount;
      marker.scale.setScalar(selection()?.wheelSet[index] ? 0.6 : 1);
      if (mount) marker.position.copy(mount);
    });
    if (!showThem) sideMarker.visible = false;
  }

  function stow(item: Item): void {
    lift(item, 'stowed');
    item.holder.visible = false;
  }

  /** A fresh spot on top of the heap. */
  const onTop = (): THREE.Vector3 => new THREE.Vector3(scatter.range(-1.2, 1.2), 2.6, (BAY.front + BAY.back) / 2 + scatter.range(-1.2, 1.2));

  /** Bring the pile in line with what core says is on the vehicle. */
  function syncPile(): void {
    const s = selection();
    if (!s) return;
    const standLocal = STAND.clone().setY(1.4);
    for (const item of items) {
      if (item.kind !== 'frame') continue;
      const chosen = item.id === s.frame;
      if (chosen && item.state !== 'stowed' && item.state !== 'held') stow(item);
      else if (!chosen && item.state === 'stowed') flyTo(item, onTop(), standLocal);
    }
    // Wheels, planks and junk: as many of each are off the pile as are on the
    // vehicle. Anything taken off (unstuck, swapped out) is thrown back on top.
    const used = new Map<PartId, number>();
    for (const id of [...s.wheelSet, ...s.extraWheels.map((w) => w.part), ...s.wings.map((w) => w.part), ...s.attachments.map((a) => a.part)]) {
      if (id) used.set(id, (used.get(id) ?? 0) + 1);
    }
    const held = gesture.type === 'carry' ? gesture.carry.item : null;
    for (const id of new Set(items.filter((item) => item.kind !== 'frame').map((item) => item.id))) {
      const copies = items.filter((item) => item.id === id);
      const on = copies.filter((item) => item.state === 'stowed');
      const need = used.get(id) ?? 0;
      while (on.length > need) flyTo(on.pop() as Item, onTop(), standLocal);
      for (let missing = need - on.length; missing > 0; missing--) {
        // The one in the hand is the one that just went on.
        const next = copies.find((item) => item === held && item.state === 'held') ?? copies.find((item) => item.state !== 'stowed' && item.state !== 'held');
        if (!next) break;
        stow(next);
        on.push(next);
      }
    }
  }

  // ------------------------------------------------------------ carrying
  /** Pick an item up. `fromVehicle`: it was just pulled off the vehicle, so it starts in the hand, not in the heap. */
  function startCarry(item: Item, pointerId: number, clientX: number, clientY: number, touch: boolean, fromVehicle = false): void {
    item.grab.copy(item.holder.position);
    // From the pile it stays a solid thing in the heap, weightless and pulled along by the finger.
    item.state = 'held';
    const inHeap = !fromVehicle && !!item.body?.isEnabled();
    if (inHeap) item.body?.setGravityScale(0, true);
    wakePile();
    const carry: Carry = {
      item,
      pointerId,
      scale: item.pileScale,
      spin: scatter.range(0, Math.PI * 2),
      over: false,
      snap: null,
      side: null,
      rummage: inHeap,
      target: item.holder.position.clone(),
      lag: new THREE.Vector3(),
      trail: [{ x: clientX, y: clientY, t: performance.now() / 1000 }],
      client: { x: clientX, y: clientY, touch },
    };
    gesture = { type: 'carry', carry };
    if (item.kind === 'wheel') {
      estimateMounts();
      showMountMarkers(true);
    }
    if (touch) navigator.vibrate?.(12);
    moveCarry(carry, clientX, clientY, touch);
  }

  const plane = new THREE.Plane();
  const planePoint = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const localRay = new THREE.Ray();
  const UP = new THREE.Vector3(0, 1, 0);

  /** Which side of the frame the finger points at, and how far along it. Null when it is nowhere near. */
  function sideSpot(ray: THREE.Ray, height: number): { side: Side; z: number } | null {
    const f = frameSize();
    if (!f) return null;
    frameSpace.updateWorldMatrix(true, false);
    localRay.copy(ray).applyMatrix4(inverse.copy(frameSpace.matrixWorld).invert());
    if (Math.abs(localRay.direction.y) < 1e-4) return null;
    const t = (height - localRay.origin.y) / localRay.direction.y;
    if (t <= 0) return null;
    const x = localRay.origin.x + localRay.direction.x * t;
    const z = localRay.origin.z + localRay.direction.z * t;
    if (Math.abs(x) > f.x / 2 + 1.3 || Math.abs(z) > f.z / 2 + 0.7) return null;
    return { side: x < 0 ? -1 : 1, z: Math.round(THREE.MathUtils.clamp(z, -f.z / 2, f.z / 2) * 1000) / 1000 };
  }

  /** Which glued-on piece a raycast hit belongs to, by its index in the build's attachments; undefined for anything else. */
  function attachmentHit(object: THREE.Object3D): number | undefined {
    if (!preview) return undefined;
    let node: THREE.Object3D | null = object;
    while (node && node.parent !== preview) node = node.parent;
    if (!node || node.name !== 'junk') return undefined;
    // The preview holds one 'junk' child per attachment, in build order.
    const index = preview.children.filter((child) => child.name === 'junk').indexOf(node);
    return index >= 0 ? index : undefined;
  }

  /** What is stuck on the vehicle under the finger (junk, a plank, an extra wheel), and where it was touched. */
  function pieceAt(clientX: number, clientY: number): { piece: Piece; at: THREE.Vector3 } | null {
    const s = selection();
    if (!preview || !s) return null;
    setRay(clientX, clientY);
    frameSpace.updateWorldMatrix(true, true);
    for (const hit of raycaster.intersectObject(preview, true)) {
      let node: THREE.Object3D | null = hit.object;
      while (node && node.parent !== preview) node = node.parent;
      if (!node) continue;
      // Wheels stay on once they are on; only junk and planks come off.
      if (node.name !== 'junk' && node.name !== 'wing') return null;
      // The preview holds one child per piece, in build order; corner wheels come before the extras.
      const index = preview.children.filter((child) => child.name === node.name).indexOf(node);
      const id = node.name === 'junk' ? s.attachments[index]?.part : s.wings[index]?.part;
      if (index < 0 || !id) return null;
      return { piece: { kind: node.name, index, id }, at: hit.point.clone() };
    }
    return null;
  }

  /** Pull a piece off the vehicle into the hand. Whatever was glued on top of it goes back on the pile. */
  function pluck(piece: Piece, at: THREE.Vector3, pointerId: number, clientX: number, clientY: number, touch: boolean): void {
    const item = items.find((candidate) => candidate.id === piece.id && candidate.state === 'stowed');
    if (!item) return;
    item.holder.visible = true;
    item.holder.position.copy(pileGroup.worldToLocal(at.clone()));
    item.holder.scale.setScalar(DISPLAY);
    // In the hand before core hears of it, so the pile sync leaves this one alone.
    item.state = 'held';
    startCarry(item, pointerId, clientX, clientY, touch, true);
    if (piece.kind === 'junk') game.removeAttachment(piece.index);
    else if (piece.kind === 'wing') game.removeWing(piece.index);
    else game.removeExtraWheel(piece.index);
    hint(`Pulled off: ${item.name}`, 'good');
    if (gesture.type === 'carry') moveCarry(gesture.carry, clientX, clientY, touch);
  }

  function moveCarry(carry: Carry, clientX: number, clientY: number, touch: boolean): void {
    carry.client.x = clientX;
    carry.client.y = clientY;
    carry.client.touch = touch;
    // Hold the piece a little above a fingertip so the finger does not hide it.
    const y = clientY - (touch ? 46 : 0);
    const ray = setRay(clientX, y);
    carry.over = overStand(ray);
    carry.snap = null;
    carry.side = null;
    const { item } = carry;
    const object = item.holder;
    const f = frameSize();

    if (item.kind === 'junk' && step() === 'junk') {
      frameSpace.updateWorldMatrix(true, true);
      const hit = raycaster.intersectObjects([...(preview ? [preview] : []), extras], true)[0];
      if (hit?.face) {
        inverse.copy(frameSpace.matrixWorld).invert();
        const normal = hit.face.normal.clone().applyMatrix3(normalMatrix.getNormalMatrix(hit.object.matrixWorld)).normalize();
        normal.transformDirection(inverse);
        const point = hit.point.clone().applyMatrix4(inverse);
        // Sit on the surface, sunk slightly into the glue.
        const rotation = new THREE.Quaternion().setFromUnitVectors(UP, normal).multiply(new THREE.Quaternion().setFromAxisAngle(UP, carry.spin));
        const position = point.addScaledVector(normal, (item.size.y / 2) * 0.9);
        carry.snap = { position, rotation, on: attachmentHit(hit.object) };
        carry.over = true;
      }
    } else if (f && item.kind === 'wing') {
      carry.side = sideSpot(ray, f.y / 2);
    } else if (f && item.kind === 'wheel' && step() === 'junk') {
      carry.side = sideSpot(ray, -f.y / 2);
    }
    if (carry.side) carry.over = true;
    const swapping = item.kind === 'wheel' && !!carry.side && !!f && Math.abs(Math.abs(carry.side.z) - f.z * 0.375) <= f.z * 0.12;
    sideMarker.visible = !!carry.side && !!f && !swapping;
    if (carry.side && f) {
      const wing = item.kind === 'wing';
      sideMarker.position.set(carry.side.side * (f.x / 2 + (wing ? 0.35 : 0.2)), wing ? f.y / 2 : -f.y / 2, carry.side.z);
      sideMarker.rotation.set(wing ? Math.PI / 2 : 0, wing ? 0 : Math.PI / 2, 0);
    }

    // Over the bay it is down in the heap, bumping through everything else.
    const floor = carry.over || carry.snap ? null : bayPoint(ray, RUMMAGE.height);
    const { body } = item;
    if (floor && body) {
      if (!carry.rummage) {
        carry.rummage = true;
        const from = intoBay(object.position, object.position.y);
        body.setEnabled(true);
        body.setGravityScale(0, false);
        body.setTranslation({ x: from.x + ORIGIN.x, y: from.y + ORIGIN.y, z: from.z + ORIGIN.z }, true);
        body.setRotation(object.quaternion, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      carry.target.copy(intoBay(floor, RUMMAGE.height));
      carry.scale = item.pileScale;
      setFocus('pile');
    } else {
      // Carried up past the back of the bay, towards the vehicle: the camera leans that way.
      plane.set(UP, -ORIGIN.y);
      if (carry.over || (ray.intersectPlane(plane, planePoint) && planePoint.z - ORIGIN.z < BAY.back)) setFocus('vehicle');
      if (carry.rummage) {
        carry.rummage = false;
        body?.setEnabled(false);
        wakePile();
      }
      // It eases over to the finger rather than jumping (out of the heap, up to the carrying height).
      carry.lag.copy(object.position);
      moveInHand(carry, ray);
      carry.lag.sub(carry.target);
      if (carry.snap) carry.lag.set(0, 0, 0);
      else object.position.copy(carry.target).add(carry.lag);
    }
    const screen = toScreen(object.getWorldPosition(worldPos));
    callbacks.label(item.name, screen.x, screen.y - 34, item.kind);
  }

  /** Where a ray from the finger meets the bay at a height, or null if that is outside the bay. */
  function bayPoint(ray: THREE.Ray, height: number): THREE.Vector3 | null {
    plane.set(UP, -(ORIGIN.y + height));
    if (!ray.intersectPlane(plane, planePoint)) return null;
    const at = planePoint.clone().sub(ORIGIN);
    return Math.abs(at.x) <= BAY.halfWidth + 0.3 && at.z >= BAY.back && at.z <= BAY.front + 0.3 ? at : null;
  }

  /** A held item clear of the heap: floating under the finger, or shown where it would glue. */
  function moveInHand(carry: Carry, ray: THREE.Ray): void {
    const { item } = carry;
    const object = item.holder;
    if (carry.snap) {
      // Show it exactly where it will stick.
      const worldPoint = carry.snap.position.clone().applyMatrix4(frameSpace.matrixWorld);
      object.position.copy(pileGroup.worldToLocal(worldPoint));
      const frameQuat = frameSpace.getWorldQuaternion(new THREE.Quaternion());
      object.quaternion.copy(frameQuat.multiply(carry.snap.rotation));
      carry.scale = DISPLAY;
      object.scale.setScalar(DISPLAY);
    } else {
      plane.set(UP, -(ORIGIN.y + CARRY_HEIGHT));
      if (ray.intersectPlane(plane, planePoint)) carry.target.copy(pileGroup.worldToLocal(planePoint));
      carry.scale = carry.over && item.kind !== 'junk' ? Math.min(DISPLAY, item.pileScale * 1.5) : item.pileScale * 1.15;
    }
  }

  /** A spot on the yard ground, moved off any of the bay's invisible walls. */
  function clearOfWalls(at: THREE.Vector3, radius: number): THREE.Vector3 {
    const out = at.clone();
    out.x = THREE.MathUtils.clamp(out.x, -GROUND.halfWidth + 0.5, GROUND.halfWidth - 0.5);
    out.z = THREE.MathUtils.clamp(out.z, GROUND.back + 0.5, GROUND.front - 0.5);
    out.y = Math.max(out.y, 0.3);
    for (const wall of walls) {
      const x0 = wall.x0 - radius;
      const x1 = wall.x1 + radius;
      const z0 = wall.z0 - radius;
      const z1 = wall.z1 + radius;
      if (out.x <= x0 || out.x >= x1 || out.z <= z0 || out.z >= z1) continue;
      // Out by the shortest way.
      const moves = [x0 - out.x, x1 - out.x, z0 - out.z, z1 - out.z];
      const best = moves.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
      if (best === moves[0] || best === moves[1]) out.x += best;
      else out.z += best;
    }
    return out;
  }

  /** The finger's speed over the last moments, in screen pixels a second. */
  function flingVelocity(carry: Carry): { x: number; y: number } | null {
    const now = performance.now() / 1000;
    const last = carry.trail[carry.trail.length - 1];
    // Still moving as it was let go...
    if (!last || now - last.t > FLING.window) return null;
    // ...measured over the last few hundredths of a second of the swipe.
    const first = [...carry.trail].reverse().find((point) => last.t - point.t >= 0.03 && last.t - point.t <= 0.25) ?? carry.trail[0];
    if (!first || last.t - first.t < 1 / 120 || last.t - first.t > 0.25) return null;
    const v = { x: (last.x - first.x) / (last.t - first.t), y: (last.y - first.y) / (last.t - first.t) };
    return Math.hypot(v.x, v.y) >= FLING.speed ? v : null;
  }

  /** Throw an item right out of the yard: it is out of play for this build. */
  function toss(item: Item, carry: Carry, velocity: { x: number; y: number }): void {
    // Which way that is on the ground: where the finger was heading, a tenth of a second on.
    const from = item.holder.position.clone();
    plane.set(UP, -(ORIGIN.y + from.y));
    const here = setRay(carry.client.x, carry.client.y).intersectPlane(plane, new THREE.Vector3());
    const there = setRay(carry.client.x + velocity.x * 0.1, carry.client.y + velocity.y * 0.1).intersectPlane(plane, new THREE.Vector3());
    const way = here && there ? there.sub(here).setY(0) : new THREE.Vector3(Math.sign(from.x) || 1, 0, 0);
    // Never up onto the vehicle: a throw that way goes out over the nearer side instead.
    if (way.lengthSq() < 1e-6 || way.z < 0) way.set(Math.sign(way.x || from.x) || 1, 0, Math.max(0, way.z));
    tossAway(item, way);
    navigator.vibrate?.(10);
    hint(`Chucked the ${item.name}!`, 'good');
  }

  /** Send an item flying out of the yard along `way` (on the ground); it is out of play. */
  function tossAway(item: Item, way: THREE.Vector3): void {
    const from = item.holder.position.clone();
    way.setY(0).normalize();
    const to = from.clone().addScaledVector(way, 9 + scatter.range(0, 2)).setY(-0.5);
    lift(item, 'tossed');
    item.holder.visible = true;
    const startScale = item.holder.scale.x;
    const spin = new THREE.Vector3(scatter.range(-14, 14), scatter.range(-6, 6), scatter.range(-14, 14));
    const turn = new THREE.Euler();
    tweens.add(
      FLING.time,
      (k) => {
        if (item.state !== 'tossed') return;
        item.holder.position.lerpVectors(from, to, k);
        item.holder.position.y += 3.2 * 4 * k * (1 - k);
        turn.set(spin.x * k, spin.y * k, spin.z * k);
        item.holder.rotation.copy(turn);
        item.holder.scale.setScalar(THREE.MathUtils.lerp(startScale, item.pileScale, Math.min(1, k * 3)) * (1 - 0.6 * k * k));
      },
      { done: () => item.state === 'tossed' && (item.holder.visible = false) },
    );
  }

  /**
   * Finish a carry. `stow`: the item is now on the vehicle. `back`: the drop
   * was refused and it goes back where it was picked up. `drop`: it falls
   * where it was let go (into the heap, onto the yard, the turntable).
   */
  function endCarry(carry: Carry, outcome: 'stow' | 'back' | 'drop'): void {
    const { item } = carry;
    showMountMarkers(false);
    callbacks.label(null, 0, 0);
    gesture = { type: 'none' };
    if (outcome === 'stow') {
      // Placed: back down to the pile for the next thing.
      idle = 0;
      setFocus('pile');
    }
    if (item.state !== 'held') return;
    if (outcome === 'stow') stow(item);
    else if (outcome === 'back') flyTo(item, intoBay(item.grab, item.grab.y + 0.35));
    else if (carry.rummage && item.body) {
      item.body.setGravityScale(1, true);
      item.state = 'loose';
    } else {
      // It falls from where it was let go, so it can be picked up again after turning the vehicle.
      item.holder.rotation.set(0, item.holder.rotation.y, 0);
      setLoose(item, clearOfWalls(item.holder.position, pileSize(item.kind) * 0.35));
    }
  }

  function refuse(carry: Carry, message: string): void {
    hint(message, 'warn');
    navigator.vibrate?.([20, 40, 20]);
    endCarry(carry, 'back');
  }

  /** The corner a carried wheel would go on: the nearest one, with empty corners winning near-ties. */
  function nearestMount(carry: Carry): number {
    // Judged on screen, because that is where the player sees the rings.
    const held = toScreen(carry.item.holder.getWorldPosition(new THREE.Vector3()));
    const at = { x: held.x, y: held.y };
    frameSpace.updateWorldMatrix(true, false);
    let best = -1;
    let bestDistance = Infinity;
    mounts.forEach((mount, index) => {
      const screen = toScreen(mount.clone().applyMatrix4(frameSpace.matrixWorld));
      const filled = !!selection()?.wheelSet[index];
      const distance = Math.hypot(screen.x - at.x, screen.y - at.y) + (filled ? 48 : 0);
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    });
    return best;
  }

  function drop(carry: Carry): void {
    const { item } = carry;
    const s = selection();
    if (!carry.rummage && !carry.snap) item.holder.position.copy(carry.target);
    if (!carry.over) {
      // A flick as it is let go throws it out of the yard altogether.
      const fling = flingVelocity(carry);
      if (fling) {
        showMountMarkers(false);
        callbacks.label(null, 0, 0);
        gesture = { type: 'none' };
        return toss(item, carry, fling);
      }
    }
    if (!s || !carry.over) return endCarry(carry, 'drop');

    switch (item.kind) {
      case 'frame':
        // The first frame is locked in (the others have been flung out by then).
        if (s.frame && s.frame !== item.id) {
          hint('Your frame is locked in', 'warn');
          return endCarry(carry, 'drop');
        }
        if (!s.frame) game.pickPart(item.id);
        endCarry(carry, 'stow');
        break;
      case 'wheel': {
        if (!s.frame) return refuse(carry, 'Frame first!');
        estimateMounts();
        const corner = nearestMount(carry);
        // With the corners full, a wheel dropped along a side, clear of the corner wheels, goes on as an extra.
        const f = frameSize();
        if (carry.side && f && Math.abs(Math.abs(carry.side.z) - f.z * 0.375) > f.z * 0.12) {
          const ok = game.mountExtraWheel(item.id, carry.side.side, carry.side.z);
          if (!ok) return refuse(carry, 'No room for another wheel!');
          placed.push({ kind: 'extra' });
          endCarry(carry, 'stow');
          announce();
          break;
        }
        if (corner < 0) return endCarry(carry, 'drop');
        // Wheels stay on once they are on: no swapping.
        if (s.wheelSet[corner]) {
          hint('That wheel is on for good', 'warn');
          return endCarry(carry, 'drop');
        }
        if (!game.mountWheel(item.id, corner as WheelCorner)) return endCarry(carry, 'drop');
        placed.push({ kind: 'corner', corner: corner as WheelCorner });
        // syncPile has already stowed the one in the hand.
        endCarry(carry, 'stow');
        break;
      }
      case 'wing': {
        if (!s.frame) return refuse(carry, 'Frame first!');
        if (!carry.side) {
          hint('Drop the plank on a side of the frame', 'warn');
          return endCarry(carry, 'drop');
        }
        const ok = game.mountWing(item.id, carry.side.side, carry.side.z);
        if (!ok) return refuse(carry, 'No room for another plank!');
        placed.push({ kind: 'wing' });
        endCarry(carry, 'stow');
        announce();
        break;
      }
      default: {
        if (step() !== 'junk') return refuse(carry, step() === 'wheels' ? 'Put all four wheels on first!' : 'Build the car first!');
        if (!carry.snap) {
          hint('Drop it right on the vehicle to glue it', 'warn');
          return endCarry(carry, 'drop');
        }
        const { position, rotation, on } = carry.snap;
        const ok = game.attachJunk(item.id, position, rotation, on);
        if (!ok) return refuse(carry, 'Out of glue! That is the limit.');
        placed.push({ kind: 'junk' });
        endCarry(carry, 'stow');
        announce();
        navigator.vibrate?.(18);
        break;
      }
    }
  }

  function afterChange(pop: boolean): void {
    syncPile();
    refreshPreview(pop);
    advance();
    announce();
  }

  // ------------------------------------------------------------ input
  const active = (): boolean => scene === 'build' && game.state === 'build' && !!game.build;

  function pinchSpread(): number {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  function setZoom(next: number): void {
    zoom = THREE.MathUtils.clamp(next, 0, 1);
    applyShot();
  }

  function stopSweep(): void {
    finger.setEnabled(false);
    sweepMarker.visible = false;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!active()) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      canvas.setPointerCapture?.(event.pointerId);
    } catch {
      // A pointer the browser no longer tracks: nothing to capture.
    }
    if (pointers.size === 2) {
      // Second finger: whatever was going on becomes a pinch.
      if (gesture.type === 'carry') endCarry(gesture.carry, 'drop');
      stopSweep();
      callbacks.label(null, 0, 0);
      gesture = { type: 'pinch', spread: pinchSpread() };
      return;
    }
    if (pointers.size > 2) return;
    idle = 0;
    const touch = event.pointerType !== 'mouse';
    const item = itemAt(event.clientX, event.clientY);
    const piece = item ? null : pieceAt(event.clientX, event.clientY);
    if (item) {
      gesture = { type: 'press', pointerId: event.pointerId, item, x: event.clientX, y: event.clientY, touch };
      const screen = toScreen(item.holder.getWorldPosition(worldPos));
      callbacks.label(item.name, screen.x, screen.y - 30, item.kind);
      // Digging in the heap: the camera turns to the pile.
      if (item.holder.position.z > BAY.back) setFocus('pile');
    } else if (piece) {
      gesture = { type: 'pluck', pointerId: event.pointerId, piece: piece.piece, at: piece.at, x: event.clientX, y: event.clientY };
    } else {
      // Bare floor in the bay: the finger pushes the pile around. Anywhere else turns the vehicle.
      const ray = setRay(event.clientX, event.clientY);
      const floor = overStand(ray) || show ? null : bayPoint(ray, SWEEP.radius);
      if (floor) {
        setFocus('pile');
        const target = intoBay(floor, SWEEP.halfHeight + SWEEP.radius);
        gesture = { type: 'sweep', pointerId: event.pointerId, target };
        finger.setEnabled(true);
        finger.setTranslation({ x: target.x + ORIGIN.x, y: target.y + ORIGIN.y, z: target.z + ORIGIN.z }, true);
        finger.setLinvel({ x: 0, y: 0, z: 0 }, true);
        wakePile();
      } else gesture = { type: 'turn', pointerId: event.pointerId };
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous || !active()) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    previous.x = event.clientX;
    previous.y = event.clientY;
    const touch = event.pointerType !== 'mouse';
    idle = 0;

    if (gesture.type === 'pinch') {
      const spread = pinchSpread();
      setZoom(zoom + (spread - gesture.spread) * 0.0045);
      gesture.spread = spread;
    } else if (gesture.type === 'turn' && gesture.pointerId === event.pointerId) {
      yaw += dx * 0.011;
      elevation = THREE.MathUtils.clamp(elevation + dy * 0.006, 0.12, 1.35);
      turntable.spin.rotation.y = yaw;
      if (zoom > 0) applyShot();
    } else if (gesture.type === 'sweep' && gesture.pointerId === event.pointerId) {
      // Past the edge of the bay the fingertip waits at the wall.
      plane.set(UP, -(ORIGIN.y + SWEEP.radius));
      if (setRay(event.clientX, event.clientY).intersectPlane(plane, planePoint)) {
        gesture.target.copy(intoBay(planePoint.sub(ORIGIN), SWEEP.halfHeight + SWEEP.radius));
      }
    } else if (gesture.type === 'press' && gesture.pointerId === event.pointerId) {
      // Everything, junk included, comes up with a plain drag.
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) {
        if (gesture.item.state === 'loose') startCarry(gesture.item, event.pointerId, event.clientX, event.clientY, touch);
        else gesture = { type: 'turn', pointerId: event.pointerId };
      }
    } else if (gesture.type === 'pluck' && gesture.pointerId === event.pointerId) {
      // A drag on a stuck-on piece pulls it off the vehicle and into the hand.
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) {
        const { piece, at } = gesture;
        gesture = { type: 'none' };
        pluck(piece, at, event.pointerId, event.clientX, event.clientY, touch);
        if (gesture.type === 'none') gesture = { type: 'turn', pointerId: event.pointerId };
      }
    } else if (gesture.type === 'carry' && gesture.carry.pointerId === event.pointerId) {
      const { carry } = gesture;
      const now = performance.now() / 1000;
      carry.trail.push({ x: event.clientX, y: event.clientY, t: now });
      while (carry.trail.length > 2 && now - (carry.trail[0]?.t ?? now) > 0.3) carry.trail.shift();
      moveCarry(carry, event.clientX, event.clientY, touch);
    }
  });

  const release = (event: PointerEvent, cancelled: boolean): void => {
    if (!pointers.delete(event.pointerId)) return;
    if (gesture.type === 'pinch') {
      if (pointers.size < 2) gesture = { type: 'none' };
      return;
    }
    if (gesture.type === 'press' && gesture.pointerId === event.pointerId) {
      // A tap: say what it is and how to use it.
      const { item } = gesture;
      gesture = { type: 'none' };
      window.setTimeout(() => gesture.type === 'none' && callbacks.label(null, 0, 0), 900);
      hint(item.kind === 'frame' ? `${item.name}: drag it onto the turntable` : `${item.name}: drag it onto your ride, or flick it away`, 'info');
      lastHint = '';
    } else if (gesture.type === 'pluck' && gesture.pointerId === event.pointerId) {
      const name = game.catalogue.get(gesture.piece.id)?.name ?? gesture.piece.id;
      gesture = { type: 'none' };
      hint(`${name}: drag it off to take it off`, 'info');
      lastHint = '';
    } else if (gesture.type === 'carry' && gesture.carry.pointerId === event.pointerId) {
      if (cancelled || !active()) endCarry(gesture.carry, 'drop');
      else drop(gesture.carry);
    } else if ((gesture.type === 'turn' || gesture.type === 'sweep') && gesture.pointerId === event.pointerId) {
      stopSweep();
      gesture = { type: 'none' };
    }
  };
  canvas.addEventListener('pointerup', (event) => release(event, false));
  canvas.addEventListener('pointercancel', (event) => release(event, true));
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (!active()) return;
      event.preventDefault();
      setZoom(zoom - event.deltaY * 0.0016);
    },
    { passive: false },
  );
  new ResizeObserver(() => applyShot()).observe(canvas);

  // ------------------------------------------------------------ game events
  bus.on('build:start', () => {
    yaw = -0.55;
    elevation = 0.62;
    zoom = 0;
    lastHint = '';
    focus = 'both';
    idle = 0;
    highlighted = null;
    placed = [];
    turntable.spin.rotation.y = yaw;
    gesture = { type: 'none' };
    stopSweep();
    pointers.clear();
    tweens.clear();
    spill();
    refreshPreview();
    announce();
  });
  bus.on('build:pick', ({ kind }) => {
    if (kind === 'frame') {
      estimateMounts();
      lockFrame();
    }
    afterChange(true);
    tweens.add(0.25, (k) => (turntable.spin.position.y = -0.08 * Math.sin(k * Math.PI)));
  });
  bus.on('build:attach', () => afterChange(false));
  bus.on('build:refill', ({ added }) => refill(added));
  bus.on('build:detach', () => afterChange(false));

  // For poking at the pile from the browser console and from automated checks.
  if (import.meta.env.DEV) {
    Object.assign(window, {
      sendItYard: {
        items: () => items.map((item) => ({ id: item.id, kind: item.kind, state: item.state, at: item.holder.position.toArray(), ...toScreen(item.holder.getWorldPosition(new THREE.Vector3())) })),
        mounts: () => mounts.map((mount) => toScreen(mount.clone().applyMatrix4(frameSpace.matrixWorld))),
        frame: () => toScreen(frameSpace.getWorldPosition(new THREE.Vector3())),
        pick: (x: number, y: number) => itemAt(x, y)?.id ?? null,
        piece: (x: number, y: number) => pieceAt(x, y)?.piece ?? null,
        stand: () => toScreen(STAND.clone().add(ORIGIN)),
        focus: () => focus,
        dumped: () => STAGES.slice(0, stage + 1),
        corners: () => [...(selection()?.wheelSet ?? [])],
        fillCorners: () =>
          selection()?.wheelSet.forEach((id, corner) => {
            const spare = items.find((item) => item.kind === 'wheel' && item.state === 'loose');
            if (!id && spare) game.mountWheel(spare.id, corner as WheelCorner);
          }),
      },
    });
  }

  const sync = new THREE.Vector3();
  return {
    setScene(next) {
      if (next === scene) return;
      scene = next;
      root.visible = scene !== 'hidden';
      if (scene !== 'build') {
        if (gesture.type === 'carry') endCarry(gesture.carry, 'drop');
        gesture = { type: 'none' };
        stopSweep();
        pointers.clear();
        callbacks.label(null, 0, 0);
        tweens.clear();
        clearPile();
        refreshPreview();
        parkTruck();
        vehicleGroup.scale.setScalar(DISPLAY);
      }
      if (scene === 'hidden') game.camera.setStage?.(null);
      else applyShot(true);
    },
    highlight(kind) {
      highlighted = kind;
      // A little hop too, so the lit ones shake loose of whatever is on them.
      for (const item of items) {
        if (item.kind !== kind || item.state !== 'loose' || !item.body) continue;
        item.body.applyImpulse({ x: 0, y: item.body.mass() * 2.2, z: 0 }, true);
      }
    },
    undo() {
      const last = placed.pop();
      if (!last) return;
      if (last.kind === 'corner') game.unmountWheel(last.corner);
      else if (last.kind === 'extra') game.removeExtraWheel();
      else if (last.kind === 'wing') game.removeWing();
      else game.removeAttachment();
      // It goes back on the pile (syncPile); look there.
      idle = 0;
      setFocus('pile');
      afterChange(false);
    },
    blast(kind) {
      const gone = items.filter((item) => item.kind === kind && (item.state === 'loose' || item.state === 'flying'));
      gone.forEach((item, i) => {
        // Out over the nearer side, staggered so they go up like a fountain.
        const side = Math.sign(item.holder.position.x) || (i % 2 ? 1 : -1);
        window.setTimeout(() => {
          if (!items.includes(item) || (item.state !== 'loose' && item.state !== 'flying')) return;
          tossAway(item, new THREE.Vector3(side, 0, scatter.range(-0.2, 0.6)));
        }, i * 45);
      });
      if (gone.length) game.camera.shake?.(0.3);
    },
    get dumping() {
      return !!show || pending.length > 0;
    },
    get dumped() {
      return STAGES.slice(0, stage + 1);
    },
    update(dt) {
      if (scene === 'hidden') return;
      clock += dt;
      tweens.update(dt);
      if (scene !== 'build') return;
      runShow(dt);
      // Left alone for a moment, the camera goes back to showing both halves.
      idle += dt;
      if (idle > SETTLE_AFTER && gesture.type === 'none') setFocus('both');

      const pulse = 0.5 + 0.5 * Math.sin(clock * 6);
      for (const item of items) {
        if (item.state === 'loose' && item.body) {
          const t = item.body.translation();
          sync.set(t.x - ORIGIN.x, t.y - ORIGIN.y, t.z - ORIGIN.z);
          // Anything that somehow gets out comes back in on top.
          if (sync.y < -2 || sync.y > 30 || Math.abs(sync.x) > GROUND.halfWidth || sync.z < GROUND.back || sync.z > GROUND.front) {
            setLoose(item, onTop());
            continue;
          }
          item.holder.position.copy(sync);
          const r = item.body.rotation();
          item.holder.quaternion.set(r.x, r.y, r.z, r.w);
        }
        // The kind a chip lit up glows, even under other junk.
        const lit = highlighted === item.kind && (item.state === 'loose' || item.state === 'held' || item.state === 'flying');
        item.glow += ((lit ? 1 : 0) - item.glow) * Math.min(1, dt * 8);
        item.outline.setStrength(item.glow < 0.01 ? 0 : item.glow * (0.7 + 0.3 * pulse));
      }

      if (gesture.type === 'carry') {
        const { carry } = gesture;
        // The camera may be moving under a still finger: keep the hold aimed where the finger points.
        if (carry.item.state === 'held') moveCarry(carry, carry.client.x, carry.client.y, carry.client.touch);
      }
      if (gesture.type === 'carry') {
        const { item, scale, snap, rummage, target, lag } = gesture.carry;
        const object = item.holder;
        if (!snap) object.scale.setScalar(object.scale.x + (scale - object.scale.x) * Math.min(1, dt * 14));
        if (rummage && item.body) {
          // Pulled after the finger as a solid thing, so it shoves whatever is in the way.
          const t = item.body.translation();
          sync.set(t.x - ORIGIN.x, t.y - ORIGIN.y, t.z - ORIGIN.z);
          object.position.copy(sync);
          const r = item.body.rotation();
          object.quaternion.set(r.x, r.y, r.z, r.w);
          sync.subVectors(target, sync).multiplyScalar(RUMMAGE.pull).clampLength(0, RUMMAGE.speed);
          item.body.setLinvel(sync, true);
        } else if (!snap) {
          lag.multiplyScalar(Math.exp(-dt * 16));
          object.position.copy(target).add(lag);
          object.rotation.y += dt * 1.5;
        }
      } else if (gesture.type === 'sweep') {
        const t = finger.translation();
        sync.set(t.x - ORIGIN.x, t.y - ORIGIN.y, t.z - ORIGIN.z);
        sweepMarker.visible = true;
        sweepMarker.position.set(sync.x, 0.04, sync.z);
        sync.subVectors(gesture.target, sync).multiplyScalar(SWEEP.pull).clampLength(0, SWEEP.speed);
        finger.setLinvel(sync, true);
      }
      dropMarker.scale.setScalar(1 + 0.07 * pulse);
      (dropMarker.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.4 * pulse;
      mountMaterial.opacity = 0.5 + 0.45 * pulse;
    },
  };
}
