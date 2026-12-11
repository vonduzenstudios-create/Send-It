/**
 * The build yard: the 3D half of the build screen.
 *
 * A dump truck backs up to the pile bay and tips the round's junk into one
 * big heap. The heap is real physics: things land on top of each other, so
 * the player digs. Any item is picked up with a plain drag:
 *   - dropped back in the bay it just falls there (that is how you dig),
 *   - a frame goes on the turntable, then an axle, then wheels one at a time
 *     (any mix of types; drop on a wheel to swap it),
 *   - once the four corners are on, more wheels can go anywhere along either
 *     side, plank wings stick out of the sides, a seat is optional,
 *   - loose junk glues exactly where it touches the vehicle.
 * Dragging anywhere else turns the vehicle; pinch or the mouse wheel zooms.
 *
 * Core owns the build itself; this only shows it and calls GameApi. Nothing
 * here knows a part's stats: sizes are measured from the preview models.
 *
 * The yard also doubles as the backdrop of the main menu.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { disposeObject } from '../../core/assets';
import type { CameraShot, GameApi, GameContext, PartId, PartKind, WheelCorner, WheelSet } from '../../core/contracts';
import { createRng, randomSeed } from '../../core/rng';
import type { Rng } from '../../core/rng';
import { fitOverview } from './framing';
import { createDumpTruck, createGround, createTurntable, TRUCK_BED_HEIGHT, TURNTABLE_HEIGHT } from './props';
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
/** `wing` is a part kind the vehicle area adds; the yard treats any unknown kind like junk. */
type YardKind = PartKind | 'wing';
/** Longest side of an item as it lies in the pile, by kind (metres). Real sizes return on the vehicle. */
const PILE_SIZE: Record<string, number> = { frame: 1.6, axle: 1.3, wheel: 0.85, seat: 0.9, junk: 0.75, wing: 1.35 };
export const KIND_COLOR: Record<string, number> = { frame: 0x3fa7d6, axle: 0x8b6cf0, wheel: 0xff7a1a, seat: 0xf25f9c, junk: 0x39d98a, wing: 0xffd23f };
const pileSize = (kind: string): number => PILE_SIZE[kind] ?? 0.75;
const kindColor = (kind: string): number => KIND_COLOR[kind] ?? 0x39d98a;
const CARRY_HEIGHT = 2.1;
const STAGE_FOV = 50;
const WHEEL_COUNT = 4;

/** The dump show, in seconds from the start of the build. */
const SHOW = { arrive: 1.5, tip: 1.35, tipTime: 0.7, pour: 1.85, pourTime: 1.9, glide: 2.9 };

export type BuildStep = 'frame' | 'axle' | 'wheels' | 'junk';
export interface BuildProgress {
  step: BuildStep;
  /** Wheels on, the four corners and any extras together. */
  wheelsOn: number;
  /** True once all four corner wheels are on: the vehicle may be sent. */
  canSend: boolean;
  /** Glued junk and plank wings together. */
  junkCount: number;
  /** Something stuck on after the corners (junk, a wing, an extra wheel) can come off again. */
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
  /** Make the pile items of one kind jump (from the slot chips). */
  highlight(kind: PartKind): void;
  /** Take off the last thing stuck on: junk, a wing or an extra wheel. */
  undo(): void;
  resetView(): void;
  update(dt: number): void;
}

/**
 * The extra-wheel and wing calls the vehicle area adds to GameApi. Optional
 * here so the yard still works with a core that does not have them.
 */
type Side = -1 | 1;
interface ExtrasApi {
  mountExtraWheel?(id: PartId, side: Side, z: number): boolean;
  removeExtraWheel?(index?: number): void;
  mountWing?(id: PartId, side: Side, z: number): boolean;
  removeWing?(index?: number): void;
}
interface ExtrasSelection {
  extraWheels?: readonly unknown[];
  wings?: readonly unknown[];
}

