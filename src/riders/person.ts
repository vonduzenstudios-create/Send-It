/**
 * The basic cartoon person, big head on a small body, that every character in
 * people.ts is made from. A `Look` sets the body shape, clothes and face; its
 * `dress` then adds whatever makes the character: hats, hair, bags, wings.
 */
import * as THREE from 'three';
import { ball, box, chain, cyl, dome, Sculptor } from './sculpt';
import type { Paint, Ring, Vec } from './sculpt';
import { CARTOON, Skeleton } from './skeleton';
import type { Proportions } from './skeleton';

type Pair = readonly [across: number, deep: number];

export interface Look {
  skin: number;
  proportions?: Partial<Proportions>;
  /** Half-sizes of the body at the chest, belly and hips, in metres. */
  body: { chest: Pair; belly: Pair; hips: Pair; square?: number };
  /** Colours. A function gets a point on the body: metres, in the model's space. */
  top: Paint;
  bottom: Paint;
  /** Size of the stripes or checks in the paints above, in metres, for clean edges. */
  grain?: number;
  /** Where the sleeve ends (0 shoulder, 1 wrist), and how thick the arm is. */
  sleeve: { to: number; paint?: Paint; cuff?: number; arm?: number };
  hands?: number;
  /** Where the trouser leg ends (0 hip, 1 ankle), its half-width at the thigh and at the cuff. */
  legs: { to?: number; thigh?: number; cuff?: number; paint?: Paint; sock?: number };
  shoes: { paint: number; sole?: number; big?: number; tall?: number };
  head: { across: number; tall: number; deep: number; jaw?: number; square?: number; paint?: Paint };
  /** Eye radius, half the gap between them, resting eyelid (0 wide open .. 1 shut), and how angry the lids are tilted. */
  eyes?: { size?: number; gap?: number; lid?: number; tilt?: number; pupil?: number; iris?: number; lidPaint?: number; oddSize?: number };
  /** Tilt: positive is angry, negative is worried. */
  brows?: { paint: number; tilt?: number; thick?: number; wide?: number };
  nose?: { paint?: number; size?: number; long?: number };
  /** `hidden` is behind a moustache or beard until they scream. */
  mouth?: 'smile' | 'grin' | 'worry' | 'hidden' | 'none';
  ears?: boolean;
  dress?(s: Sculptor, k: Kit): void;
}

/** Where things are on this person, in the model's space, for `dress` to hang things on. */
export interface Kit {
  /** A point relative to the middle of the head. */
  head(x: number, y: number, z: number): Vec;
  /** A point relative to the chest joint, at body depth 0. */
  chest(x: number, y: number, z: number): Vec;
  joint(name: string): THREE.Vector3;
  /** Half-sizes of the head. */
  size: { across: number; tall: number; deep: number };
  /** Heights of the body's landmarks. */
  y: { crotch: number; hips: number; belly: number; chest: number; neck: number; crown: number };
  eye: { size: number; gap: number; y: number; z: number };
}

/** How much bigger than life the heads are drawn. */
const HEAD = 1.1;

/** Heights of the body's sections as fractions from crotch to neck. */
const SECTION = { hips: 0.16, belly: 0.42, chest: 0.72, shoulder: 0.9 } as const;

