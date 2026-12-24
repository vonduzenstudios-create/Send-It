/**
 * Finds the bones of a character model and gives the pose code what it needs
 * to bend them. Written for the Quaternius character rigs (Hips, Abdomen,
 * Torso, Chest, Neck, Head, UpperArm.L, LowerLeg.R and so on); a model without
 * those bones cannot be posed and rides along stiff.
 */
import * as THREE from 'three';
import { Face } from './face';

const REQUIRED = [
  'hips', 'abdomen', 'torso', 'chest', 'neck', 'head',
  'upperArmL', 'lowerArmL', 'wristL', 'upperArmR', 'lowerArmR', 'wristR',
  'upperLegL', 'lowerLegL', 'upperLegR', 'lowerLegR',
] as const;
type BoneKey = (typeof REQUIRED)[number];

export interface Limb {
  upper: THREE.Object3D;
  lower: THREE.Object3D;
  /** The wrist, or the bottom of the shin. */
  end: THREE.Object3D | null;
  /** -1 or +1: which side of the body it is on (the model's own X). */
  side: number;
}

export interface Leg extends Limb {
  /** Feet are loose bones on this rig: they are carried along with the shin by hand. */
  foot: THREE.Object3D | null;
  /** Foot relative to the shin in the bind pose. */
  footOnShin: THREE.Matrix4;
  /** Shin length when there is no end bone to measure to. */
  shin: number;
}

export interface Rig {
  /** The model. Y up, facing +Z, feet near the origin, in its own units. */
  model: THREE.Object3D;
  bones: Record<BoneKey, THREE.Object3D>;
  arms: [Limb, Limb];
  legs: [Leg, Leg];
  /** Model units from the soles to the top of the head. */
  height: number;
  /** Hip joint position in the model's space, bind pose. */
  hips: THREE.Vector3;
  /** Hips to the line between the shoulders. */
  torso: number;
  /** Shoulder to wrist with the arm straight. */
  arm: number;
  /** Hip to ankle with the leg straight. */
  leg: number;
  /** Half the distance between the shoulders. */
  shoulder: number;
  /** Half-size of the body at its widest, across and front to back, or 0 when the model does not say. */
  girth: readonly [across: number, deep: number];
  /** Eyes, mouth and loose bits, on models that have bones for them. */
  face: Face;
  /** Puts every bone back in the bind pose. Call before posing a frame. */
  reset(): void;
}

const key = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const position = (object: THREE.Object3D): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(object.matrixWorld);

/** Returns null (with the reason) when the model has no skeleton we recognise. */
export function createRig(model: THREE.Object3D): Rig | string {
  model.updateMatrixWorld(true);
  const byName = new Map<string, THREE.Object3D>();
  const bindWorld = new Map<THREE.Object3D, THREE.Matrix4>();
  model.traverse((node) => {
    if (!byName.has(key(node.name))) byName.set(key(node.name), node);
    const mesh = node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    // A posed limb leaves the box the mesh was culled by.
    mesh.frustumCulled = false;
    mesh.skeleton.bones.forEach((bone, i) => {
      const inverse = mesh.skeleton.boneInverses[i];
      if (inverse && !bindWorld.has(bone)) bindWorld.set(bone, inverse.clone().invert());
    });
  });

  const bones = {} as Record<BoneKey, THREE.Object3D>;
  for (const name of REQUIRED) {
    const bone = byName.get(key(name));
    if (!bone) return `no "${name}" bone`;
    bones[name] = bone;
  }

  // The file's resting pose can be a frame of some animation. The pose the mesh was skinned in is the one to start from.
  const local = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  model.traverse((node) => {
    const world = bindWorld.get(node);
    if (!world || !node.parent) return;
    // Bind matrices are in the armature's own space, so a bone hanging straight off the armature takes its as is.
    const parent = bindWorld.get(node.parent);
    if (parent) local.copy(parent).invert().multiply(world);
    else local.copy(world);
    local.decompose(node.position, node.quaternion, scale);
  });
  model.updateMatrixWorld(true);

  // Hands made into fists, for good: curl each finger joint towards the palm (palms face down in the bind pose).
  const worldQ = new THREE.Quaternion();
  const curls: Array<[THREE.Object3D, THREE.Quaternion]> = [];
  for (const wrist of [bones.wristL, bones.wristR]) {
    wrist.traverse((bone) => {
      const child = bone.children[0];
      const finger = /index|middle|ring|pinky|thumb/.exec(key(bone.name));
      if (bone === wrist || !child || !finger) return;
      const along = position(child).sub(position(bone));
      const axis = along.cross(new THREE.Vector3(0, -1, 0));
      if (axis.lengthSq() < 1e-12) return;
      bone.getWorldQuaternion(worldQ);
      axis.normalize().applyQuaternion(worldQ.invert());
      curls.push([bone, new THREE.Quaternion().setFromAxisAngle(axis, finger[0] === 'thumb' ? 0.5 : 1.15)]);
    });
  }
  for (const [bone, curl] of curls) bone.quaternion.multiply(curl);
  model.updateMatrixWorld(true);

  const saved: Array<[THREE.Object3D, THREE.Vector3, THREE.Quaternion]> = [];
  for (const bone of bindWorld.keys()) saved.push([bone, bone.position.clone(), bone.quaternion.clone()]);

  const hips = position(bones.hips);
  const shoulderL = position(bones.upperArmL);
  const shoulderR = position(bones.upperArmR);
  const limb = (upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D | null): Limb => ({
    upper, lower, end, side: Math.sign(position(upper).x) || 1,
  });
  const leg = (suffix: 'L' | 'R'): Leg => {
    const upper = bones[`upperLeg${suffix}`];
    const lower = bones[`lowerLeg${suffix}`];
    const foot = byName.get(key(`foot${suffix}`)) ?? null;
    const end = byName.get(key(`lowerLeg${suffix}end`)) ?? (foot && lower.children.includes(foot) ? foot : null);
    const footOnShin = new THREE.Matrix4();
    if (foot) footOnShin.copy(lower.matrixWorld).invert().multiply(foot.matrixWorld);
    const knee = position(lower);
    // Without an end bone, the ankle is roughly where the foot bone is, or a thigh's length down.
    const shin = end ? position(end).distanceTo(knee) : foot ? Math.abs(knee.y - position(foot).y) * 0.9 : position(upper).distanceTo(knee);
    return { ...limb(upper, lower, end), foot: foot && !lower.children.includes(foot) ? foot : null, footOnShin, shin };
  };
  const arms: [Limb, Limb] = [limb(bones.upperArmL, bones.lowerArmL, bones.wristL), limb(bones.upperArmR, bones.lowerArmR, bones.wristR)];
  const legs: [Leg, Leg] = [leg('L'), leg('R')];

  const top = byName.get(key('headEnd')) ?? bones.head;
  let lowest = Infinity;
  for (const one of legs) lowest = Math.min(lowest, one.foot ? position(one.foot).y : position(one.lower).y - one.shin);
  const crown = position(top).y + (top === bones.head ? position(bones.head).distanceTo(position(bones.neck)) * 2 : 0);
  const kneeL = position(legs[0].lower);
  const elbowL = position(bones.lowerArmL);

  return {
    model,
    bones,
    arms,
    legs,
    height: Math.max(1e-6, crown - Math.min(lowest, 0)),
    hips,
    torso: shoulderL.clone().add(shoulderR).multiplyScalar(0.5).distanceTo(hips),
    arm: shoulderL.distanceTo(elbowL) + elbowL.distanceTo(position(bones.wristL)),
    leg: position(legs[0].upper).distanceTo(kneeL) + legs[0].shin,
    shoulder: shoulderL.distanceTo(shoulderR) / 2,
    girth: Array.isArray(model.userData.girth) ? (model.userData.girth as [number, number]) : [0, 0],
    face: new Face(model),
    reset() {
      for (const [bone, p, q] of saved) {
        bone.position.copy(p);
        bone.quaternion.copy(q);
      }
    },
  };
}