interface Item {
  id: PartId;
  kind: YardKind;
  name: string;
  holder: THREE.Group;
  /** A hoop drawn over everything, so a wanted part shows even when buried. */
  ring: THREE.Mesh;
  pileScale: number;
  /** Real size in metres, measured from the preview. */
  size: THREE.Vector3;
  body: RAPIER.RigidBody | null;
  /**
   * truck: not poured yet. loose: lying in the pile under physics. held: in
   * the player's hand. flying: on its way back to the pile. stowed: on the vehicle.
   */
  state: 'truck' | 'loose' | 'held' | 'flying' | 'stowed';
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
  snap: { position: THREE.Vector3; rotation: THREE.Quaternion } | null;
  /** Extra wheels and wings: which side of the frame, and how far along it. */
  side: { side: Side; z: number } | null;
}

type Gesture =
  | { type: 'none' }
  | { type: 'press'; pointerId: number; item: Item; x: number; y: number; touch: boolean }
  | { type: 'turn'; pointerId: number }
  | { type: 'pinch'; spread: number }
  | { type: 'carry'; carry: Carry };

export function createYard(ctx: GameContext, callbacks: YardCallbacks): Yard {
  const { game, bus, camera, canvas } = ctx;
  const extrasApi = game as GameApi & ExtrasApi;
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
  // The pile lives in the shared world, far from any track. A floor and four
  // invisible walls; nothing here ever meets a vehicle.
  {
    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(ORIGIN.x, ORIGIN.y, ORIGIN.z));
    const depth = BAY.front - BAY.back;
    const mid = (BAY.front + BAY.back) / 2;
    const add = (hx: number, hy: number, hz: number, x: number, y: number, z: number): void => {
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(1).setRestitution(0), fixed);
    };
    add(BAY.halfWidth + 2, 0.5, depth / 2 + 2, 0, -0.5, mid);
    for (const side of [-1, 1]) add(0.5, 6, depth / 2 + 1, side * (BAY.halfWidth + 0.5), 6, mid);
    add(BAY.halfWidth + 1, 6, 0.5, 0, 6, BAY.back - 0.5);
    add(BAY.halfWidth + 1, 6, 0.5, 0, 6, BAY.front + 0.5);
  }

  // ------------------------------------------------------------ build state
  let items: Item[] = [];
  let yaw = -0.55;
  let elevation = 0.62;
  let zoom = 0;
  let mounts: THREE.Vector3[] = [];
  let gesture: Gesture = { type: 'none' };
  const pointers = new Map<number, { x: number; y: number }>();
  /** The dump in progress: seconds since it began, and what is still in the truck. */
  let show: { time: number; queue: Item[]; poured: number; glided: boolean; braked: boolean } | null = null;
  let lastHint = '';
  /** What was stuck on after the corners, oldest first, so Unstick takes things off in order. */
  let stuck: ('junk' | 'wheel' | 'wing')[] = [];

  const selection = () => game.build?.selection ?? null;
  const cornersOn = (): number => selection()?.wheelSet.filter((id) => id !== null).length ?? 0;
  const extraWheelCount = (): number => (selection() as ExtrasSelection | null)?.extraWheels?.length ?? 0;
  const wingCount = (): number => (selection() as ExtrasSelection | null)?.wings?.length ?? 0;
  const countOf = (what: 'junk' | 'wheel' | 'wing'): number =>
    what === 'junk' ? (selection()?.attachments.length ?? 0) : what === 'wheel' ? extraWheelCount() : wingCount();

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
    if (!s.axle) return 'axle';
    if (cornersOn() < WHEEL_COUNT) return 'wheels';
    return 'junk';
  }

  function announce(): void {
    const s = selection();
    if (!s) return;
    const now = step();
    stuck = stuck.filter((what, index) => stuck.slice(0, index + 1).filter((w) => w === what).length <= countOf(what));
    const stuckOn = s.attachments.length + wingCount();
    callbacks.progress({
      step: now,
      wheelsOn: cornersOn() + extraWheelCount(),
      canSend: now === 'junk',
      junkCount: stuckOn,
      canUndo: s.attachments.length + wingCount() + extraWheelCount() > 0,
    });
    const left = WHEEL_COUNT - cornersOn();
    hint(
      now === 'frame'
        ? 'Dig out a FRAME and drag it to the turntable'
        : now === 'axle'
          ? 'Now dig out an AXLE'
          : now === 'wheels'
            ? left === WHEEL_COUNT
              ? 'Drag on WHEELS, one at a time'
              : `${left} more wheel${left === 1 ? '' : 's'} to go`
            : stuckOn + extraWheelCount()
              ? 'Keep sticking stuff on, or SEND IT!'
              : extrasApi.mountExtraWheel
                ? 'Glue on junk, planks, even more wheels'
                : 'Drag junk onto your ride to glue it',
    );
  }

  // ------------------------------------------------------------ camera
  let framed: { key: string; position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  function overview(): { position: THREE.Vector3; target: THREE.Vector3 } {
    const rect = canvas.getBoundingClientRect();
    const insets = callbacks.insets();
    const key = `${Math.round(rect.width)}x${Math.round(rect.height)}:${Math.round(insets.top)}:${Math.round(insets.bottom)}`;
    if (framed?.key !== key) {
      const height = Math.max(rect.height, 1);
      framed = {
        key,
        ...fitOverview({
          aspect: camera.aspect || 9 / 16,
          fov: STAGE_FOV,
          top: insets.top / height,
          bottom: insets.bottom / height,
          down: 1.05,
          halfWidth: BAY.halfWidth + 0.45,
          frontZ: BAY.front + 0.35,
          backZ: STAND.z - 1.4,
          backY: 2.7,
        }),
      };
    }
    return framed;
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
    const back = THREE.MathUtils.clamp(0.8 / aspect, 1, 2.2);
    const target = new THREE.Vector3(0, 1.2, BAY.front + 0.9);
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
      pileGroup.remove(item.holder, item.ring);
      disposeObject(item.holder);
      item.ring.geometry.dispose();
      (item.ring.material as THREE.Material).dispose();
      if (item.body) world.removeRigidBody(item.body);
      item.body = null;
    }
    items = [];
    show = null;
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
    body.setTranslation({ x: at.x + ORIGIN.x, y: at.y + ORIGIN.y, z: at.z + ORIGIN.z }, true);
    body.setRotation(item.holder.quaternion, true);
    body.setLinvel(velocity ?? { x: 0, y: 0, z: 0 }, true);
    body.setAngvel(spin ?? { x: 0, y: 0, z: 0 }, true);
    item.state = 'loose';
  }

  /** Take an item out of the physics pile (in the hand, or on the vehicle). */
  function lift(item: Item, state: 'held' | 'flying' | 'stowed'): void {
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

  function spill(): void {
    const build = game.build;
    if (!build) return;
    clearPile();
    rng = createRng(build.seed).fork('yard');
    const { dump } = build;
    const add = (kind: YardKind, ids: readonly PartId[]): void => {
      for (const id of ids) {
        const { holder, size } = makeVisual(id);
        const pileScale = pileSize(kind) / maxSide(size);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.53, 0.6, 22),
          new THREE.MeshBasicMaterial({ color: kindColor(kind), transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
        );
        ring.renderOrder = 10;
        ring.scale.setScalar(pileSize(kind) * 0.95);
        ring.visible = false;
        holder.visible = false;
        holder.scale.setScalar(pileScale);
        pileGroup.add(holder, ring);
        items.push({ id, kind, name: game.catalogue.get(id)?.name ?? id, holder, ring, pileScale, size, body: null, state: 'truck', grab: new THREE.Vector3() });
      }
    };
    add('frame', dump.frames);
    add('axle', dump.axles);
    add('seat', dump.seats);
    add('wheel', dump.wheels);
    add('wing', (dump as { wings?: readonly PartId[] }).wings ?? []);
    add('junk', dump.junk);

    // Mix the load, but let a couple of frames come out last so the first thing wanted is near the top.
    const frames = rng.shuffle(items.filter((item) => item.kind === 'frame'));
    const late = frames.slice(0, 2);
    const queue = [...rng.shuffle(items.filter((item) => !late.includes(item))), ...late];
    show = { time: 0, queue, poured: 0, glided: false, braked: false };
    truck.object.visible = true;
    truck.object.rotation.y = 0;
    truck.setTip(0);
    truck.setLoad(1);
    moveTruck(0);
    applyShot(true);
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
    if (!show) return;
    show.time += dt;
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
    if (show.time > SHOW.pour + SHOW.pourTime + 2.1) {
      show = null;
      truck.object.visible = false;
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
    const complete = !!s.axle && cornersOn() >= WHEEL_COUNT;
    // Until all four corners are on, the running gear is shown piece by piece
    // from the loose part models; after that the vehicle area draws the real thing.
    const more = s as ExtrasSelection;
    const parts = {
      frame: s.frame,
      axle: complete ? s.axle : null,
      wheels: complete ? s.wheels : null,
      ...(complete ? { wheelSet: [...s.wheelSet] as WheelSet } : {}),
      seat: s.seat,
      attachments: s.attachments,
      ...(complete && more.extraWheels?.length ? { extraWheels: more.extraWheels } : {}),
      ...(more.wings?.length ? { wings: more.wings } : {}),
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
      if (s.axle) {
        for (const sz of [1, -1]) {
          const { holder, size } = makeVisual(s.axle);
          // Lay the long side across the vehicle.
          if (size.z > size.x && size.z >= size.y) holder.rotation.y = Math.PI / 2;
          else if (size.y > size.x && size.y > size.z) holder.rotation.z = Math.PI / 2;
          holder.position.set(0, -frameHeight / 2, sz * (frame?.size.z ?? 1) * 0.375);
          extras.add(holder);
        }
      }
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
      if (item.kind !== 'frame' && item.kind !== 'axle' && item.kind !== 'seat') continue;
      const chosen = item.id === s.frame || item.id === s.axle || item.id === s.seat;
      if (chosen && item.state !== 'stowed' && item.state !== 'held') stow(item);
      else if (!chosen && item.state === 'stowed') flyTo(item, onTop(), standLocal);
    }
  }

  // ------------------------------------------------------------ carrying
  function startCarry(item: Item, pointerId: number, clientX: number, clientY: number, touch: boolean): void {
    item.grab.copy(item.holder.position);
    lift(item, 'held');
    const carry: Carry = { item, pointerId, scale: item.pileScale, spin: scatter.range(0, Math.PI * 2), over: false, snap: null, side: null };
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

  function moveCarry(carry: Carry, clientX: number, clientY: number, touch: boolean): void {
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
        carry.snap = { position, rotation };
        carry.over = true;
      }
    } else if (f && item.kind === 'wing' && extrasApi.mountWing) {
      carry.side = sideSpot(ray, f.y / 2);
    } else if (f && item.kind === 'wheel' && step() === 'junk' && extrasApi.mountExtraWheel) {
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
      if (ray.intersectPlane(plane, planePoint)) object.position.copy(pileGroup.worldToLocal(planePoint));
      carry.scale = carry.over && item.kind !== 'junk' ? Math.min(DISPLAY, item.pileScale * 1.5) : item.pileScale * 1.15;
    }
    const screen = toScreen(object.getWorldPosition(worldPos));
    callbacks.label(item.name, screen.x, screen.y - 34, item.kind);
  }

  /**
   * Finish a carry. `stow`: the item is now on the vehicle. `back`: it goes
   * back where it was picked up (it was used and there is always another, or
   * the drop was refused). `drop`: it falls into the pile where it was let go.
   */
  function endCarry(carry: Carry, outcome: 'stow' | 'back' | 'drop'): void {
    const { item } = carry;
    showMountMarkers(false);
    callbacks.label(null, 0, 0);
    gesture = { type: 'none' };
    if (item.state !== 'held') return;
    if (outcome === 'stow') stow(item);
    else if (outcome === 'back') flyTo(item, intoBay(item.grab, item.grab.y + 0.35));
    else {
      const at = intoBay(item.holder.position, CARRY_HEIGHT);
      if (at.distanceTo(item.holder.position) > 0.3) flyTo(item, at);
      else setLoose(item, at);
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
    if (!s || !carry.over) return endCarry(carry, 'drop');

    switch (item.kind) {
      case 'frame':
        if (s.frame !== item.id) game.pickPart(item.id);
        endCarry(carry, 'stow');
        break;
      case 'axle':
      case 'seat':
        if (!s.frame) return refuse(carry, 'Frame first!');
        game.pickPart(item.id);
        endCarry(carry, 'stow');
        break;
      case 'wheel': {
        if (!s.frame) return refuse(carry, 'Frame first!');
        if (!s.axle) return refuse(carry, 'Wheels need an axle first!');
        estimateMounts();
        const corner = nearestMount(carry);
        // With the corners full, a wheel dropped along a side, clear of the corner wheels, goes on as an extra.
        const f = frameSize();
        if (carry.side && f && Math.abs(Math.abs(carry.side.z) - f.z * 0.375) > f.z * 0.12) {
          const ok = extrasApi.mountExtraWheel?.(item.id, carry.side.side, carry.side.z);
          if (!ok) return refuse(carry, 'No room for another wheel!');
          stuck.push('wheel');
          endCarry(carry, 'back');
          announce();
          break;
        }
        if (corner < 0) return endCarry(carry, 'back');
        endCarry(carry, 'back');
        game.mountWheel(item.id, corner as WheelCorner);
        break;
      }
      case 'wing': {
        if (!s.frame) return refuse(carry, 'Frame first!');
        if (!carry.side) {
          hint('Drop the plank on a side of the frame', 'warn');
          return endCarry(carry, 'back');
        }
        const ok = extrasApi.mountWing?.(item.id, carry.side.side, carry.side.z);
        if (!ok) return refuse(carry, 'No room for another plank!');
        stuck.push('wing');
        endCarry(carry, 'back');
        announce();
        break;
      }
      default: {
        if (step() !== 'junk') return refuse(carry, step() === 'wheels' ? 'Put all four wheels on first!' : 'Build the car first!');
        if (!carry.snap) {
          hint('Drop it right on the vehicle to glue it', 'warn');
          return endCarry(carry, 'back');
        }
        const { position, rotation } = carry.snap;
        const ok = game.attachJunk(item.id, position, rotation);
        if (!ok) return refuse(carry, 'Out of glue! That is the limit.');
        stuck.push('junk');
        endCarry(carry, 'back');
        announce();
        navigator.vibrate?.(18);
        break;
      }
    }
  }

  function afterChange(pop: boolean): void {
    syncPile();
    refreshPreview(pop);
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

  canvas.addEventListener('pointerdown', (event) => {
    if (!active()) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture?.(event.pointerId);
    if (pointers.size === 2) {
      // Second finger: whatever was going on becomes a pinch.
      if (gesture.type === 'carry') endCarry(gesture.carry, 'drop');
      callbacks.label(null, 0, 0);
      gesture = { type: 'pinch', spread: pinchSpread() };
      return;
    }
    if (pointers.size > 2) return;
    const touch = event.pointerType !== 'mouse';
    const item = itemAt(event.clientX, event.clientY);
    if (item) {
      gesture = { type: 'press', pointerId: event.pointerId, item, x: event.clientX, y: event.clientY, touch };
      const screen = toScreen(item.holder.getWorldPosition(worldPos));
      callbacks.label(item.name, screen.x, screen.y - 30, item.kind);
    } else {
      gesture = { type: 'turn', pointerId: event.pointerId };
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

    if (gesture.type === 'pinch') {
      const spread = pinchSpread();
      setZoom(zoom + (spread - gesture.spread) * 0.0045);
      gesture.spread = spread;
    } else if (gesture.type === 'turn' && gesture.pointerId === event.pointerId) {
      yaw += dx * 0.011;
      elevation = THREE.MathUtils.clamp(elevation + dy * 0.006, 0.12, 1.35);
      turntable.spin.rotation.y = yaw;
      if (zoom > 0) applyShot();
    } else if (gesture.type === 'press' && gesture.pointerId === event.pointerId) {
      // Everything, junk included, comes up with a plain drag.
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 8) {
        if (gesture.item.state === 'loose') startCarry(gesture.item, event.pointerId, event.clientX, event.clientY, touch);
        else gesture = { type: 'turn', pointerId: event.pointerId };
      }
    } else if (gesture.type === 'carry' && gesture.carry.pointerId === event.pointerId) {
      moveCarry(gesture.carry, event.clientX, event.clientY, touch);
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
      hint(item.kind === 'frame' ? `${item.name}: drag it onto the turntable` : `${item.name}: drag it onto your ride`, 'info');
      lastHint = '';
    } else if (gesture.type === 'carry' && gesture.carry.pointerId === event.pointerId) {
      if (cancelled || !active()) endCarry(gesture.carry, 'drop');
      else drop(gesture.carry);
    } else if (gesture.type === 'turn' && gesture.pointerId === event.pointerId) {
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
    stuck = [];
    framed = null;
    turntable.spin.rotation.y = yaw;
    gesture = { type: 'none' };
    pointers.clear();
    tweens.clear();
    spill();
    refreshPreview();
    announce();
  });
  bus.on('build:pick', ({ kind }) => {
    if (kind === 'frame') {
      // A new frame keeps its running gear; glued junk is cleared by core.
      estimateMounts();
    }
    afterChange(true);
    tweens.add(0.25, (k) => (turntable.spin.position.y = -0.08 * Math.sin(k * Math.PI)));
  });
  bus.on('build:attach', () => afterChange(false));
  bus.on('build:detach', () => afterChange(false));

  // For poking at the pile from the browser console and from automated checks.
  if (import.meta.env.DEV) {
    Object.assign(window, {
      sendItYard: {
        items: () => items.map((item) => ({ id: item.id, kind: item.kind, state: item.state, ...toScreen(item.holder.getWorldPosition(new THREE.Vector3())) })),
        mounts: () => mounts.map((mount) => toScreen(mount.clone().applyMatrix4(frameSpace.matrixWorld))),
        frame: () => toScreen(frameSpace.getWorldPosition(new THREE.Vector3())),
        pick: (x: number, y: number) => itemAt(x, y)?.id ?? null,
        stand: () => toScreen(STAND.clone().add(ORIGIN)),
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
      for (const item of items) {
        if (item.kind !== kind && !(kind === 'junk' && item.kind === 'wing')) continue;
        if (item.state !== 'loose' || !item.body) continue;
        item.body.applyImpulse({ x: 0, y: item.body.mass() * 3.4, z: 0 }, true);
      }
    },
    undo() {
      const what = stuck.pop();
      if (what === 'wheel') extrasApi.removeExtraWheel?.();
      else if (what === 'wing') extrasApi.removeWing?.();
      else if (what === 'junk' || countOf('junk')) game.removeAttachment();
      else if (countOf('wing')) extrasApi.removeWing?.();
      else if (countOf('wheel')) extrasApi.removeExtraWheel?.();
      afterChange(false);
    },
    resetView() {
      zoom = 0;
      elevation = 0.62;
      applyShot();
    },
    update(dt) {
      if (scene === 'hidden') return;
      clock += dt;
      tweens.update(dt);
      if (scene !== 'build') return;
      runShow(dt);

      const want = step();
      const pulse = 0.5 + 0.5 * Math.sin(clock * 6);
      for (const item of items) {
        if (item.state === 'loose' && item.body) {
          const t = item.body.translation();
          sync.set(t.x - ORIGIN.x, t.y - ORIGIN.y, t.z - ORIGIN.z);
          // Anything that somehow gets out comes back in on top.
          if (sync.y < -2 || sync.y > 30 || Math.abs(sync.x) > BAY.halfWidth + 1 || sync.z < BAY.back - 1 || sync.z > BAY.front + 1) {
            setLoose(item, onTop());
            continue;
          }
          item.holder.position.copy(sync);
          const r = item.body.rotation();
          item.holder.quaternion.set(r.x, r.y, r.z, r.w);
        }
        // Hoops mark what the build wants next, even under other junk.
        const material = item.ring.material as THREE.MeshBasicMaterial;
        const wanted = item.state === 'loose' && want !== 'junk' && item.kind === (want === 'wheels' ? 'wheel' : want);
        material.opacity += ((wanted ? 0.5 + 0.4 * pulse : 0) - material.opacity) * Math.min(1, dt * 10);
        item.ring.visible = material.opacity > 0.02;
        if (item.ring.visible) {
          item.ring.position.copy(item.holder.position);
          item.ring.quaternion.copy(camera.quaternion);
          item.ring.scale.setScalar(pileSize(item.kind) * (0.95 + 0.08 * pulse));
        }
      }

      if (gesture.type === 'carry') {
        const { item, scale, snap } = gesture.carry;
        const object = item.holder;
        if (!snap) {
          object.scale.setScalar(object.scale.x + (scale - object.scale.x) * Math.min(1, dt * 14));
          object.rotation.y += dt * 1.5;
        }
      }
      dropMarker.scale.setScalar(1 + 0.07 * pulse);
      (dropMarker.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.4 * pulse;
      mountMaterial.opacity = 0.5 + 0.45 * pulse;
    },
  };
}
