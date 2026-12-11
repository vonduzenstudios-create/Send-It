import type { Attachment, PartId, SideMount, Vec3, VehicleBuild, WheelCorner, WheelSet } from './contracts';

const PART_ID = /^[a-z0-9-]+$/;

/**
 * Most pieces of junk one vehicle may carry. In play this is "as many as you
 * can stick on before the timer runs out"; the cap only protects the physics
 * and the leaderboard from absurd or hostile builds.
 */
export const MAX_ATTACHMENTS = 64;

/** Most wheels beyond the four corners, and most side planks. Safety limits, like MAX_ATTACHMENTS. */
export const MAX_EXTRA_WHEELS = 12;
export const MAX_WINGS = 8;

/** Attachments must sit within this many metres of the frame's centre. */
const MAX_OFFSET = 10;

const isPartId = (value: unknown): value is PartId => typeof value === 'string' && PART_ID.test(value);
const isNumbers = (value: unknown, length: number, limit: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit);

/** An attachment at `index` in its list: `on`, if present, must name an earlier one. */
function isAttachment(value: unknown, index: number): value is Attachment {
  if (typeof value !== 'object' || value === null) return false;
  const a = value as Record<string, unknown>;
  return (
    isPartId(a.part) &&
    isNumbers(a.position, 3, MAX_OFFSET) &&
    isNumbers(a.rotation, 4, 1) &&
    (a.on === undefined || (typeof a.on === 'number' && Number.isInteger(a.on) && a.on >= 0 && a.on < index))
  );
}

function isSideMount(value: unknown): value is SideMount {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return isPartId(m.part) && (m.side === -1 || m.side === 1) && typeof m.z === 'number' && Number.isFinite(m.z) && Math.abs(m.z) <= MAX_OFFSET;
}
/** Absent, or a non-empty list of side mounts no longer than `limit`. */
const isSideMounts = (value: unknown, limit: number): boolean =>
  value === undefined || (Array.isArray(value) && value.length > 0 && value.length <= limit && value.every(isSideMount));

/** A side mount with its position snapped to the stored precision (millimetres). */
export function makeSideMount(part: PartId, side: number, z: number): SideMount {
  return { part, side: side < 0 ? -1 : 1, z: quantise(clamp(Number.isFinite(z) ? z : 0, MAX_OFFSET)) };
}

/** True if `value` has the shape of a VehicleBuild. Does not check the catalogue. */
export function isVehicleBuild(value: unknown): value is VehicleBuild {
  if (typeof value !== 'object' || value === null) return false;
  const b = value as Record<string, unknown>;
  return (
    b.v === 1 &&
    isPartId(b.frame) &&
    (b.axle === undefined || isPartId(b.axle)) &&
    isPartId(b.wheels) &&
    (b.wheelSet === undefined || (Array.isArray(b.wheelSet) && b.wheelSet.length === 4 && b.wheelSet.every(isPartId) && b.wheelSet[0] === b.wheels)) &&
    isSideMounts(b.extraWheels, MAX_EXTRA_WHEELS) &&
    isSideMounts(b.wings, MAX_WINGS) &&
    Array.isArray(b.attachments) &&
    b.attachments.length <= MAX_ATTACHMENTS &&
    b.attachments.every((a, i) => isAttachment(a, i)) &&
    typeof b.seed === 'number' &&
    Number.isInteger(b.seed) &&
    b.seed >= 0 &&
    b.seed <= 0xffffffff &&
    (b.rider === undefined || isPartId(b.rider))
  );
}

const quantise = (value: number): number => Math.round(value * 1000) / 1000 || 0; // "|| 0" turns -0 into 0
const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));

/**
 * Builds an Attachment with its pose snapped to the stored precision. `on` is the index of
 * the attachment it is glued onto, if it is stacked on one rather than on the frame.
 */
