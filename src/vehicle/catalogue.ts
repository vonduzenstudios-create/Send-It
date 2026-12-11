import type { VisualOptions } from '../core/assets';
import type { JunkDump, PartCatalogue, PartId, PartInfo, PartKind } from '../core/contracts';

/**
 * PLACEHOLDER catalogue. The vehicle area replaces this with the real six
 * frames, axles, six wheel types, the funny seats and the glue-on junk.
 *
 * Stats live here, next to the public PartInfo, and are never exported
 * outside src/vehicle: players learn them by testing.
 */
/** Optional model for a part's looks. Leave it out and the part is drawn by code. Physics ignores it. */
export interface PartModel {
  name: string;
  rotation?: VisualOptions['rotation'];
}

export interface FrameStats {
  model?: PartModel;
  /** Half extents in metres: x across, y up, z along. */
  half: [number, number, number];
  mass: number;
  color: number;
}
export interface AxleStats {
  model?: PartModel;
  /** How far each wheel sits out from the side of the frame, in metres. */
  reach: number;
  /** Mass of one axle. */
  mass: number;
  /** Hinge friction: how quickly the wheels spin down. */
  drag: number;
  color: number;
}
export interface WheelStats {
  model?: PartModel;
  radius: number;
  width: number;
  mass: number;
  friction: number;
  bounce: number;
  color: number;
}
export interface SeatStats {
  mass: number;
  color: number;
}
export interface JunkStats {
  model?: PartModel;
  /** Half extents in metres. */
  half: [number, number, number];
  mass: number;
  color: number;
}

type Part<K extends PartKind, S> = PartInfo & { kind: K; stats: S };

export const FRAMES: ReadonlyArray<Part<'frame', FrameStats>> = [
  { id: 'cardboard-box', kind: 'frame', name: 'Cardboard Box', stats: { half: [0.5, 0.3, 0.7], mass: 8, color: 0xc9a06a, model: { name: 'frames/cardboard-box' } } },
  { id: 'fridge', kind: 'frame', name: 'Refrigerator', stats: { half: [0.45, 0.4, 1.0], mass: 60, color: 0xe8eef2, model: { name: 'frames/fridge', rotation: [Math.PI / 2, 0, 0] } } },
  { id: 'twin-bed-frame', kind: 'frame', name: 'Twin Bed Frame', stats: { half: [0.55, 0.15, 1.1], mass: 25, color: 0x8a5a3c, model: { name: 'frames/bed-single' } } },
];

export const AXLES: ReadonlyArray<Part<'axle', AxleStats>> = [
  { id: 'rolling-pin', kind: 'axle', name: 'Rolling Pin', stats: { reach: 0.04, mass: 1.2, drag: 0.1, color: 0xd9b382, model: { name: 'axles/rolling-pin' } } },
  { id: 'broom', kind: 'axle', name: 'Broom', stats: { reach: 0.3, mass: 0.8, drag: 0.2, color: 0xc2a15a } },
  { id: 'hockey-stick', kind: 'axle', name: 'Hockey Stick', stats: { reach: 0.2, mass: 0.6, drag: 0.15, color: 0x2e4057 } },
  { id: 'baseball-bat', kind: 'axle', name: 'Baseball Bat', stats: { reach: 0.16, mass: 0.9, drag: 0.12, color: 0xb5651d } },
  { id: 'pool-noodle', kind: 'axle', name: 'Pool Noodle', stats: { reach: 0.12, mass: 0.2, drag: 0.35, color: 0x39d98a } },
];

export const WHEELS: ReadonlyArray<Part<'wheel', WheelStats>> = [
  { id: 'bike-tire', kind: 'wheel', name: 'Bike Tire', stats: { radius: 0.34, width: 0.06, mass: 1.5, friction: 1.1, bounce: 0.3, color: 0x2b2b2b, model: { name: 'kenney-toy-car-kit/wheel-large' } } },
  { id: 'pizza-pan', kind: 'wheel', name: 'Pizza Pan', stats: { radius: 0.22, width: 0.03, mass: 0.8, friction: 0.5, bounce: 0.1, color: 0xb8bcc4 } },
  { id: 'toilet-seat', kind: 'wheel', name: 'Toilet Seat', stats: { radius: 0.24, width: 0.08, mass: 2.0, friction: 0.7, bounce: 0.15, color: 0xf6f3ea } },
];

