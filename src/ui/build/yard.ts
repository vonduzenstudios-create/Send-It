/**
 * The build yard: the 3D half of the build screen.
 *
 * A dumpster tips the round's junk into the pile bay. The player then
 *   - drags a frame from the pile onto the turntable,
 *   - drags an axle onto it,
 *   - drags wheels on, one at a time, any mix of types (drop on a wheel to swap it),
 *   - optionally drags a seat on,
 *   - long-presses loose junk to pick it up, drags it over the vehicle and
 *     lets go to glue it exactly where it touches (weight distribution).
 * Dragging anywhere else turns the vehicle; pinch or the mouse wheel zooms.
 *
 * Core owns the build itself; this only shows it and calls GameApi. Nothing
 * here knows a part's stats: sizes are measured from the preview models.
 *
 * The yard also doubles as the backdrop of the main menu.
 */
import * as THREE from 'three';
import { disposeObject } from '../../core/assets';
import type { CameraShot, GameContext, PartId, PartKind, WheelCorner, WheelSet } from '../../core/contracts';
import { createRng, randomSeed } from '../../core/rng';
import type { Rng } from '../../core/rng';
import { createDumpster, createGround, createTurntable, DUMPSTER_SIZE, TURNTABLE_HEIGHT } from './props';
import { Tweens, easeInQuad, easeOutBack, easeOutQuad, easeInOutQuad } from '../tween';

/** Where the yard sits in the world: far from any track, hidden in the fog. */
const ORIGIN = new THREE.Vector3(0, 400, -900);
/** The vehicle is shown larger than life on the turntable so small junk is easy to place. */
const DISPLAY = 1.45;
const STAND = new THREE.Vector3(0, 0, -3.3);
const DUMPSTER_AT = new THREE.Vector3(0, 0, -6.6);
/** The pile bay, yard-local. */
const PILE = { halfWidth: 3.75, back: -0.35, front: 8.2 };
/** Longest side of an item as it lies in the pile, by kind (metres). Real sizes return on the vehicle. */
const PILE_SIZE: Record<PartKind, number> = { frame: 1.45, axle: 1.15, wheel: 0.8, seat: 0.8, junk: 0.68, wing: 1.1 };
export const KIND_COLOR: Record<PartKind, number> = { frame: 0x3fa7d6, axle: 0x8b6cf0, wheel: 0xff7a1a, seat: 0xf25f9c, junk: 0x39d98a, wing: 0xd9a15a };
const CARRY_HEIGHT = 1.5;
const LONG_PRESS_MS = 300;
const STAGE_FOV = 50;
const WHEEL_COUNT = 4;

export type BuildStep = 'frame' | 'axle' | 'wheels' | 'junk';
export interface BuildProgress {
  step: BuildStep;
  wheelsOn: number;
  /** True once all four wheels are on: the vehicle may be sent. */
  canSend: boolean;
  junkCount: number;
}
export type HintTone = 'info' | 'warn' | 'good';

export interface YardCallbacks {
  progress(progress: BuildProgress): void;
  hint(text: string, tone: HintTone): void;
  /** The name tag of the item under the finger, or null to hide it. Client coordinates. */
  label(text: string | null, x: number, y: number, kind?: PartKind): void;
}

export interface Yard {
  setScene(scene: 'hidden' | 'menu' | 'build'): void;
  /** Flash the pile items of one kind (from the slot chips). */
  highlight(kind: PartKind): void;
  resetView(): void;
  update(dt: number): void;
}

interface Item {
  id: PartId;
  kind: PartKind;
  name: string;
  holder: THREE.Group;
  ring: THREE.Mesh;
  home: THREE.Vector3;
  homeQuat: THREE.Quaternion;
  pileScale: number;
  /** Real size in metres, measured from the preview. */
  size: THREE.Vector3;
  landed: boolean;
  /** On the vehicle right now, so not in the pile. */
  stowed: boolean;
  hop: number;
}

interface Carry {
  item: Item;
  object: THREE.Group;
  /** True when `object` is a copy and the pile item stays put (wheels, junk). */
  copy: boolean;
  pointerId: number;
  scale: number;
  spin: number;
  over: boolean;
  snap: { position: THREE.Vector3; rotation: THREE.Quaternion } | null;
}

type Gesture =
  | { type: 'none' }
  | { type: 'press'; pointerId: number; item: Item; x: number; y: number; time: number; touch: boolean }
  | { type: 'turn'; pointerId: number }
  | { type: 'pinch'; spread: number }
  | { type: 'carry'; carry: Carry };

