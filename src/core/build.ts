import type { Attachment, PartId, Vec3, VehicleBuild, WheelCorner, WheelSet } from './contracts';

const PART_ID = /^[a-z0-9-]+$/;

/**
 * Most pieces of junk one vehicle may carry. In play this is "as many as you
 * can stick on before the timer runs out"; the cap only protects the physics
 * and the leaderboard from absurd or hostile builds.
 */
export const MAX_ATTACHMENTS = 64;

/** Attachments must sit within this many metres of the frame's centre. */
const MAX_OFFSET = 10;

const isPartId = (value: unknown): value is PartId => typeof value === 'string' && PART_ID.test(value);
const isNumbers = (value: unknown, length: number, limit: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit);

function isAttachment(value: unknown): value is Attachment {
  if (typeof value !== 'object' || value === null) return false;
  const a = value as Record<string, unknown>;
  return isPartId(a.part) && isNumbers(a.position, 3, MAX_OFFSET) && isNumbers(a.rotation, 4, 1);
}

/** True if `value` has the shape of a VehicleBuild. Does not check the catalogue. */
export function isVehicleBuild(value: unknown): value is VehicleBuild {
  if (typeof value !== 'object' || value === null) return false;
  const b = value as Record<string, unknown>;
  return (
    b.v === 1 &&
    isPartId(b.frame) &&
    isPartId(b.axle) &&
    isPartId(b.wheels) &&
    (b.wheelSet === undefined || (Array.isArray(b.wheelSet) && b.wheelSet.length === 4 && b.wheelSet.every(isPartId) && b.wheelSet[0] === b.wheels)) &&
    (b.seat === null || isPartId(b.seat)) &&
    Array.isArray(b.attachments) &&
    b.attachments.length <= MAX_ATTACHMENTS &&
    b.attachments.every(isAttachment) &&
    typeof b.seed === 'number' &&
    Number.isInteger(b.seed) &&
    b.seed >= 0 &&
    b.seed <= 0xffffffff
  );
}

const quantise = (value: number): number => Math.round(value * 1000) / 1000 || 0; // "|| 0" turns -0 into 0
const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));

/** Builds an Attachment with its pose snapped to the stored precision. */
export function makeAttachment(
  part: PartId,
  position: Vec3,
  rotation: { x: number; y: number; z: number; w: number } = { x: 0, y: 0, z: 0, w: 1 },
): Attachment {
  const length = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w);
  if (!(length > 0)) rotation = { x: 0, y: 0, z: 0, w: 1 };
  const q = (n: number): number => quantise(clamp(n / (length || 1), 1));
  const p = (n: number): number => quantise(clamp(n, MAX_OFFSET));
  return {
    part,
    position: [p(position.x), p(position.y), p(position.z)],
    rotation: [q(rotation.x), q(rotation.y), q(rotation.z), q(rotation.w)],
  };
}

export function makeBuild(
  frame: PartId,
  axle: PartId,
  wheels: PartId,
  seat: PartId | null,
  seed: number,
  attachments: readonly Attachment[] = [],
  wheelSet?: readonly PartId[],
): VehicleBuild {
  // Four different corners only when they really differ, so plain builds keep their short form.
  const mixed = wheelSet?.length === 4 && wheelSet.some((id) => id !== wheelSet[0]);
  return {
    v: 1,
    frame,
    axle,
    wheels: mixed ? (wheelSet[0] as PartId) : wheels,
    ...(mixed ? { wheelSet: [...wheelSet] as WheelSet } : {}),
    seat,
    attachments: attachments.slice(0, MAX_ATTACHMENTS).map((a) => ({
      part: a.part,
      position: [...a.position],
      rotation: [...a.rotation],
    })),
    seed: seed >>> 0,
  };
}

/** The wheel type on one corner of a build (see WheelSet for the order). */
export const wheelAt = (build: Pick<VehicleBuild, 'wheels' | 'wheelSet'>, corner: WheelCorner): PartId => build.wheelSet?.[corner] ?? build.wheels;

/**
 * Compact text form, safe in a URL query value:
 *
 *   1.bed-frame.broom.pizza-pan.bucket.9f3a01c2.anvil:0,250,-400:0,0,0,1000;brick:...
 *
 * Fields are split by `.`; a missing seat or an empty attachment list is `_`.
 * Four different wheels are written `a~b~c~d` in the wheels field.
 * Each attachment is `part:x,y,z:qx,qy,qz,qw` with whole numbers (millimetres,
 * and thousandths for the quaternion), so no decimal points appear.
 */
export function encodeBuild(build: VehicleBuild): string {
  const ints = (values: readonly number[]): string => values.map((n) => Math.round(n * 1000)).join(',');
  const attachments = build.attachments.map((a) => `${a.part}:${ints(a.position)}:${ints(a.rotation)}`).join(';');
  return [build.v, build.frame, build.axle, build.wheelSet ? build.wheelSet.join('~') : build.wheels, build.seat ?? '_', build.seed.toString(16), attachments || '_'].join('.');
}

/** Reverse of encodeBuild. Returns null for anything malformed. */
export function decodeBuild(text: string): VehicleBuild | null {
  const fields = text.split('.');
  if (fields.length !== 7) return null;
  const [v, frame, axle, wheels, seat, seedHex, attachmentText] = fields as [string, string, string, string, string, string, string];
  if (v !== '1' || !/^[0-9a-f]{1,8}$/.test(seedHex)) return null;

  const attachments: Attachment[] = [];
  if (attachmentText !== '_') {
    for (const item of attachmentText.split(';')) {
      const [part, pos, rot, extra] = item.split(':');
      if (!part || !pos || !rot || extra !== undefined) return null;
      const numbers = (list: string): number[] | null =>
        /^-?\d+(,-?\d+)*$/.test(list) ? list.split(',').map((n) => parseInt(n, 10) / 1000 || 0) : null;
      const position = numbers(pos);
      const rotation = numbers(rot);
      if (position?.length !== 3 || rotation?.length !== 4) return null;
      attachments.push({ part, position: position as Attachment['position'], rotation: rotation as Attachment['rotation'] });
    }
  }
  const set = wheels.split('~');
  if (set.length !== 1 && set.length !== 4) return null;
  const build = {
    v: 1,
    frame,
    axle,
    wheels: set[0],
    ...(set.length === 4 ? { wheelSet: set } : {}),
    seat: seat === '_' ? null : seat,
    attachments,
    seed: parseInt(seedHex, 16),
  };
  return isVehicleBuild(build) ? build : null;
}
