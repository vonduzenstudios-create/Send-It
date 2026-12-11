/**
 * Solid surfaces that nothing snags on.
 *
 * Wherever two colliders meet flush, edge to edge, a thin wheel or a wreck
 * sliding on its roof can catch the hidden end face of the next one and stop
 * dead (a "ghost collision"). So a surface here is a row of plain boxes laid
 * like roof tiles, so that nothing travelling down the track ever meets an
 * end face:
 *
 *   - where the surface bends upward (a dip, the curve of a ramp) each box
 *     is pushed a little way under its neighbours, burying both end faces;
 *   - where it bends downward (a crest) each box overhangs the next one,
 *     which starts a little later and a centimetre or two lower.
 *
 * A dead-straight stretch is always ONE box, however long. (Plain boxes on
 * purpose: one big convex hull has no joins at all, but things resting on a
 * very large hull jitter and never come to rest.)
 *
 * Surfaces are described by a side view: `height(z)` sampled at the z values
 * given, in the space of the body they are attached to, `halfWidth` to each
 * side of x = 0. Between two samples the surface is a straight line.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface SurfaceOptions {
  halfWidth: number;
  friction: number;
  /** How far the solid reaches below the surface. */
  thickness?: number;
  /** The sample before the first one, if the surface carries on upstream (so the first box can meet it properly). */
  before?: number;
  /** The sample after the last one, if the surface carries on downstream. */
  after?: number;
}

/** How far a box reaches under its neighbour at an upward bend. */
const TUCK = 0.5;
/** How far a box drops onto the next one at a downward bend ... */
const STEP = 0.02;
/** ... and the least and most overhang used to get that drop. */
const OVERHANG: [number, number] = [0.2, 1.5];
const X_AXIS = new THREE.Vector3(1, 0, 0);

export function addSurface(world: RAPIER.World, body: RAPIER.RigidBody, zs: number[], height: (z: number) => number, options: SurfaceOptions): void {
  const { halfWidth, friction, thickness = 1, before, after } = options;
  /** Metres dropped per metre between two samples. */
  const grade = (a: number, b: number): number => (height(a) - height(b)) / (b - a);
  /** How far the joint between an upstream and a downstream piece shifts each piece's end: [upstream end, downstream start]. */
  const joint = (upstream: number, downstream: number): [number, number] => {
    const bend = downstream - upstream;
    if (bend <= 0) return [TUCK, -TUCK]; // bends upward (or not at all): tuck under each other
    const overhang = Math.min(OVERHANG[1], Math.max(OVERHANG[0], STEP / bend));
    return [overhang, overhang];
  };
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i]!;
    const b = zs[i + 1]!;
    const g = grade(a, b);
    const previous = i > 0 ? zs[i - 1] : before;
    const next = i + 2 < zs.length ? zs[i + 2] : after;
    const from = previous === undefined ? a : a + joint(grade(previous, a), g)[1];
    const to = next === undefined ? b : b + joint(g, grade(b, next))[0];
    if (to <= from) continue;
    // The box lies along the straight line through the two samples, from `from` to `to`.
    const ya = height(a) - g * (from - a);
    const yb = height(a) - g * (to - a);
    const tilt = new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.atan(g));
    const centre = new THREE.Vector3(0, -thickness / 2, 0).applyQuaternion(tilt).add(new THREE.Vector3(0, (ya + yb) / 2, (from + to) / 2));
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfWidth, thickness / 2, Math.hypot(to - from, ya - yb) / 2)
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation(tilt)
        .setFriction(friction)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
      body,
    );
  }
}

/** Evenly spaced samples from `from` to `to`, about `step` apart, ends included. */
export function samples(from: number, to: number, step: number): number[] {
  const count = Math.max(1, Math.ceil((to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}
