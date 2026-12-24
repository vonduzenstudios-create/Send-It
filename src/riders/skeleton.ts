/**
 * The skeleton every built rider hangs on: the Quaternius character skeleton
 * (minus the fingers), so the shared moves in `clips.glb` fit, with cartoon
 * proportions. A few extra bones carry the face and whatever is loose on top
 * or on the back; face.ts moves those.
 */
import * as THREE from 'three';

/** Name, parent, position (cm-scaled metres) and rotation in the bind pose, both relative to the parent. */
const BONES: ReadonlyArray<[string, string | null, [number, number, number], [number, number, number, number]]> = [
  ['Root', null, [0, -0.0723, 0], [0.7071, 0, 0, 0.7071]],
  ['Body', 'Root', [0.0005, 0.8654, -0.0456], [0, 0, 0, 1]],
  ['Hips', 'Body', [-0.0008, 0.0287, 0.0331], [-0.0694, 0, 0, 0.9976]],
  ['Abdomen', 'Hips', [0, 0.1061, 0], [0.0478, 0, 0, 0.9989]],
  ['Torso', 'Abdomen', [0, 0.162, 0], [0.0275, 0, 0, 0.9996]],
  ['Chest', 'Torso', [0, 0.2163, 0], [0.0036, 0, 0, 1]],
  ['Neck', 'Chest', [0, 0.1333, 0], [-0.0095, 0, 0, 1]],
  ['Head', 'Neck', [0, 0.0767, 0], [0, -0.0003, 0, 1]],
  ['Shoulder.L', 'Chest', [0.0987, 0.0183, 0.0228], [0.4562, 0.8402, 0.1069, -0.2729]],
  ['UpperArm.L', 'Shoulder.L', [0, 0.0656, 0], [-0.2693, 0.4532, 0.1203, 0.8412]],
  ['LowerArm.L', 'UpperArm.L', [0, 0.1819, 0], [-0.0004, -0.0049, -0.0731, 0.9973]],
  ['Wrist.L', 'LowerArm.L', [0, 0.2353, 0], [0.0105, 0.0212, 0.0393, 0.9989]],
  ['Shoulder.R', 'Chest', [-0.0981, 0.0183, 0.0228], [-0.4562, 0.8402, 0.1069, 0.2729]],
  ['UpperArm.R', 'Shoulder.R', [0, 0.0656, 0], [-0.2693, -0.4532, -0.1203, 0.8412]],
  ['LowerArm.R', 'UpperArm.R', [0, 0.1819, 0], [-0.0004, 0.0049, 0.0731, 0.9973]],
  ['Wrist.R', 'LowerArm.R', [0, 0.2353, 0], [0.0105, -0.0212, -0.0393, 0.9989]],
  ['UpperLeg.L', 'Body', [0.1201, 0.0987, 0.0184], [0.7063, -0.0346, -0.7063, 0.0346]],
  ['LowerLeg.L', 'UpperLeg.L', [0, 0.433, 0], [0.0521, 0.7052, -0.0521, 0.7052]],
  ['UpperLeg.R', 'Body', [-0.121, 0.0987, 0.0184], [0.7063, 0.0346, 0.7063, 0.0346]],
  ['LowerLeg.R', 'UpperLeg.R', [0, 0.433, 0], [0.0521, -0.7052, 0.0521, 0.7052]],
  ['Foot.L', 'Root', [0.1206, 0.0228, -0.0102], [0.7052, 0, 0, 0.709]],
  ['Foot.R', 'Root', [-0.1206, 0.0228, -0.0102], [0.7052, 0, 0, 0.709]],
];

/** Multipliers on the realistic skeleton. */
export interface Proportions {
  /** Leg length. The clips' foot paths shrink with it. */
  legs: number;
  /** Distance between the legs. */
  stance: number;
  /** Hips to neck. */
  trunk: number;
  arms: number;
  shoulders: number;
}

export const CARTOON: Proportions = { legs: 0.6, stance: 0.95, trunk: 0.84, arms: 0.95, shoulders: 1.08 };

/** The skeleton as it comes, for models that bring their own body. */
export const REALISTIC: Proportions = { legs: 1, stance: 1, trunk: 1, arms: 1, shoulders: 1 };

/** The armature's own space is in centimetres and Z up, as the Quaternius files have it. */
const ARMATURE_TURN = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);