export function sculptPerson(look: Look): THREE.Group {
  const proportions = { ...CARTOON, ...look.proportions };
  const bones = new Skeleton(proportions);
  const at = (name: string): THREE.Vector3 => bones.at(name);
  const across = look.head.across * HEAD;
  const tall = look.head.tall * HEAD;
  const deep = look.head.deep * HEAD;
  const neck = at('Neck');
  const hipJoint = at('UpperLeg.L');
  const mid = new THREE.Vector3(0, neck.y + 0.02 + tall, neck.z + 0.025);
  const crotch = hipJoint.y - 0.085;
  const span = neck.y - crotch;
  const y = {
    crotch,
    hips: crotch + span * SECTION.hips,
    belly: crotch + span * SECTION.belly,
    chest: crotch + span * SECTION.chest,
    neck: neck.y,
    crown: mid.y + tall,
  };
  const eyes = { size: 0.075, gap: 0.095, lid: 0.25, tilt: 0, pupil: 0.45, iris: 0x15131a, ...look.eyes };
  eyes.size *= HEAD;
  eyes.gap *= HEAD;
  const eye = { size: eyes.size, gap: eyes.gap, y: mid.y + 0.02, z: mid.z + deep * 0.93 - eyes.size * 0.55 };

  // Bones for the face and for loose things on the head and back. Everything hung on them is optional.
  const mouthAt = new THREE.Vector3(0, mid.y - tall * 0.5, mid.z + deep * 0.9);
  bones.extra('Topper', 'Head', new THREE.Vector3(0, y.crown - 0.06, mid.z));
  bones.extra('Pack', 'Chest', new THREE.Vector3(0, y.chest + 0.08, at('Chest').z - look.body.chest[1]));
  bones.extra('Brows', 'Head', new THREE.Vector3(0, eye.y + eye.size, eye.z));
  bones.extra('Mouth', 'Head', mouthAt);
  bones.extra('Scream', 'Head', mouthAt);
  for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
    const centre = new THREE.Vector3(side * eye.gap, eye.y, eye.z);
    bones.extra(`Eye.${suffix}`, 'Head', centre);
    bones.extra(`Pupil.${suffix}`, `Eye.${suffix}`, centre.clone().add(new THREE.Vector3(0, 0, eye.size * 0.9)));
    bones.extra(`Lid.${suffix}`, 'Head', centre);
  }
  // The top of the skeleton is the crown, hats not counted: it is what the roster's heights measure.
  bones.extra('HeadEnd', 'Head', new THREE.Vector3(0, y.crown, mid.z));

  const s = new Sculptor(bones);
  const spine = chain(
    [['Body', -1], ['Hips', y.hips], ['Abdomen', at('Abdomen').y], ['Torso', at('Torso').y], ['Chest', at('Chest').y]],
    0.05,
  );
  const z = at('Torso').z;

  // ---- body
  const { chest, belly, hips, square } = look.body;
  const topPaint = look.top;
  const bodyRings: Ring[] = [
    { at: crotch, r: [hips[0] * 0.62, hips[1] * 0.7], c: [0, z] },
    { at: crotch + span * 0.05, r: [hips[0] * 0.93, hips[1] * 0.95], c: [0, z] },
    { at: y.hips, r: hips, c: [0, z] },
    { at: (y.hips + y.belly) / 2 + 0.01, r: [(hips[0] + belly[0]) / 2, (hips[1] + belly[1]) / 2], c: [0, z + (belly[1] - hips[1]) * 0.25] },
  ];
  const waist = bodyRings.length - 1;
  bodyRings.push(
    { at: y.belly, r: belly, c: [0, z + (belly[1] - hips[1]) * 0.35] },
    { at: y.chest, r: chest, c: [0, z] },
    { at: crotch + span * SECTION.shoulder, r: [chest[0] * 0.92, chest[1] * 0.85], c: [0, z] },
    { at: crotch + span * 0.98, r: [chest[0] * 0.5, chest[1] * 0.6], c: [0, z] },
  );
  s.loft('y', bodyRings.slice(0, waist + 1), look.bottom, (p) => spine(p.y), { sides: 12, square, grain: look.grain });
  s.loft('y', bodyRings.slice(waist), topPaint, (p) => spine(p.y), { sides: 12, square, grain: look.grain });
  s.add(cyl(0.065, 0.075, 0.16, 8), look.skin, 'Neck', [0, neck.y + 0.03, neck.z]);

  // ---- arms, fists closed round whatever they are holding
  const shoulder = at('UpperArm.L');
  const elbow = at('LowerArm.L');
  const wrist = at('Wrist.L');
  const arm = look.sleeve.arm ?? 0.055;
  const reach = wrist.x - shoulder.x;
  const cuffX = shoulder.x + reach * look.sleeve.to;
  const sleevePaint = look.sleeve.paint ?? (typeof topPaint === 'number' ? topPaint : topPaint(1, y.chest, 0));
  const skinOrGlove = look.hands ?? look.skin;
  for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
    const links = chain([[`UpperArm.${suffix}`, 0], [`LowerArm.${suffix}`, elbow.x], [`Wrist.${suffix}`, wrist.x + 0.02]], 0.045);
    const weigh = (p: THREE.Vector3): ReturnType<typeof links> => links(Math.abs(p.x));
    const c = [shoulder.y - 0.005, shoulder.z] as const;
    const tube = (from: number, to: number, r0: number, r1: number, paint: Paint): void => {
      const rings: Ring[] = [];
      const steps = Math.max(1, Math.round((to - from) / 0.06));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const r = r0 + (r1 - r0) * t;
        rings.push({ at: side * (from + (to - from) * t), r: [r, r], c: [c[0], THREE.MathUtils.lerp(shoulder.z, wrist.z, (from + (to - from) * t - shoulder.x) / reach)] });
      }
      s.loft('x', rings, paint, weigh, { sides: 8, grain: look.grain });
    };
    s.add(ball(arm * 1.35, arm * 1.35, arm * 1.35), look.sleeve.to > 0.05 ? sleevePaint : look.skin, `UpperArm.${suffix}`, [side * (shoulder.x + 0.005), c[0], shoulder.z]);
    if (look.sleeve.to < 0.98) tube(Math.max(shoulder.x, cuffX - 0.03), wrist.x + 0.01, arm * 0.95, arm * 0.8, look.skin);
    if (look.sleeve.to > 0.05) tube(shoulder.x, cuffX, arm * 1.18, look.sleeve.cuff ?? arm * 1.08, sleevePaint);
    // A cartoon fist: a block of fingers, a thumb across it.
    const hand = `Wrist.${suffix}`;
    s.add(ball(0.078, 0.066, 0.072), skinOrGlove, hand, [side * (wrist.x + 0.06), wrist.y - 0.012, wrist.z]);
    for (let i = 0; i < 3; i++) {
      s.add(ball(0.032, 0.036, 0.024, 0), skinOrGlove, hand, [side * (wrist.x + 0.105), wrist.y - 0.04, wrist.z + 0.04 - i * 0.038]);
    }
    s.add(ball(0.04, 0.026, 0.026, 0), skinOrGlove, hand, [side * (wrist.x + 0.055), wrist.y - 0.02, wrist.z + 0.075], [0, side * 0.5, 0]);
  }

  // ---- legs
  const knee = at('LowerLeg.L');
  const foot = at('Foot.L');
  const thigh = look.legs.thigh ?? 0.085;
  const cuff = look.legs.cuff ?? 0.07;
  const legTo = look.legs.to ?? 1;
  const ankle = foot.y + 0.075;
  const hem = hipJoint.y - (hipJoint.y - ankle) * legTo;
  const legPaint = look.legs.paint ?? look.bottom;
  const big = look.shoes.big ?? 1;
  for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
    const down = chain([[`UpperLeg.${suffix}`, -hipJoint.y], [`LowerLeg.${suffix}`, -knee.y]], 0.06);
    const weigh = (p: THREE.Vector3): ReturnType<typeof down> => down(-p.y);
    const x = side * hipJoint.x;
    const zAt = (h: number): number => (h > knee.y ? THREE.MathUtils.lerp(knee.z, hipJoint.z, (h - knee.y) / (hipJoint.y - knee.y)) : THREE.MathUtils.lerp(foot.z, knee.z, (h - foot.y) / (knee.y - foot.y)));
    const tube = (from: number, to: number, r0: number, r1: number, paint: Paint): void => {
      const rings: Ring[] = [];
      const steps = Math.max(1, Math.round((from - to) / 0.065));
      for (let i = 0; i <= steps; i++) {
        const h = THREE.MathUtils.lerp(from, to, i / steps);
        const r = THREE.MathUtils.lerp(r0, r1, i / steps);
        rings.push({ at: h, r: [r, r * 1.05], c: [x, zAt(h)] });
      }
      s.loft('y', rings, paint, weigh, { sides: 8, grain: look.grain });
    };
    s.add(ball(thigh * 1.02), look.bottom, `UpperLeg.${suffix}`, [x, hipJoint.y - 0.01, hipJoint.z]);
    if (legTo < 0.98 || look.legs.sock) tube(Math.min(hipJoint.y, hem + 0.04), foot.y + 0.03, Math.min(thigh, cuff) * 0.82, 0.05, look.legs.sock ?? look.skin);
    tube(hipJoint.y, hem, thigh, cuff, legPaint);
    // Big shoes: a sole, a rounded toe and a heel.
    const bone = `Foot.${suffix}`;
    const turnOut = side * 0.16;
    const { paint, sole = 0x1b1a20, tall: shaft = 0 } = look.shoes;
    s.add(box(0.125 * big, 0.034, 0.27 * big), sole, bone, [x + side * 0.008, 0.017, foot.z + 0.055 * big], [0, turnOut, 0]);
    s.add(dome(0.064 * big, 0.085, 0.095 * big, 8), paint, bone, [x + side * 0.02, 0.032, foot.z + 0.105 * big], [0, turnOut, 0]);
    s.add(box(0.108 * big, 0.085, 0.14 * big), paint, bone, [x, 0.07, foot.z], [0, turnOut, 0]);
    if (shaft) s.add(cyl(0.075 * big, 0.066 * big, shaft, 8), paint, `LowerLeg.${suffix}`, [x, 0.09 + shaft / 2, zAt(0.09 + shaft / 2)]);
  }

  // ---- head
  const jaw = look.head.jaw ?? 0.8;
  const skull = (t: number, width: number, depth: number, forward = 0): Ring => ({ at: mid.y + tall * t, r: [across * width, deep * depth], c: [0, mid.z + forward * deep] });
  s.loft(
    'y',
    [
      skull(-1, 0.5 * jaw, 0.5, 0.08),
      skull(-0.88, 0.8 * jaw, 0.78, 0.06),
      skull(-0.55, 0.98 * jaw, 0.95, 0.02),
      skull(-0.15, Math.max(0.94, jaw * 0.96), 1),
      skull(0.25, 1, 1),
      skull(0.62, 0.86, 0.87),
      skull(0.87, 0.58, 0.6),
      skull(1, 0.24, 0.25),
    ],
    look.head.paint ?? look.skin,
    () => [['Head', 1]],
    { sides: 12, square: look.head.square },
  );
  if (look.ears !== false) {
    s.pair(() => ball(0.03, 0.055, 0.042), look.skin, 'Head', [across * 0.99, mid.y - 0.01, mid.z - 0.01], [0, 0, -0.2]);
  }

  // ---- face
  if (look.eyes) {
    for (const [suffix, side] of [['L', 1], ['R', -1]] as const) {
      const size = eyes.size * (side < 0 ? eyes.oddSize ?? 1 : 1);
      const centre: Vec = [side * eye.gap, eye.y, eye.z];
      s.add(ball(size, size * 1.08, size, 2), 0xfffdf6, `Eye.${suffix}`, centre);
      const pupil = size * eyes.pupil;
      s.add(ball(pupil, pupil * 1.15, size * 0.2), eyes.iris, `Pupil.${suffix}`, [centre[0] - side * size * 0.12, centre[1], centre[2] + size * 0.9]);
      s.add(ball(pupil * 0.32, pupil * 0.32, 0.006), 0xffffff, `Pupil.${suffix}`, [centre[0] - side * size * 0.12 + pupil * 0.35, centre[1] + pupil * 0.45, centre[2] + size * 1.08]);
      // The lid is half a ball, pole up in the bind pose; face.ts rolls it over the eye.
      s.add(dome(size * 1.14, size * 1.16, size * 1.16, 10), eyes.lidPaint ?? look.skin, `Lid.${suffix}`, centre, [0, 0, side * eyes.tilt]);
    }
  }
  if (look.brows) {
    const { paint, tilt = 0, thick = 0.03, wide = 0.12 } = look.brows;
    s.pair(() => box(wide, thick, 0.045), paint, 'Brows', [eye.gap, eye.y + eye.size * 1.25 + thick / 2 + 0.01, eye.z + eye.size * 0.75], [0, 0.22, tilt]);
  }
  if (look.nose) {
    const { paint = look.skin, size = 0.045, long = 1 } = look.nose;
    s.add(ball(size, size * 0.95, size * long), paint, 'Head', [0, mid.y - tall * 0.2, mid.z + deep * 0.98 + size * (long - 1) * 0.6]);
  }
  sculptMouth(s, look.mouth ?? 'smile', mouthAt);
  look.dress?.(s, {
    head: (px, py, pz) => [px, mid.y + py, mid.z + pz],
    chest: (px, py, pz) => [px, at('Chest').y + py, z + pz],
    joint: at,
    size: { across, tall, deep },
    y,
    eye,
  });

  // The rest pose for the eyelids, read by face.ts.
  const model = bones.model;
  model.userData.proportions = proportions;
  model.userData.lid = eyes.lid;
  model.userData.girth = [Math.max(belly[0], hips[0]), Math.max(belly[1], hips[1])];
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0 });
  bones.wear(s.build(), material).name = 'person';
  return model;
}

