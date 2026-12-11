/**
 * Solid surfaces that nothing snags on.
 *
 * Wherever two colliders meet edge to edge, a thin wheel or a wreck sliding
 * on its roof can catch the hidden end face of the next one and stop dead
 * (a "ghost collision"). So surfaces here are never laid as flush pieces:
 *
 *   - anything that bulges upward (a straight, a crest) is ONE convex shape,
 *     however long, with no joins at all;
 *   - anything that sags (a dip, the curve of a ramp) is a row of boxes, each
 *     pushed a little way under its neighbours, so every end face is buried.
 *
 * Shapes are described by a side view: `height(z)` sampled at the z values
 * given, in the space of the body they are attached to, `halfWidth` to each
 * side of x = 0.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface SurfaceOptions {
  halfWidth: number;
  friction: number;
  /** How far the solid reaches below the surface. */
  thickness?: number;
  /** Continue past the first / last sample, tucked under whatever comes next. Default true. */
  tuckStart?: boolean;
  tuckEnd?: boolean;
}

/** How far a piece reaches under its neighbour. */
const TUCK = 0.5;
const X_AXIS = new THREE.Vector3(1, 0, 0);

const finish = (desc: RAPIER.ColliderDesc, friction: number): RAPIER.ColliderDesc =>
  desc.setFriction(friction).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);

/** A surface that never curves upward along its length (straight, or a crest): one convex solid. */
export function addCrest(world: RAPIER.World, body: RAPIER.RigidBody, zs: number[], height: (z: number) => number, options: SurfaceOptions): void {
  const { halfWidth, friction, thickness = 1, tuckStart = true, tuckEnd = true } = options;
  const side: Array<[number, number]> = zs.map((z) => [z, height(z)]);
  // Continue the end slopes in a straight line; under a dip that line is below the surface.
  const extend = (a: [number, number], b: [number, number]): [number, number] => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [b[0] + ((b[0] - a[0]) / length) * TUCK, b[1] + ((b[1] - a[1]) / length) * TUCK];
  };
  if (tuckStart) side.unshift(extend(side[1]!, side[0]!));
  if (tuckEnd) side.push(extend(side[side.length - 2]!, side[side.length - 1]!));
  const first = side[0]!;
  const last = side[side.length - 1]!;
  side.push([last[0], last[1] - thickness], [first[0], first[1] - thickness]);
  const points: number[] = [];
  for (const [z, y] of side) points.push(-halfWidth, y, z, halfWidth, y, z);
  const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(points));
  if (desc) world.createCollider(finish(desc, friction), body);
}

/** A surface that never curves downward along its length (a dip, a ramp): overlapping boxes. */
export function addDip(world: RAPIER.World, body: RAPIER.RigidBody, zs: number[], height: (z: number) => number, options: SurfaceOptions): void {
  const { halfWidth, friction, thickness = 1, tuckStart = true, tuckEnd = true } = options;
  for (let i = 0; i + 1 < zs.length; i++) {
    const za = zs[i]!;
    const zb = zs[i + 1]!;
    const ya = height(za);
    const yb = height(zb);
    const before = i > 0 || tuckStart ? TUCK : 0;
    const after = i + 2 < zs.length || tuckEnd ? TUCK : 0;
    const length = Math.hypot(zb - za, yb - ya);
    const tilt = new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.atan2(ya - yb, zb - za));
    // Centre of the box: middle of the (lengthened) chord, half a thickness under it.
    const centre = new THREE.Vector3(0, -thickness / 2, (after - before) / 2).applyQuaternion(tilt).add(new THREE.Vector3(0, (ya + yb) / 2, (za + zb) / 2));
    world.createCollider(
      finish(RAPIER.ColliderDesc.cuboid(halfWidth, thickness / 2, (length + before + after) / 2), friction)
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation(tilt),
      body,
    );
  }
}

/** Evenly spaced samples from `from` to `to`, about `step` apart, ends included. */
export function samples(from: number, to: number, step: number): number[] {
  const count = Math.max(1, Math.ceil((to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}