export const SEATS: ReadonlyArray<Part<'seat', SeatStats>> = [
  { id: 'lawn-chair', kind: 'seat', name: 'Lawn Chair', stats: { mass: 3, color: 0x3fa7d6 } },
  { id: 'bucket', kind: 'seat', name: 'Upturned Bucket', stats: { mass: 1, color: 0xe4572e } },
];

export const JUNK: ReadonlyArray<Part<'junk', JunkStats>> = [
  { id: 'anvil', kind: 'junk', name: 'Anvil', stats: { half: [0.15, 0.12, 0.25], mass: 40, color: 0x4a4e57 } },
  { id: 'bowling-ball', kind: 'junk', name: 'Bowling Ball', stats: { half: [0.11, 0.11, 0.11], mass: 7, color: 0x6a2c91 } },
  { id: 'cinder-block', kind: 'junk', name: 'Cinder Block', stats: { half: [0.1, 0.1, 0.2], mass: 14, color: 0x9a9a94 } },
  { id: 'traffic-cone', kind: 'junk', name: 'Traffic Cone', stats: { half: [0.14, 0.25, 0.14], mass: 2, color: 0xff7a1a, model: { name: 'kenney-toy-car-kit/item-cone' } } },
];

const ALL: ReadonlyArray<PartInfo> = [...FRAMES, ...AXLES, ...WHEELS, ...SEATS, ...JUNK];
const BY_ID = new Map<PartId, PartInfo>(ALL.map((part) => [part.id, part]));
const publicInfo = ({ id, kind, name }: PartInfo): PartInfo => ({ id, kind, name });

export const frameStats = (id: PartId): FrameStats | undefined => FRAMES.find((p) => p.id === id)?.stats;
export const axleStats = (id: PartId): AxleStats | undefined => AXLES.find((p) => p.id === id)?.stats;
export const wheelStats = (id: PartId): WheelStats | undefined => WHEELS.find((p) => p.id === id)?.stats;
export const junkStats = (id: PartId): JunkStats | undefined => JUNK.find((p) => p.id === id)?.stats;
export const seatStats = (id: PartId): SeatStats | undefined => SEATS.find((p) => p.id === id)?.stats;

/** How many of each kind land in the pile. */
const DUMP_SIZE = { frames: 6, axles: 5, wheels: 6, seats: 3, junk: 8 };

export const catalogue: PartCatalogue = {
  parts: (kind) => ALL.filter((part) => part.kind === kind).map(publicInfo),
  get: (id) => {
    const part = BY_ID.get(id);
    return part && publicInfo(part);
  },
  dump(rng): JunkDump {
    const take = (kind: PartKind, count: number, label: string): PartId[] =>
      rng
        .fork(label)
        .shuffle(ALL.filter((part) => part.kind === kind))
        .slice(0, count)
        .map((part) => part.id);
    return {
      frames: take('frame', DUMP_SIZE.frames, 'frames'),
      axles: take('axle', DUMP_SIZE.axles, 'axles'),
      wheels: take('wheel', DUMP_SIZE.wheels, 'wheels'),
      seats: take('seat', DUMP_SIZE.seats, 'seats'),
      junk: take('junk', DUMP_SIZE.junk, 'junk'),
    };
  },
  isValid: (build) =>
    build.v === 1 &&
    BY_ID.get(build.frame)?.kind === 'frame' &&
    BY_ID.get(build.axle)?.kind === 'axle' &&
    BY_ID.get(build.wheels)?.kind === 'wheel' &&
    (build.wheelSet === undefined || build.wheelSet.every((id) => BY_ID.get(id)?.kind === 'wheel')) &&
    (build.seat === null || BY_ID.get(build.seat)?.kind === 'seat') &&
    build.attachments.every((a) => BY_ID.get(a.part)?.kind === 'junk'),
};