export function createYard(ctx: GameContext, callbacks: YardCallbacks): Yard {
  const { game, bus, camera, canvas } = ctx;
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
  root.add(createGround(ctx.assets));

  const dumpster = createDumpster(ctx.assets);
  dumpster.object.position.copy(DUMPSTER_AT);
  root.add(dumpster.object);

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
    new THREE.MeshBasicMaterial({ color: KIND_COLOR.frame, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
  );
  dropMarker.rotation.x = -Math.PI / 2;
  dropMarker.position.y = TURNTABLE_HEIGHT + 0.03;
  turntable.object.add(dropMarker);

  // Where the next wheels go.
  const mountMarkers: THREE.Mesh[] = [];
  const mountMaterial = new THREE.MeshBasicMaterial({ color: KIND_COLOR.wheel, transparent: true, opacity: 0.85 });
  for (let i = 0; i < WHEEL_COUNT; i++) {
    const marker = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 6, 14), mountMaterial);
    marker.rotation.y = Math.PI / 2;
    marker.visible = false;
    frameSpace.add(marker);
    mountMarkers.push(marker);
  }

  const pileGroup = new THREE.Group();
  root.add(pileGroup);

  // ------------------------------------------------------------ build state
  let items: Item[] = [];
  let yaw = -0.55;
  let elevation = 0.62;
  let zoom = 0;
  let mounts: THREE.Vector3[] = [];
  let gesture: Gesture = { type: 'none' };
  const pointers = new Map<number, { x: number; y: number }>();
  let dumping = 0;
  let lastHint = '';

  const selection = () => game.build?.selection ?? null;
  const wheelsOn = (): number => selection()?.wheelSet.filter((id) => id !== null).length ?? 0;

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
  function toScreen(world: THREE.Vector3): { x: number; y: number; distance: number } {
    const rect = canvas.getBoundingClientRect();
    projected.copy(world).project(camera);
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - projected.y) / 2) * rect.height,
      distance: camera.position.distanceTo(world),
    };
  }
  /** Pixels per metre at a distance from the camera. */
  function pixelsPerMetre(distance: number): number {
    const rect = canvas.getBoundingClientRect();
    return rect.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.max(distance, 0.1));
  }

  const worldPos = new THREE.Vector3();
  function itemAt(clientX: number, clientY: number): Item | null {
    let best: Item | null = null;
    let bestScore = Infinity;
    for (const item of items) {
      if (!item.landed || item.stowed || !item.holder.visible) continue;
      const screen = toScreen(item.holder.getWorldPosition(worldPos));
      const radius = Math.max(30, PILE_SIZE[item.kind] * 0.55 * pixelsPerMetre(screen.distance));
      const distance = Math.hypot(screen.x - clientX, screen.y - clientY);
      if (distance <= radius && distance / radius < bestScore) {
        best = item;
        bestScore = distance / radius;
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
    if (wheelsOn() < WHEEL_COUNT) return 'wheels';
    return 'junk';
  }

  function announce(): void {
    const s = selection();
    if (!s) return;
    const now = step();
    callbacks.progress({ step: now, wheelsOn: wheelsOn(), canSend: now === 'junk', junkCount: s.attachments.length });
    const left = WHEEL_COUNT - wheelsOn();
    hint(
      now === 'frame'
        ? 'Drag a FRAME onto the turntable'
        : now === 'axle'
          ? 'Now drag on an AXLE'
          : now === 'wheels'
            ? left === WHEEL_COUNT
              ? 'Drag on WHEELS, one at a time'
              : `${left} more wheel${left === 1 ? '' : 's'} to go`
            : s.attachments.length
              ? 'Keep gluing, or SEND IT!'
              : 'Hold junk, then drag it onto your ride',
    );
  }

  // ------------------------------------------------------------ camera
  function shot(): CameraShot {
    const aspect = camera.aspect || 9 / 16;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(STAGE_FOV) / 2);
    // Overview: far enough back that the whole pile bay fits across the screen.
    const distance = Math.min(24, (PILE.halfWidth + 0.35) / (tanHalf * aspect));
    const down = 1.05;
    const overviewTarget = new THREE.Vector3(0, 0.2, 1.2);
    const overview = overviewTarget.clone().add(new THREE.Vector3(0, Math.sin(down), Math.cos(down)).multiplyScalar(distance));
    // Close-up: orbiting the turntable.
    const closeTarget = STAND.clone().setY(TURNTABLE_HEIGHT + 0.85);
    const closeDistance = Math.min(16, 2.6 / (tanHalf * aspect));
    const close = closeTarget.clone().add(new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation)).multiplyScalar(closeDistance));
    const k = easeInOutQuad(zoom);
    const position = overview.lerp(close, k).add(ORIGIN);
    const target = overviewTarget.lerp(closeTarget, k).add(ORIGIN);
    return { position, target, fov: STAGE_FOV };
  }

  function menuShot(): CameraShot {
    const target = DUMPSTER_AT.clone().add(ORIGIN);
    target.y += 2.6;
    target.z += 1.5;
    const position = target.clone().add(new THREE.Vector3(3.2, 0.4, 10.5));
    return { position, target, fov: 55, sway: 1.1 };
  }

  function applyShot(cut = false): void {
    if (scene === 'hidden') return;
    game.camera.setStage?.(scene === 'menu' ? menuShot() : shot(), cut);
  }

  // ------------------------------------------------------------ the pile
  function clearPile(): void {
    for (const item of items) {
      pileGroup.remove(item.holder, item.ring);
      disposeObject(item.holder);
      item.ring.geometry.dispose();
      (item.ring.material as THREE.Material).dispose();
    }
    items = [];
  }

  /** Flow the items into rows across the bay, big things at the back, like words on a page. */
  function layOut(list: Item[]): void {
    const width = PILE.halfWidth * 2;
    const rows: { items: Item[]; depth: number; used: number }[] = [];
    let row = { items: [] as Item[], depth: 0, used: 0 };
    let lastKind: PartKind | null = null;
    for (const item of list) {
      const cell = PILE_SIZE[item.kind] + 0.22;
      const newKindNeedsRow = lastKind !== null && lastKind !== item.kind && (lastKind === 'frame' || item.kind === 'junk' || lastKind === 'wheel');
      if (row.items.length && (row.used + cell > width || newKindNeedsRow)) {
        rows.push(row);
        row = { items: [], depth: 0, used: 0 };
      }
      row.items.push(item);
      row.used += cell;
      row.depth = Math.max(row.depth, PILE_SIZE[item.kind] + 0.2);
      lastKind = item.kind;
    }
    if (row.items.length) rows.push(row);

    const total = rows.reduce((sum, r) => sum + r.depth, 0);
    const squeeze = Math.min(1, (PILE.front - PILE.back) / total);
    let z = PILE.back + Math.max(0, (PILE.front - PILE.back - total * squeeze) / 2);
    for (const r of rows) {
      const depth = r.depth * squeeze;
      const gap = (width - r.used) / (r.items.length + 1);
      let x = -PILE.halfWidth + gap;
      for (const item of r.items) {
        const cell = PILE_SIZE[item.kind] + 0.22;
        item.home.set(x + cell / 2 + rng.range(-0.08, 0.08), (item.size.y * item.pileScale) / 2 + 0.02, z + depth / 2 + rng.range(-0.1, 0.1));
        x += cell + gap;
      }
      z += depth;
    }
  }

  function spill(): void {
    const build = game.build;
    if (!build) return;
    clearPile();
    rng = createRng(build.seed).fork('yard');
    const { dump } = build;
    const add = (kind: PartKind, ids: readonly PartId[]): void => {
      for (const id of ids) {
        const { holder, size } = makeVisual(id);
        const pileScale = PILE_SIZE[kind] / maxSide(size);
        const ring = new THREE.Mesh(
          new THREE.CircleGeometry(PILE_SIZE[kind] * 0.56, 18),
          new THREE.MeshBasicMaterial({ color: KIND_COLOR[kind], transparent: true, opacity: 0 }),
        );
        ring.rotation.x = -Math.PI / 2;
        const item: Item = {
          id,
          kind,
          name: game.catalogue.get(id)?.name ?? id,
          holder,
          ring,
          home: new THREE.Vector3(),
          // Axles and other long things lie roughly across; everything else lands any which way.
          homeQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, kind === 'frame' ? rng.range(-0.3, 0.3) : rng.range(-0.6, 0.6), 0)),
          pileScale,
          size,
          landed: false,
          stowed: false,
          hop: 0,
        };
        holder.visible = false;
        holder.scale.setScalar(pileScale);
        pileGroup.add(holder, ring);
        items.push(item);
      }
    };
    add('frame', dump.frames);
    add('axle', dump.axles);
    add('seat', dump.seats);
    add('wheel', dump.wheels);
    add('junk', dump.junk);
    layOut(items);
    for (const item of items) item.ring.position.set(item.home.x, 0.015, item.home.z);

    // The show: the dumpster drops in, tips, and everything tumbles out over the turntable.
    dumping = 1;
    dumpster.object.position.set(DUMPSTER_AT.x, 9, DUMPSTER_AT.z);
    dumpster.setTip(0);
    tweens.add(0.3, (k) => (dumpster.object.position.y = 9 * (1 - k)), {
      ease: easeInQuad,
      done: () => {
        game.camera.shake?.(0.6);
        tweens.add(0.22, (k) => dumpster.setSquash(1 - 0.16 * Math.sin(k * Math.PI)));
      },
    });
    tweens.add(0.45, (k) => dumpster.setTip(k), { delay: 0.34, ease: easeInOutQuad });

    const order = rng.shuffle(items);
    const mouth = new THREE.Vector3(DUMPSTER_AT.x, DUMPSTER_SIZE.height * 0.9, DUMPSTER_AT.z + 1.3);
    order.forEach((item, index) => {
      const from = mouth.clone().add(new THREE.Vector3(rng.range(-1.2, 1.2), rng.range(-0.2, 0.4), 0));
      const axis = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.4, 0.4), rng.range(-1, 1)).normalize();
      const turns = rng.range(1, 2.5) * Math.PI * 2;
      const arc = rng.range(3.2, 5.2);
      const spinQuat = new THREE.Quaternion();
      tweens.add(
        rng.range(0.62, 0.85),
        (k) => {
          item.holder.visible = true;
          item.holder.position.lerpVectors(from, item.home, k);
          item.holder.position.y += arc * 4 * k * (1 - k);
          item.holder.quaternion.copy(item.homeQuat).multiply(spinQuat.setFromAxisAngle(axis, (1 - k) * turns));
          item.holder.scale.setScalar(item.pileScale * (0.35 + 0.65 * Math.min(1, k * 2.5)));
        },
        {
          delay: 0.62 + index * 0.035,
          done: () => {
            item.landed = true;
            // Thud: squash, then spring back.
            tweens.add(0.24, (k) => {
              const squash = 1 - 0.28 * Math.sin(k * Math.PI) * (1 - k);
              item.holder.scale.set(item.pileScale * (2 - squash), item.pileScale * squash, item.pileScale * (2 - squash));
              (item.ring.material as THREE.MeshBasicMaterial).opacity = 0.3 * k;
            });
          },
        },
      );
    });
    const settle = 0.62 + order.length * 0.035 + 0.5;
    tweens.add(0.4, (k) => dumpster.setTip(1 - k), { delay: settle, ease: easeInOutQuad, done: () => (dumping = 0) });
  }

  // ------------------------------------------------------------ the vehicle on the turntable
  function estimateMounts(): void {
    const s = selection();
    mounts = [];
    if (!s?.frame) return;
    const frame = items.find((i) => i.id === s.frame);
    if (!frame) return;
    const f = frame.size;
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
    const complete = !!s.axle && wheelsOn() >= WHEEL_COUNT;
    // Until all four wheels are on, the running gear is shown piece by piece
    // from the loose part models; after that the vehicle area draws the real thing.
    preview = game.vehicles.createBuildPreview({
      frame: s.frame,
      axle: complete ? s.axle : null,
      wheels: complete ? s.wheels : null,
      ...(complete ? { wheelSet: [...s.wheelSet] as WheelSet } : {}),
      seat: s.seat,
      attachments: s.attachments,
    });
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

  function showMountMarkers(show: boolean): void {
    mountMarkers.forEach((marker, index) => {
      const mount = mounts[index];
      marker.visible = show && !!mount;
      marker.scale.setScalar(selection()?.wheelSet[index] ? 0.6 : 1);
      if (mount) marker.position.copy(mount);
    });
  }

  /** Send a pile item back to its place (after a refused drop, or when its part is swapped out). */
  function flyHome(item: Item, from?: THREE.Vector3): void {
    item.stowed = false;
    item.holder.visible = true;
    const start = (from ?? item.holder.position).clone();
    const startScale = item.holder.scale.x;
    const startQuat = item.holder.quaternion.clone();
    item.landed = false;
    tweens.add(
      0.32,
      (k) => {
        item.holder.position.lerpVectors(start, item.home, k);
        item.holder.position.y += 1.2 * 4 * k * (1 - k);
        item.holder.quaternion.slerpQuaternions(startQuat, item.homeQuat, k);
        item.holder.scale.setScalar(THREE.MathUtils.lerp(startScale, item.pileScale, k));
      },
      { ease: easeOutQuad, done: () => (item.landed = true) },
    );
  }

  function stow(item: Item): void {
    item.stowed = true;
    item.landed = true;
    item.holder.visible = false;
  }

  /** Bring the pile in line with what core says is on the vehicle. */
  function syncPile(): void {
    const s = selection();
    if (!s) return;
    const standLocal = STAND.clone().setY(1.2);
    for (const item of items) {
      if (item.kind === 'junk' || item.kind === 'wheel') continue;
      const chosen = item.id === s.frame || item.id === s.axle || item.id === s.seat;
      if (chosen && !item.stowed) stow(item);
      else if (!chosen && item.stowed) flyHome(item, standLocal);
    }
  }

  // ------------------------------------------------------------ carrying
  function startCarry(item: Item, pointerId: number, clientX: number, clientY: number, touch: boolean): void {
    const copy = item.kind === 'junk' || item.kind === 'wheel';
    let object = item.holder;
    if (copy) {
      object = makeVisual(item.id).holder;
      object.position.copy(item.holder.position);
      object.quaternion.copy(item.holder.quaternion);
      object.scale.copy(item.holder.scale);
      pileGroup.add(object);
    }
    const carry: Carry = { item, object, copy, pointerId, scale: item.pileScale, spin: scatter.range(0, Math.PI * 2), over: false, snap: null };
    gesture = { type: 'carry', carry };
    item.landed = copy;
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
  const UP = new THREE.Vector3(0, 1, 0);

  function moveCarry(carry: Carry, clientX: number, clientY: number, touch: boolean): void {
    // Hold the piece a little above a fingertip so the finger does not hide it.
    const y = clientY - (touch ? 46 : 0);
    const ray = setRay(clientX, y);
    carry.over = overStand(ray);
    carry.snap = null;
    const { item, object } = carry;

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
    }

    if (carry.snap) {
      // Show it exactly where it will stick.
      const world = carry.snap.position.clone().applyMatrix4(frameSpace.matrixWorld);
      object.position.copy(pileGroup.worldToLocal(world));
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

  function refuse(carry: Carry, message: string): void {
    hint(message, 'warn');
    navigator.vibrate?.([20, 40, 20]);
    endCarry(carry, false);
  }

  function endCarry(carry: Carry, accepted: boolean): void {
    const { item, object } = carry;
    showMountMarkers(false);
    callbacks.label(null, 0, 0);
    if (carry.copy) {
      if (accepted) {
        pileGroup.remove(object);
        disposeObject(object);
      } else {
        // Missed: the copy shrinks away; the original never left the pile.
        const scale = object.scale.x;
        tweens.add(0.18, (k) => object.scale.setScalar(scale * (1 - k)), {
          done: () => {
            pileGroup.remove(object);
            disposeObject(object);
          },
        });
      }
    } else if (!accepted) {
      flyHome(item);
    }
    gesture = { type: 'none' };
  }

  /** The corner a carried wheel would go on: the nearest one, with empty corners winning near-ties. */
  function nearestMount(carry: Carry): number {
    // Judged on screen, because that is where the player sees the rings.
    const held = toScreen(carry.object.getWorldPosition(new THREE.Vector3()));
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
    if (!s) return endCarry(carry, false);
    if (!carry.over) return endCarry(carry, false);

    switch (item.kind) {
      case 'frame':
        if (s.frame !== item.id) game.pickPart(item.id);
        endCarry(carry, true);
        stow(item);
        break;
      case 'axle':
        if (!s.frame) return refuse(carry, 'Frame first!');
        game.pickPart(item.id);
        endCarry(carry, true);
        stow(item);
        break;
      case 'seat':
        if (!s.frame) return refuse(carry, 'Frame first!');
        game.pickPart(item.id);
        endCarry(carry, true);
        stow(item);
        break;
      case 'wheel': {
        if (!s.frame) return refuse(carry, 'Frame first!');
        if (!s.axle) return refuse(carry, 'Wheels need an axle first!');
        estimateMounts();
        const corner = nearestMount(carry);
        if (corner < 0) return endCarry(carry, false);
        endCarry(carry, true);
        game.mountWheel(item.id, corner as WheelCorner);
        break;
      }
      case 'junk': {
        if (step() !== 'junk') return refuse(carry, step() === 'wheels' ? 'Put all four wheels on first!' : 'Build the car first!');
        if (!carry.snap) {
          hint('Drop it right on the vehicle to glue it', 'warn');
          return endCarry(carry, false);
        }
        const { position, rotation } = carry.snap;
        const ok = game.attachJunk(item.id, position, rotation);
        if (!ok) return refuse(carry, 'Out of glue! That is the limit.');
        endCarry(carry, true);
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
      if (gesture.type === 'carry') endCarry(gesture.carry, false);
      callbacks.label(null, 0, 0);
      gesture = { type: 'pinch', spread: pinchSpread() };
      return;
    }
    if (pointers.size > 2) return;
    const touch = event.pointerType !== 'mouse';
    const item = dumping > 0.5 && !items.some((i) => i.landed) ? null : itemAt(event.clientX, event.clientY);
    if (item) {
      gesture = { type: 'press', pointerId: event.pointerId, item, x: event.clientX, y: event.clientY, time: performance.now(), touch };
      const screen = toScreen(item.holder.getWorldPosition(worldPos));
      callbacks.label(item.name, screen.x, screen.y - 30, item.kind);
      item.hop = 1;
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
      const moved = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
      if (gesture.item.kind === 'junk') {
        // Junk needs a long press (see update); moving first turns the vehicle instead.
        if (moved > 14) {
          callbacks.label(null, 0, 0);
          hint('Hold junk for a moment to grab it', 'warn');
          gesture = { type: 'turn', pointerId: event.pointerId };
        }
      } else if (moved > 8) {
        startCarry(gesture.item, event.pointerId, event.clientX, event.clientY, touch);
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
      hint(item.kind === 'junk' ? `${item.name}: hold, then drag it onto your ride` : `${item.name}: drag it onto the turntable`, 'info');
      lastHint = '';
    } else if (gesture.type === 'carry' && gesture.carry.pointerId === event.pointerId) {
      if (cancelled || !active()) endCarry(gesture.carry, false);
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

  return {
    setScene(next) {
      if (next === scene) return;
      scene = next;
      root.visible = scene !== 'hidden';
      if (scene !== 'build') {
        if (gesture.type === 'carry') endCarry(gesture.carry, false);
        gesture = { type: 'none' };
        pointers.clear();
        callbacks.label(null, 0, 0);
        tweens.clear();
        clearPile();
        refreshPreview();
        dumpster.object.position.copy(DUMPSTER_AT);
        dumpster.setTip(0);
        dumpster.setSquash(1);
        vehicleGroup.scale.setScalar(DISPLAY);
        dumping = 0;
      }
      if (scene === 'hidden') game.camera.setStage?.(null);
      else applyShot(true);
    },
    highlight(kind) {
      for (const item of items) if (item.kind === kind && item.landed && !item.stowed) item.hop = 1;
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

      // Long press picks junk up.
      if (gesture.type === 'press' && gesture.item.kind === 'junk' && performance.now() - gesture.time >= LONG_PRESS_MS) {
        startCarry(gesture.item, gesture.pointerId, gesture.x, gesture.y, gesture.touch);
      }

      const want = step();
      const wantKind: PartKind = want === 'wheels' ? 'wheel' : want;
      const pulse = 0.5 + 0.5 * Math.sin(clock * 6);
      for (const item of items) {
        const material = item.ring.material as THREE.MeshBasicMaterial;
        if (item.landed) {
          const wanted = item.kind === wantKind || (item.kind === 'seat' && want !== 'frame' && !selection()?.seat);
          material.opacity += ((item.stowed ? 0 : wanted ? 0.45 + 0.35 * pulse : 0.16) - material.opacity) * Math.min(1, dt * 10);
          item.ring.scale.setScalar(wanted && item.kind === wantKind ? 1 + 0.08 * pulse : 1);
        }
        if (item.hop > 0 && item.landed && !item.stowed) {
          item.hop = Math.max(0, item.hop - dt * 3.2);
          item.holder.position.y = item.home.y + Math.sin((1 - item.hop) * Math.PI) * 0.45;
        }
      }

      if (gesture.type === 'carry') {
        const { object, scale, snap } = gesture.carry;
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
