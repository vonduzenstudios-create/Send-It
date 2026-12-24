/**
 * Brings a built rider's face to life: blinking, eyes that go wide with tiny
 * pupils, brows that shoot up, and a smile that turns into a scream when the
 * ride gets bad. Also wobbles whatever is loose on the head and back. Does
 * nothing for a model without these bones (a dropped-in `.glb`).
 */
import * as THREE from 'three';

const NAMES = ['Topper', 'Pack', 'Brows', 'Mouth', 'Scream', 'EyeL', 'EyeR', 'PupilL', 'PupilR', 'LidL', 'LidR'] as const;
type FaceBone = (typeof NAMES)[number];

export interface Feeling {
  /** 0 calm .. 1 terrified. */
  panic: number;
  /** 0..1: how hard the last bump was. */
  jolt?: number;
}

const X = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const SMALL = 1e-3;

export class Face {
  private readonly bones = new Map<FaceBone, { bone: THREE.Object3D; position: THREE.Vector3; turn: THREE.Quaternion }>();
  private readonly lid: number;
  private clock = 0;
  private nextBlink = 1.5;
  private blink = 0;
  /** Follows panic, quickly up and slowly down, so the mouth does not flicker. */
  private fear = 0;
  // What is loose swings like a weight on a spring.
  private swing = 0;
  private swingSpeed = 0;

  constructor(model: THREE.Object3D) {
    this.lid = typeof model.userData.lid === 'number' ? model.userData.lid : 0.25;
    for (const name of NAMES) {
      const bone = model.getObjectByName(name);
      if (bone) this.bones.set(name, { bone, position: bone.position.clone(), turn: bone.quaternion.clone() });
    }
  }

  private scale(name: FaceBone, x: number, y = x, z = x): void {
    this.bones.get(name)?.bone.scale.set(Math.max(SMALL, x), Math.max(SMALL, y), Math.max(SMALL, z));
  }

  private turn(name: FaceBone, turn: THREE.Quaternion): void {
    const part = this.bones.get(name);
    part?.bone.quaternion.copy(part.turn).multiply(turn);
  }

  /** Call after the bones have been reset or animated, before the matrices are worked out. */
  update(dt: number, { panic, jolt = 0 }: Feeling): void {
    if (!this.bones.size) return;
    this.clock += dt;
    this.fear += (panic - this.fear) * (1 - Math.exp(-dt * (panic > this.fear ? 14 : 3)));
    const fear = this.fear;

    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink = 1;
      // Uneven, and hardly ever when there is something to stare at.
      this.nextBlink = 1.6 + 2.2 * Math.abs(Math.sin(this.clock * 7.3)) + 3 * fear;
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const shut = Math.sin(Math.PI * this.blink);
    // Pole up covers the top half of the eye; back shows all of it, ahead shuts it.
    const rest = THREE.MathUtils.lerp(-0.5, 0.35, this.lid);
    const roll = Math.PI * THREE.MathUtils.lerp(THREE.MathUtils.lerp(rest, -0.5, fear), 0.42, shut);
    _q.setFromAxisAngle(X, roll);
    this.turn('LidL', _q);
    this.turn('LidR', _q);

    const wide = 1 + 0.22 * fear;
    const pupil = 1 - 0.5 * fear;
    for (const side of ['L', 'R'] as const) {
      this.scale(`Eye${side}`, 1 + 0.1 * fear, wide, 1);
      this.scale(`Pupil${side}`, pupil, pupil, 1);
    }
    const brows = this.bones.get('Brows');
    if (brows) brows.bone.position.copy(brows.position).add(_up.set(0, 0.0007 * fear, 0).applyQuaternion(brows.turn));

    const open = THREE.MathUtils.smoothstep(fear, 0.18, 0.5);
    this.scale('Mouth', 1 - open, 1 - open, 1 - open);
    this.scale('Scream', open * 0.95, open * (0.75 + 0.35 * fear + 0.08 * Math.sin(this.clock * 31) * fear), open);

    this.swingSpeed += (-140 * this.swing - 7 * this.swingSpeed + 60 * jolt + 26 * fear * Math.sin(this.clock * 17)) * Math.min(dt, 1 / 30);
    this.swing = THREE.MathUtils.clamp(this.swing + this.swingSpeed * Math.min(dt, 1 / 30), -0.5, 0.5);
    const idle = 0.02 * Math.sin(this.clock * 2.3);
    this.turn('Topper', _q.setFromEuler(_e.set(-this.swing * 0.7 + idle, 0, this.swing * 0.35 * Math.sin(this.clock * 9))));
    this.turn('Pack', _q.setFromEuler(_e.set(this.swing * 0.5, 0, this.swing * 0.4 * Math.sin(this.clock * 7) + idle)));
  }
}

const _up = new THREE.Vector3();
