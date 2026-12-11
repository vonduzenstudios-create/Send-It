/**
 * Where everything sits on a vehicle, worked out once from the parts. The
 * physics, the live visuals and the build-screen preview all read the same
 * layout, so they cannot disagree.
 *
 * All positions are in the frame's local space: origin at the frame's
 * centre, +Y up, +Z forward.
 */
import type { PartId, SideMount } from '../core/contracts';
import { BOLTED_ON, axleStats, frameStats, wheelStats, wingStats } from './catalogue';
import type { AxleStats, FrameStats, WheelStats, WingStats } from './catalogue';

/** Height of the bump stop between frame and wheel stub. */
const SPRING_SEAT = 0.02;
/** Gap between wheels stacked side by side on one stub. */
const DUALLY_GAP = 0.015;
/** Wings tilt up a little towards the tip, so they clear the wheels and look the part. Radians. */
const WING_DIHEDRAL = 0.14;
/** How far a wing's root is let into the side of the frame. */
const WING_ROOT = 0.04;
/** Wings fixed at the same spot stack upwards, biplane fashion, this far apart. */
const WING_STACK = 0.2;

export interface WheelMount {
  /** 0 front-left, 1 front-right, 2 rear-left, 3 rear-right (left is -X, front is +Z); 4 and up are extra wheels, in build order. */
  index: number;
  wheelId: PartId;
  wheel: WheelStats;
  /** -1 left, +1 right. */
  side: number;
  /** Which end it is on: 0 front, 1 rear, or -1 for an extra wheel. (An old build's solid axle joins each end's pair.) */
  axleIndex: number;
  /** How far the wheel can rise before the suspension bottoms out: spring travel plus tyre squash. */
  travel: number;
  /** Wheel centre with the suspension fully extended. */
  x: number;
  y: number;
  z: number;
}

export interface WingMount {
  wingId: PartId;
  wing: WingStats;
  side: number;
  /** Centre of the board. */
  position: [number, number, number];
  /** Turn around Z that tilts the tip up. */
  roll: number;
  /** Half extents of the board in its own space: x along the span, y through it, z along the vehicle. */
  half: [number, number, number];
}

export interface Layout {
  frameId: PartId;
  frame: FrameStats;
  /** The solid axle an old build hangs its wheels from (see VehicleBuild.axle); null for every new build. */
  axleId: PartId | null;
  /** What the wheels hang from: the old build's axle, or the bolted-on stubs every new vehicle has. */
  axle: AxleStats;
  /** Corner wheels first, then extra ones. Only the wheels chosen so far. */
  wheels: WheelMount[];
  wings: WingMount[];
  /** Height of the wheel centres with the suspension fully extended (the lowest wheel, if they differ). */
  axleY: number;
  /** Front and rear wheel positions along the frame. */
  axleZ: [number, number];
  /** Tip-to-tip length of an old build's axle. */
  axleLength: number;
}

export interface LayoutParts {
  frame: PartId;
  /** Old builds only (see VehicleBuild.axle). */
  axle?: PartId | null;
  /** The wheel type used at every corner that `wheelSet` does not name. */
  wheels: PartId | null;
  /**
   * A different wheel per corner, in mount order (see WheelMount.index):
   * [-X front, +X front, -X rear, +X rear]. Missing or empty entries fall
   * back to `wheels`; a corner with neither has no wheel yet.
   */
  wheelSet?: readonly (PartId | null | undefined)[] | null;
  /** Wheels beyond the four corners. */
  extraWheels?: readonly SideMount[] | null;
  wings?: readonly SideMount[] | null;
}

export function layoutFor(parts: LayoutParts): Layout | null {
  const frame = frameStats(parts.frame);
  if (!frame) return null;
  const legacy = parts.axle ? (axleStats(parts.axle) ?? null) : null;
  const axle = legacy ?? BOLTED_ON;
  const [hx, hy, hz] = frame.half;
  const axleRadius = axle.radius;
  // The frame rides above the wheels on springs: the gap is the suspension travel.
  let axleY = -hy - axleRadius - SPRING_SEAT - axle.travel;
  const az = hz * (frame.axleAt ?? 0.75);
  const reach = axle.reach;

  const wheels: WheelMount[] = [];
  let widest = 0.05;
  {
    for (let index = 0; index < 4; index++) {
      const wheelId = parts.wheelSet?.[index] || parts.wheels;
      const wheel = wheelId ? wheelStats(wheelId) : undefined;
      if (!wheelId || !wheel) continue;
      const side = index % 2 === 0 ? -1 : 1;
      const axleIndex = index < 2 ? 0 : 1;
      widest = Math.max(widest, wheel.width);
      const travel = axle.travel + wheel.squish;
      const y = -hy - axleRadius - SPRING_SEAT - travel;
      axleY = Math.min(axleY, y);
      wheels.push({ index, wheelId, wheel, side, axleIndex, travel, x: side * (hx + reach + wheel.width / 2), y, z: axleIndex === 0 ? az : -az });
    }
    // Extra wheels: anywhere along either side, each on its own stub. One that
    // would run into a wheel already there goes outboard of it instead, like a lorry's twin wheels.
    (parts.extraWheels ?? []).forEach((extra, i) => {
      const wheel = wheelStats(extra.part);
      if (!wheel) return;
      const side = extra.side < 0 ? -1 : 1;
      const z = Math.min(hz, Math.max(-hz, extra.z));
      let inner = hx + reach;
      for (const other of wheels) {
        if (other.side !== side || Math.abs(other.z - z) >= other.wheel.radius + wheel.radius + 0.01) continue;
        inner = Math.max(inner, Math.abs(other.x) + other.wheel.width / 2 + DUALLY_GAP);
      }
      const travel = axle.travel + wheel.squish;
      const y = -hy - axleRadius - SPRING_SEAT - travel;
      wheels.push({ index: 4 + i, wheelId: extra.part, wheel, side, axleIndex: -1, travel, x: side * (inner + wheel.width / 2), y, z });
    });
  }

  const wings: WingMount[] = [];
  for (const mount of parts.wings ?? []) {
    const wing = wingStats(mount.part);
    if (!wing) continue;
    const side = mount.side < 0 ? -1 : 1;
    const half: [number, number, number] = [wing.span / 2, wing.thickness / 2, wing.chord / 2];
    const room = Math.max(0, hz - half[2]);
    const z = Math.min(room, Math.max(-room, mount.z));
    // One on top of another where they would overlap.
    const below = wings.filter((other) => other.side === side && Math.abs(other.position[2] - z) < other.half[2] + half[2]).length;
    const out = hx - WING_ROOT + half[0] * Math.cos(WING_DIHEDRAL);
    const up = hy * (frame.wingAt ?? 1) - half[1] + half[0] * Math.sin(WING_DIHEDRAL) + below * WING_STACK;
    wings.push({ wingId: mount.part, wing, side, position: [side * out, up, z], roll: side * WING_DIHEDRAL, half });
  }
  return {
    frameId: parts.frame,
    frame,
    axleId: legacy ? parts.axle! : null,
    axle,
    wheels,
    wings,
    axleY,
    axleZ: [az, -az],
    axleLength: (hx + reach + widest) * 2 + 0.04,
  };
}
