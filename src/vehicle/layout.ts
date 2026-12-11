/**
 * Where everything sits on a vehicle, worked out once from the parts. The
 * physics, the live visuals and the build-screen preview all read the same
 * layout, so they cannot disagree.
 *
 * All positions are in the frame's local space: origin at the frame's
 * centre, +Y up, +Z forward.
 */
import type { PartId } from '../core/contracts';
import { axleStats, frameStats, seatStats, wheelStats } from './catalogue';
import type { AxleStats, FrameStats, SeatStats, WheelStats } from './catalogue';

/** Height of the bump stop between frame and axle. */
const SPRING_SEAT = 0.02;

export interface WheelMount {
  /** 0 front-left, 1 front-right, 2 rear-left, 3 rear-right (left is -X, front is +Z). */
  index: number;
  wheelId: PartId;
  wheel: WheelStats;
  /** -1 left, +1 right. */
  side: number;
  /** Which axle it is on: 0 front, 1 rear. */
  axleIndex: number;
  /** How far the wheel can rise before the suspension bottoms out: spring travel plus tyre squash. */
  travel: number;
  /** Wheel centre with the suspension fully extended. */
  x: number;
  y: number;
  z: number;
}

export interface Layout {
  frameId: PartId;
  frame: FrameStats;
  axleId: PartId | null;
  axle: AxleStats | null;
  seatId: PartId | null;
  seat: SeatStats | null;
  /** Empty until both an axle and wheels are chosen. */
  wheels: WheelMount[];
  /** Height of the axle line with the suspension fully extended (the lowest wheel, if they differ). */
  axleY: number;
  /** Front and rear axle positions along the frame. */
  axleZ: [number, number];
  /** Tip-to-tip length of one axle. */
  axleLength: number;
  /** Centre of the seat. */
  seatPosition: [number, number, number];
}

export interface LayoutParts {
  frame: PartId;
  axle: PartId | null;
  /** The wheel type used at every corner that `wheelSet` does not name. */
  wheels: PartId | null;
  /**
   * A different wheel per corner, in mount order (see WheelMount.index):
   * [-X front, +X front, -X rear, +X rear]. Missing or empty entries fall
   * back to `wheels`; a corner with neither has no wheel yet.
   */
  wheelSet?: readonly (PartId | null | undefined)[] | null;
  seat: PartId | null;
}

export function layoutFor(parts: LayoutParts): Layout | null {
  const frame = frameStats(parts.frame);
  if (!frame) return null;
  const axle = parts.axle ? (axleStats(parts.axle) ?? null) : null;
  const seat = parts.seat ? (seatStats(parts.seat) ?? null) : null;
  const [hx, hy, hz] = frame.half;
  const axleRadius = axle?.radius ?? 0.03;
  // The frame rides above the axle on springs: the gap is the suspension travel.
  let axleY = -hy - axleRadius - SPRING_SEAT;
  const az = hz * (frame.axleAt ?? 0.75);
  const reach = axle?.reach ?? 0.1;
  if (axle) axleY -= axle.travel;

  const wheels: WheelMount[] = [];
  let widest = 0.05;
  if (axle) {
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
  }
  return {
    frameId: parts.frame,
    frame,
    axleId: axle ? parts.axle : null,
    axle,
    seatId: seat ? parts.seat : null,
    seat,
    wheels,
    axleY,
    axleZ: [az, -az],
    axleLength: (hx + reach + widest) * 2 + 0.04,
    seatPosition: [0, hy + (seat?.half[1] ?? 0), hz * (frame.seatAt ?? -0.2)],
  };
}
