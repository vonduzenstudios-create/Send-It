/**
 * Looks for parts and whole vehicles. Every part goes through
 * `ctx.assets.visual`, so it is the catalogue's model when there is one and
 * the code-drawn shape from draw.ts otherwise. Physics never reads any of this.
 */
import * as THREE from 'three';
import { disposeObject, fitModel } from '../core/assets';
import type { Assets } from '../core/assets';
import type { Attachment, PartId } from '../core/contracts';
import { axleStats, frameStats, junkStats, seatStats, wheelStats } from './catalogue';
import type { AxleStats, PartModel, WheelStats } from './catalogue';
import { drawAxle, drawBoxed, drawSpring, drawWheel } from './draw';
import type { Layout } from './layout';

type Half = readonly [number, number, number];

function boxedVisual(assets: Assets, id: PartId, half: Half, model?: PartModel): THREE.Group {
  return assets.visual(model?.name ?? null, () => drawBoxed(id, half), {
    size: [half[0] * 2, half[1] * 2, half[2] * 2],
    rotation: model?.rotation,
  });
}

export function wheelVisual(assets: Assets, id: PartId, wheel: WheelStats): THREE.Group {
  return assets.visual(wheel.model?.name ?? null, () => drawWheel(id, wheel), {
    size: [wheel.width, wheel.radius * 2, wheel.radius * 2],
    rotation: wheel.model?.rotation,
  });
}

export function axleVisual(assets: Assets, id: PartId, axle: AxleStats, length: number): THREE.Group {
  const model = axle.model;
  // `contain` models keep their shape (a hockey stick keeps its blade), sized by their length alone.
  const size: [number, number, number] = model?.fit === 'contain' ? [length, length, length] : [length, axle.radius * 2, axle.radius * 2];
  const options = { size, rotation: model?.rotation, fit: model?.fit };
  const shift = model?.shift;
  if (!model || !shift) return assets.visual(model?.name ?? null, () => drawAxle(id, axle, length), options);
  // Same swap as `assets.visual`, plus the shift, which must apply to the model and not to the drawn shape.
  const group = new THREE.Group();
  const drawn = drawAxle(id, axle, length);
  group.add(drawn);
  assets.loadModel(model.name).then(
    (loaded) => {
      group.remove(drawn);
      disposeObject(drawn);
      const fitted = fitModel(loaded, options);
      fitted.position.set(shift[0] * length, shift[1] * length, shift[2] * length);
      group.add(fitted);
    },
    () => {}, // no model: the drawn shape stays
  );
  return group;
}

/** One part on its own, at real size, centred. */
export function partVisual(assets: Assets, id: PartId): THREE.Object3D {
  const frame = frameStats(id);
  if (frame) return boxedVisual(assets, id, frame.half, frame.model);
  const wheel = wheelStats(id);
  if (wheel) return wheelVisual(assets, id, wheel);
  const axle = axleStats(id);
  if (axle) return axleVisual(assets, id, axle, 1.2);
  const seat = seatStats(id);
  if (seat) return boxedVisual(assets, id, seat.half);
  const junk = junkStats(id);
  if (junk) return boxedVisual(assets, id, junk.half, junk.model);
  return new THREE.Group();
}

/** Frame, seat and glued junk, in frame-local space. */
export function bodyVisual(assets: Assets, layout: Layout, attachments: readonly Attachment[]): THREE.Group {
  const group = new THREE.Group();
  const frame = boxedVisual(assets, layout.frameId, layout.frame.half, layout.frame.model);
  frame.name = 'frame';
  group.add(frame);
  if (layout.seat && layout.seatId) {
    const seat = boxedVisual(assets, layout.seatId, layout.seat.half);
    seat.name = 'seat';
    seat.position.fromArray(layout.seatPosition);
    group.add(seat);
  }
  for (const attachment of attachments) {
    const junk = junkStats(attachment.part);
    if (!junk) continue;
    const visual = boxedVisual(assets, attachment.part, junk.half, junk.model);
    visual.name = 'junk';
    visual.position.fromArray(attachment.position);
    visual.quaternion.fromArray(attachment.rotation).normalize();
    group.add(visual);
  }
  return group;
}

export interface RunningGear {
  /** Front and rear axle, children of the body group. Empty without an axle. */
  axles: THREE.Group[];
  /** One per entry of `layout.wheels`, in the same order. */
  wheels: THREE.Group[];
  /** The coil spring above each wheel, in the same order as `wheels`. */
  springs: THREE.Object3D[];
}

/** Adds axles, springs and wheels to a body group, at rest (suspension extended). */
export function addRunningGear(assets: Assets, group: THREE.Group, layout: Layout): RunningGear {
  const gear: RunningGear = { axles: [], wheels: [], springs: [] };
  if (layout.axle && layout.axleId) {
    for (const z of layout.axleZ) {
      const axle = axleVisual(assets, layout.axleId, layout.axle, layout.axleLength);
      axle.name = 'axle';
      axle.position.set(0, layout.axleY, z);
      group.add(axle);
      gear.axles.push(axle);
    }
  }
  for (const mount of layout.wheels) {
    // The outer group is placed and leant by the suspension; the inner one spins.
    const wheel = new THREE.Group();
    wheel.name = 'wheel';
    const spinner = wheelVisual(assets, mount.wheelId, mount.wheel);
    // Mirror the left-hand wheels so any hub detail faces outwards.
    if (mount.side < 0) spinner.rotation.y = Math.PI;
    const spin = new THREE.Group();
    spin.add(spinner);
    wheel.add(spin);
    wheel.position.set(mount.x, mount.y, mount.z);
    group.add(wheel);
    gear.wheels.push(wheel);

    // A coil spring between the underside of the frame and the axle, drawn one metre tall and stretched to fit.
    const spring = drawSpring();
    spring.name = 'spring';
    spring.position.set(mount.side * Math.max(0.05, layout.frame.half[0] - 0.07), -layout.frame.half[1], mount.z);
    group.add(spring);
    gear.springs.push(spring);
  }
  poseRunningGear(gear, layout, [0, 0, 0, 0]);
  return gear;
}

/**
 * Moves axles and springs to match the wheels. `lifts` is how far each corner's
 * wheel is pushed up from full extension, by mount index.
 */
export function poseRunningGear(gear: RunningGear, layout: Layout, lifts: readonly number[]): void {
  const axleRadius = layout.axle?.radius ?? 0.03;
  gear.axles.forEach((axle, axleIndex) => {
    // A solid axle: it sits on the line between its two wheel centres, so it tilts when one side rises.
    let left: number | null = null;
    let right: number | null = null;
    let leftX = -1;
    let rightX = 1;
    for (const mount of layout.wheels) {
      if (mount.axleIndex !== axleIndex) continue;
      const y = mount.y + (lifts[mount.index] ?? 0);
      if (mount.side < 0) [left, leftX] = [y, mount.x];
      else [right, rightX] = [y, mount.x];
    }
    const yLeft = left ?? right ?? layout.axleY;
    const yRight = right ?? left ?? layout.axleY;
    const slope = (yRight - yLeft) / (rightX - leftX);
    axle.position.y = yLeft + slope * (0 - leftX);
    axle.rotation.z = Math.atan(slope);
    layout.wheels.forEach((mount, i) => {
      if (mount.axleIndex !== axleIndex) return;
      const spring = gear.springs[i];
      if (!spring) return;
      const axleTop = yLeft + slope * (spring.position.x - leftX) + axleRadius;
      spring.scale.y = Math.max(0.01, spring.position.y - axleTop);
    });
  });
}
