/**
 * Looks for parts and whole vehicles. Every part goes through
 * `ctx.assets.visual`, so it is the catalogue's model when there is one and
 * the code-drawn shape from draw.ts otherwise. Physics never reads any of this.
 */
import * as THREE from 'three';
import type { Assets } from '../core/assets';
import type { Attachment, PartId } from '../core/contracts';
import { axleStats, frameStats, junkStats, seatStats, wheelStats } from './catalogue';
import type { AxleStats, PartModel, WheelStats } from './catalogue';
import { drawAxle, drawBoxed, drawWheel } from './draw';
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
  return assets.visual(axle.model?.name ?? null, () => drawAxle(id, axle, length), {
    size: [length, axle.radius * 2, axle.radius * 2],
    rotation: axle.model?.rotation,
  });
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
}

/** Adds axles and wheels to a body group, at rest (suspension extended). */
export function addRunningGear(assets: Assets, group: THREE.Group, layout: Layout): RunningGear {
  const gear: RunningGear = { axles: [], wheels: [] };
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
  }
  return gear;
}
