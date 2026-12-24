/**
 * Looks for parts and whole vehicles. Every part goes through
 * `ctx.assets.visual`, so it is the catalogue's model when there is one and
 * the code-drawn shape (art/ and junk-art.ts) otherwise. Physics never reads any of this.
 */
import * as THREE from 'three';
import { disposeObject, fitModel } from '../core/assets';
import type { Assets } from '../core/assets';
import type { Attachment, PartId } from '../core/contracts';
import { block, rod, sculpt } from '../core/sculpt';
import { frameStats, junkStats, wheelStats, wingStats } from './catalogue';
import type { AxleStats, JunkStats, PartModel, WheelStats, WingStats } from './catalogue';
import { drawBeam, drawBody, drawSpring, drawStub, drawWheel } from './art';
import { drawJunk, drawStickAxle, drawStickJunk } from './junk-art';
import type { Layout } from './layout';

type Half = readonly [number, number, number];

/** What a part nobody has drawn yet looks like: a loud box, so it gets noticed. */
const drawBoxed = (half: Half): THREE.Mesh => sculpt([block(half[0] * 2, half[1] * 2, half[2] * 2, 0xff00ff)]);

function boxedVisual(assets: Assets, id: PartId, half: Half, model?: PartModel): THREE.Group {
  return assets.visual(model?.name ?? null, () => drawBody(id, half) ?? drawBoxed(half), {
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

/** A piece of junk, centred on its box and filling it. The old axles are drawn as the sticks they are. */
export function junkVisual(assets: Assets, id: PartId, junk: JunkStats): THREE.Group {
  const draw = (): THREE.Mesh =>
    (junk.rod === undefined ? drawJunk(id, junk.half) : drawStickJunk(id, junk.half, junk.rod)) ?? drawBoxed(junk.half);
  return assets.visual(junk.model?.name ?? null, draw, {
    size: [junk.half[0] * 2, junk.half[1] * 2, junk.half[2] * 2],
    rotation: junk.model?.rotation,
    fit: junk.model?.fit,
  });
}

/** An old build's axle: the household stick it was, or a plain steel bar. */
const drawAxle = (id: PartId, axle: AxleStats, length: number): THREE.Mesh =>
  drawStickAxle(id, length, axle.radius) ?? sculpt([rod(axle.radius, axle.radius, length, 0x9aa3af).turn(0, 0, Math.PI / 2)]);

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

/** A wing lying flat, its span along X with the tip at +X. */
export function wingVisual(assets: Assets, id: PartId, wing: WingStats): THREE.Group {
  return boxedVisual(assets, id, [wing.span / 2, wing.thickness / 2, wing.chord / 2], wing.model);
}

/** One part on its own, at real size, centred. */
export function partVisual(assets: Assets, id: PartId): THREE.Object3D {
  const frame = frameStats(id);
  if (frame) return boxedVisual(assets, id, frame.half, frame.model);
  const wheel = wheelStats(id);
  if (wheel) return wheelVisual(assets, id, wheel);
  const junk = junkStats(id);
  if (junk) return junkVisual(assets, id, junk);
  const wing = wingStats(id);
  if (wing) return wingVisual(assets, id, wing);
  return new THREE.Group();
}

/** Frame, glued junk and wings, in frame-local space. */
export function bodyVisual(assets: Assets, layout: Layout, attachments: readonly Attachment[]): THREE.Group {
  const group = new THREE.Group();
  const frame = boxedVisual(assets, layout.frameId, layout.frame.half, layout.frame.model);
  frame.name = 'frame';
  group.add(frame);
  for (const attachment of attachments) {
    const junk = junkStats(attachment.part);
    if (!junk) continue;
    const visual = junkVisual(assets, attachment.part, junk);
    visual.name = 'junk';
    visual.position.fromArray(attachment.position);
    visual.quaternion.fromArray(attachment.rotation).normalize();
    group.add(visual);
  }
  for (const mount of layout.wings) {
    const board = wingVisual(assets, mount.wingId, mount.wing);
    // Drawn with its tip at +X: turn the left-hand ones round so the tip points out.
    if (mount.side < 0) board.rotation.y = Math.PI;
    const visual = new THREE.Group();
    visual.name = 'wing';
    visual.add(board);
    visual.position.fromArray(mount.position);
    visual.rotation.z = mount.roll;
    group.add(visual);
  }
  return group;
}

export interface RunningGear {
  /** An old build's front and rear axle, children of the body group. Empty for new builds. */
  axles: THREE.Group[];
  /** One per entry of `layout.wheels`, in the same order. */
  wheels: THREE.Group[];
  /** The coil spring above each wheel, in the same order as `wheels`. */
  springs: THREE.Object3D[];
  /** The stub each wheel sits on, in the same order as `wheels`; null for an old build's corner wheels, which sit on its axles. */
  stubs: (THREE.Object3D | null)[];
}

/** Adds axles, springs and wheels to a body group, at rest (suspension extended). */
export function addRunningGear(assets: Assets, group: THREE.Group, layout: Layout): RunningGear {
  const gear: RunningGear = { axles: [], wheels: [], springs: [], stubs: [] };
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

    // What the spring is bolted to: half a steel cross-member, meeting the other side's in the middle.
    const beam = drawBeam(Math.abs(spring.position.x));
    beam.name = 'beam';
    beam.position.set(spring.position.x / 2, -layout.frame.half[1] + 0.004, mount.z);
    if (mount.side < 0) beam.rotation.y = Math.PI;
    group.add(beam);

    // Each wheel has its own short stub, from under the frame out to the wheel: a piece of an
    // old build's axle for its extra wheels, plain steel on every new vehicle.
    let stub: THREE.Object3D | null = null;
    if (mount.axleIndex < 0 || !layout.axleId) {
      const inner = Math.max(0, layout.frame.half[0] - 0.15);
      const outer = Math.abs(mount.x) + mount.wheel.width / 2 + 0.02;
      stub = layout.axleId ? axleVisual(assets, layout.axleId, layout.axle, outer - inner) : new THREE.Group().add(drawStub(outer - inner, layout.axle.radius));
      stub.name = 'axle';
      stub.position.set((mount.side * (inner + outer)) / 2, mount.y, mount.z);
      if (mount.side < 0) stub.rotation.y = Math.PI;
      group.add(stub);
    }
    gear.stubs.push(stub);
  }
  poseRunningGear(gear, layout, []);
  return gear;
}

/**
 * Moves axles and springs to match the wheels. `lifts` is how far each corner's
 * wheel is pushed up from full extension, by mount index.
 */
export function poseRunningGear(gear: RunningGear, layout: Layout, lifts: readonly number[]): void {
  const axleRadius = layout.axle.radius;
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
  // Wheels on their own stubs: each simply rides up and down with its own wheel.
  layout.wheels.forEach((mount, i) => {
    if (mount.axleIndex >= 0 && gear.axles.length) return;
    const y = mount.y + (lifts[mount.index] ?? 0);
    const stub = gear.stubs[i];
    if (stub) stub.position.y = y;
    const spring = gear.springs[i];
    if (spring) spring.scale.y = Math.max(0.01, spring.position.y - (y + axleRadius));
  });
}