function stretch(name: string, p: Proportions): [number, number, number] {
  if (name.startsWith('Foot')) return [p.stance, p.legs, p.legs];
  if (name.startsWith('UpperLeg')) return [p.stance, p.legs, p.legs];
  if (name === 'Body' || name === 'Hips' || name.startsWith('LowerLeg')) return [p.legs, p.legs, p.legs];
  if (name.startsWith('Shoulder')) return [p.shoulders, p.trunk, 1];
  if (name.startsWith('UpperArm')) return [p.shoulders, p.shoulders, p.shoulders];
  if (name.startsWith('LowerArm') || name.startsWith('Wrist')) return [p.arms, p.arms, p.arms];
  if (name === 'Root') return [1, 1, 1];
  return [p.trunk, p.trunk, p.trunk];
}

export class Skeleton {
  /** Y up, facing +Z, metres, soles at 0. */
  readonly model = new THREE.Group();
  readonly armature = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  private readonly index = new Map<string, number>();

  constructor(readonly proportions: Proportions) {
    this.model.name = 'RootNode';
    this.armature.name = 'CharacterArmature';
    this.armature.quaternion.copy(ARMATURE_TURN);
    this.armature.scale.setScalar(100);
    this.model.add(this.armature);
    for (const [name, parent, t, q] of BONES) {
      const s = stretch(name, proportions);
      const bone = this.add(name, parent);
      bone.position.set(t[0] * s[0], t[1] * s[1], t[2] * s[2]).multiplyScalar(0.01);
      bone.quaternion.set(...q).normalize();
    }
    this.model.updateMatrixWorld(true);
  }

  private add(name: string, parent: string | null): THREE.Bone {
    const bone = new THREE.Bone();
    // The same name GLTFLoader gives it (no dots), which is what the clips' tracks look for.
    bone.name = THREE.PropertyBinding.sanitizeNodeName(name);
    (parent ? this.bone(parent) : this.armature).add(bone);
    this.index.set(name, this.bones.length);
    this.bones.push(bone);
    return bone;
  }

  indexOf(name: string): number {
    const i = this.index.get(name);
    if (i === undefined) throw new Error(`no bone "${name}"`);
    return i;
  }

  bone(name: string): THREE.Bone {
    return this.bones[this.indexOf(name)]!;
  }

  /** A joint's place in the bind pose, in the model's space. */
  at(name: string): THREE.Vector3 {
    return new THREE.Vector3().setFromMatrixPosition(this.bone(name).matrixWorld);
  }

  /** An extra bone at a point in the model's space, its axes lined up with the model's (X left, Y up, Z ahead). */
  extra(name: string, parent: string, point: THREE.Vector3): void {
    const bone = this.add(name, parent);
    const world = new THREE.Matrix4().compose(point, new THREE.Quaternion(), new THREE.Vector3(100, 100, 100));
    const local = this.bone(parent).matrixWorld.clone().invert().multiply(world);
    local.decompose(bone.position, bone.quaternion, new THREE.Vector3());
    bone.updateMatrixWorld(true);
  }

  /** Hangs a mesh, sculpted in the model's space, on the bones. */
  wear(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
    const toArmature = this.armature.matrixWorld.clone().invert();
    geometry.applyMatrix4(toArmature);
    const inverses = this.bones.map((bone) => toArmature.clone().multiply(bone.matrixWorld).invert());
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.quaternion.copy(this.armature.quaternion);
    mesh.scale.copy(this.armature.scale);
    this.model.add(mesh);
    this.model.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones, inverses), new THREE.Matrix4());
    return mesh;
  }
}

/**
 * Fits a clip to a skeleton: limb lengths stay the character's own, and the
 * paths of the hips and feet shrink with the legs. Tracks for bones it does
 * not have (fingers) are dropped.
 */
export function fitClip(clip: THREE.AnimationClip, model: THREE.Object3D, p: Proportions): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
    if (!model.getObjectByName(nodeName)) continue;
    if (propertyName === 'quaternion') tracks.push(track);
    if (propertyName !== 'position' || !/^(Body|Foot[LR])$/.test(nodeName)) continue;
    const across = nodeName === 'Body' ? p.legs : p.stance;
    const scaled = track.clone();
    scaled.values = track.values.map((v, i) => v * (i % 3 === 0 ? across : p.legs));
    tracks.push(scaled);
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}