// ---------------------------------------------------------------- bending bones

const _p = new THREE.Vector3();
const _cur = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _s = new THREE.Vector3();

/** Turns a bone by `turn`, given in the space the whole rig is being posed in. */
function turnBone(bone: THREE.Object3D, turn: THREE.Quaternion): void {
  if (bone.parent) bone.parent.matrixWorld.decompose(_p, _pq, _s);
  else _pq.identity();
  // local' = parent^-1 * turn * parent * local
  bone.quaternion.premultiply(_pq).premultiply(turn).premultiply(_pq.invert());
  bone.updateWorldMatrix(false, true);
}

/** Swings a bone so the line from it to `tip` (a point that moves with it) lies along `direction` (unit). */
export function aimBone(bone: THREE.Object3D, tip: THREE.Vector3, direction: THREE.Vector3): void {
  _p.setFromMatrixPosition(bone.matrixWorld);
  _cur.copy(tip).sub(_p);
  if (_cur.lengthSq() < 1e-12) return;
  _dq.setFromUnitVectors(_cur.normalize(), direction);
  turnBone(bone, _dq);
}

/** Turns a bone about an axis (unit) by an angle in radians. */
export function twistBone(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (angle === 0) return;
  _dq.setFromAxisAngle(axis, angle);
  turnBone(bone, _dq);
}

const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();

/**
 * The middle joint (elbow, knee) of a two-bone chain from `from` reaching for
 * `to`, bending towards `pole`. Writes it to `out`.
 */
export function middleJoint(from: THREE.Vector3, to: THREE.Vector3, upper: number, lower: number, pole: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  _dir.copy(to).sub(from);
  const far = Math.min(Math.max(_dir.length(), Math.abs(upper - lower) + 1e-4), upper + lower - 1e-4);
  if (_dir.lengthSq() < 1e-12) _dir.set(0, -1, 0);
  _dir.normalize();
  const along = (upper * upper - lower * lower + far * far) / (2 * far);
  const out2 = Math.sqrt(Math.max(0, upper * upper - along * along));
  _perp.copy(pole).addScaledVector(_dir, -pole.dot(_dir));
  if (_perp.lengthSq() < 1e-10) _perp.set(_dir.y, _dir.z, _dir.x).addScaledVector(_dir, -(_dir.x * _dir.y + _dir.y * _dir.z + _dir.z * _dir.x));
  _perp.normalize();
  return out.copy(from).addScaledVector(_dir, along).addScaledVector(_perp, out2);
}