export function makeAttachment(
  part: PartId,
  position: Vec3,
  rotation: { x: number; y: number; z: number; w: number } = { x: 0, y: 0, z: 0, w: 1 },
  on?: number,
): Attachment {
  const length = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w);
  if (!(length > 0)) rotation = { x: 0, y: 0, z: 0, w: 1 };
  const q = (n: number): number => quantise(clamp(n / (length || 1), 1));
  const p = (n: number): number => quantise(clamp(n, MAX_OFFSET));
  return {
    part,
    position: [p(position.x), p(position.y), p(position.z)],
    rotation: [q(rotation.x), q(rotation.y), q(rotation.z), q(rotation.w)],
    ...(on !== undefined && Number.isInteger(on) && on >= 0 ? { on } : {}),
  };
}

/** A new build. It has no axle: only builds saved before axles were removed carry one (see VehicleBuild.axle). */
export function makeBuild(
  frame: PartId,
  wheels: PartId,
  seed: number,
  attachments: readonly Attachment[] = [],
  wheelSet?: readonly PartId[],
  extras: { extraWheels?: readonly SideMount[]; wings?: readonly SideMount[]; rider?: string } = {},
): VehicleBuild {
  const mounts = (list: readonly SideMount[] | undefined, limit: number): SideMount[] =>
    (list ?? []).slice(0, limit).map((m) => makeSideMount(m.part, m.side, m.z));
  const extraWheels = mounts(extras.extraWheels, MAX_EXTRA_WHEELS);
  const wings = mounts(extras.wings, MAX_WINGS);
  // Four different corners only when they really differ, so plain builds keep their short form.
  const mixed = wheelSet?.length === 4 && wheelSet.some((id) => id !== wheelSet[0]);
  return {
    v: 1,
    frame,
    wheels: mixed ? (wheelSet[0] as PartId) : wheels,
    ...(mixed ? { wheelSet: [...wheelSet] as WheelSet } : {}),
    // Only present when used, so plain builds keep their short form.
    ...(extraWheels.length ? { extraWheels } : {}),
    ...(wings.length ? { wings } : {}),
    attachments: attachments.slice(0, MAX_ATTACHMENTS).map((a, i) => ({
      part: a.part,
      position: [...a.position],
      rotation: [...a.rotation],
      // Only a link back to an earlier piece is kept; anything else falls to the frame.
      ...(a.on !== undefined && Number.isInteger(a.on) && a.on >= 0 && a.on < i ? { on: a.on } : {}),
    })),
    seed: seed >>> 0,
    // Only present when picked, so random-rider builds keep their short form.
    ...(extras.rider && isPartId(extras.rider) ? { rider: extras.rider } : {}),
  };
}

/** The wheel type on one corner of a build (see WheelSet for the order). */
export const wheelAt = (build: Pick<VehicleBuild, 'wheels' | 'wheelSet'>, corner: WheelCorner): PartId => build.wheelSet?.[corner] ?? build.wheels;

/**
 * Compact text form, safe in a URL query value:
 *
 *   1.bed-frame._.pizza-pan._.9f3a01c2.anvil:0,250,-400:0,0,0,1000;brick:...
 *
 * Fields are split by `.`; an empty attachment list is `_`. The third field is
 * `_` too: it names the axle in builds saved before axles were removed (see
 * VehicleBuild.axle), and those still read and keep it. The fifth field is
 * the rider, written `~id` (`~punk`), or `_` for a random one. It used to name
 * a seat, before seats were removed: a seat id there (no `~`) is ignored, so
 * old links and stored codes still read.
 * Four different wheels are written `a~b~c~d` in the wheels field.
 * Each attachment is `part:x,y,z:qx,qy,qz,qw` with whole numbers (millimetres,
 * and thousandths for the quaternion), so no decimal points appear. One glued onto
 * an earlier attachment rather than the frame ends `:n`, the index of that one.
 *
 * A build with extra wheels or wings has two more fields on the end, extra
 * wheels then wings, each `_` or a list of `part:side:z` split by `;`, with
 * side `l` (-X) or `r` (+X) and z in millimetres: `pizza-pan:l:-250;bike-tire:r:0`.
 */