const INSIDE = 0x4a1020;
const TEETH = 0xfffbee;

/** A resting mouth, and the scream face.ts swaps it for. */
function sculptMouth(s: Sculptor, kind: NonNullable<Look['mouth']>, at: THREE.Vector3): void {
  if (kind === 'none') return;
  const place = (x: number, y: number, z: number): Vec => [at.x + x, at.y + y, at.z + z];
  const curve = (bend: number, wide: number, thick: number): void => {
    const parts = 5;
    for (let i = 0; i < parts; i++) {
      const t = (i / (parts - 1)) * 2 - 1;
      s.add(box((wide / parts) * 1.35, thick, 0.03), INSIDE, 'Mouth', place((t * wide) / 2, bend * (t * t - 0.5), 0.012 - 0.03 * t * t), [0, t * 0.35, (bend * 4 * t) / wide]);
    }
  };
  if (kind === 'smile') curve(0.05, 0.2, 0.022);
  if (kind === 'worry') curve(-0.045, 0.16, 0.024);
  if (kind === 'grin') {
    const half = (r: number, squash: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 10, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, squash, 0.4);
    s.add(half(0.11, 0.85), INSIDE, 'Mouth', place(0, 0.03, -0.004));
    s.add(box(0.17, 0.032, 0.04), TEETH, 'Mouth', place(0, 0.017, 0.022));
  }
  s.add(ball(0.095, 0.115, 0.045), INSIDE, 'Scream', place(0, 0, 0.004));
  s.add(box(0.115, 0.03, 0.024), TEETH, 'Scream', place(0, 0.073, 0.036));
  s.add(ball(0.05, 0.035, 0.02), 0xe8607a, 'Scream', place(0, -0.062, 0.038));
}