export function encodeBuild(build: VehicleBuild): string {
  const ints = (values: readonly number[]): string => values.map((n) => Math.round(n * 1000)).join(',');
  const attachments = build.attachments.map((a) => `${a.part}:${ints(a.position)}:${ints(a.rotation)}${a.on !== undefined ? `:${a.on}` : ''}`).join(';');
  const fields = [build.v, build.frame, build.axle ?? '_', build.wheelSet ? build.wheelSet.join('~') : build.wheels, build.rider ? `~${build.rider}` : '_', build.seed.toString(16), attachments || '_'];
  if (build.extraWheels?.length || build.wings?.length) {
    const mounts = (list: readonly SideMount[] | undefined): string =>
      list?.length ? list.map((m) => `${m.part}:${m.side < 0 ? 'l' : 'r'}:${Math.round(m.z * 1000)}`).join(';') : '_';
    fields.push(mounts(build.extraWheels), mounts(build.wings));
  }
  return fields.join('.');
}

function decodeSideMounts(text: string): SideMount[] | null {
  const list: SideMount[] = [];
  for (const item of text.split(';')) {
    const [part, side, z, extra] = item.split(':');
    if (!part || (side !== 'l' && side !== 'r') || !z || !/^-?\d+$/.test(z) || extra !== undefined) return null;
    list.push({ part, side: side === 'l' ? -1 : 1, z: parseInt(z, 10) / 1000 || 0 });
  }
  return list;
}

/** Reverse of encodeBuild. Returns null for anything malformed. */
export function decodeBuild(text: string): VehicleBuild | null {
  const fields = text.split('.');
  if (fields.length !== 7 && fields.length !== 9) return null;
  const [v, frame, axle, wheels, riderText, seedHex, attachmentText] = fields as [string, string, string, string, string, string, string];
  const sides: { extraWheels?: SideMount[]; wings?: SideMount[] } = {};
  if (fields.length === 9) {
    for (const [key, text] of [['extraWheels', fields[7]!], ['wings', fields[8]!]] as const) {
      if (text === '_') continue;
      const list = decodeSideMounts(text);
      if (!list) return null;
      sides[key] = list;
    }
    // Only one way to write each build: the two fields appear only when one of them is used.
    if (!sides.extraWheels && !sides.wings) return null;
  }
  if (v !== '1' || !/^[0-9a-f]{1,8}$/.test(seedHex)) return null;

  const attachments: Attachment[] = [];
  if (attachmentText !== '_') {
    for (const item of attachmentText.split(';')) {
      const [part, pos, rot, on, extra] = item.split(':');
      if (!part || !pos || !rot || extra !== undefined || (on !== undefined && !/^\d{1,2}$/.test(on))) return null;
      const numbers = (list: string): number[] | null =>
        /^-?\d+(,-?\d+)*$/.test(list) ? list.split(',').map((n) => parseInt(n, 10) / 1000 || 0) : null;
      const position = numbers(pos);
      const rotation = numbers(rot);
      if (position?.length !== 3 || rotation?.length !== 4) return null;
      attachments.push({
        part,
        position: position as Attachment['position'],
        rotation: rotation as Attachment['rotation'],
        ...(on !== undefined ? { on: parseInt(on, 10) } : {}),
      });
    }
  }
  const set = wheels.split('~');
  if (set.length !== 1 && set.length !== 4) return null;
  const build = {
    v: 1,
    frame,
    ...(axle !== '_' ? { axle } : {}),
    wheels: set[0],
    ...(set.length === 4 ? { wheelSet: set } : {}),
    ...sides,
    attachments,
    seed: parseInt(seedHex, 16),
    ...(riderText.startsWith('~') ? { rider: riderText.slice(1) } : {}),
  };
  return isVehicleBuild(build) ? build : null;
}
