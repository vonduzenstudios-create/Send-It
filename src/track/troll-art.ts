/**
 * What the troll kids look like: pot bellies, bare feet, big grins and hair
 * like a struck match. Shapes on the joints that trolls.ts moves; they face
 * +z in their own space. The joints' places (hips, shoulders, hand) are part
 * of how a kid holds the rope, so keep them if you redraw one.
 */
import * as THREE from 'three';
import type { Rng } from '../core/rng';
import { block, both, coat, drum, egg, eye, finish, kept, loft, pipe, put, spun, weld, type Geometry, type Ring } from './craft';
import type { Base } from './gadgets';

export interface KidLook {
  skin: number;
  hair: number;
  shirt: number;
  stripe: number;
  /** How far the hair leans, radians. */
  lean: number;
}

export interface KidRig {
  body: THREE.Group;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  arms: THREE.Object3D[];
  legs: THREE.Object3D[];
  eyes: THREE.Object3D;
}

export function drawKidRig(b: Base, looks: KidLook, rng: Rng): KidRig {
  const { skin, hair, shirt, stripe, lean } = looks;
  const P = b.env.props;
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const hang = (parent: THREE.Object3D, key: string, make: () => Geometry[]): THREE.Mesh => {
    const mesh = P.mesh(P.geometry(`troll-${key}`, () => kept(`troll-${key}`, () => weld(make()))), finish(b.env));
    parent.add(mesh);
    return mesh;
  };
  const shade = (color: number, by: number): number => new THREE.Color(color).multiplyScalar(by).getHex();
  const shorts = rng.pick([0x3f5f9e, 0x7a4a2c, 0x5a3f8a]);
  const cap = rng.chance(0.35);
  const plaster = rng.chance(0.5);

  const body = new THREE.Group();
  const legs = ([-1, 1] as const).map((side) => {
    const hip = joint(body, side * 0.085, 0.36, 0);
    hang(hip, `leg-${skin}-${shorts}-${side}`, () => [
      coat(shorts, loft([[0, 0.04, 0, 0.075], [0, -0.12, 0.005, 0.082], [0, -0.135, 0.005, 0.07]], 8)),
      coat(skin, loft([[0, -0.1, 0, 0.045], [0, -0.2, 0.008, 0.05], [0, -0.31, 0, 0.042]], 7)),
      // Big bare feet, three toes each.
      coat(skin, put(egg(0.068, 0.038, 0.115), [0, -0.326, 0.045])),
      ...[-0.042, 0, 0.042].map((x) => coat(skin, put(egg(0.024, 0.024, 0.028, 0), [x, -0.33, 0.145 - Math.abs(x) * 0.4]), { shade: 0 })),
      coat(shade(skin, 0.7), put(egg(0.028, 0.03, 0.014, 0), [0, -0.2, 0.05]), { shade: 0 }),
    ]);
    return hip;
  });
  hang(body, `seat-${shorts}`, () => [coat(shorts, loft([[0, 0.31, 0, 0.12, 0.1], [0, 0.38, 0, 0.165, 0.135], [0, 0.47, 0, 0.165, 0.14]], 10)), coat(0xffd23f, put(block(0.07, 0.07, 0.012, 0.006), [0.07, 0.385, -0.137], [0.1, 0, 0.2]), { shade: 0 })]);

  const torso = joint(body, 0, 0.44, 0);
  hang(torso, `torso-${shirt}-${stripe}-${skin}-${shorts}`, () => {
    // The shirt is a stack of hoops, too short for the belly.
    const profile: Array<[y: number, z: number, across: number, deep: number]> = [[0.07, 0.03, 0.182, 0.17], [0.12, 0.025, 0.188, 0.172], [0.17, 0.016, 0.18, 0.158], [0.22, 0.008, 0.163, 0.135], [0.27, 0, 0.138, 0.108], [0.32, 0, 0.09, 0.08]];
    const ring = ([y, z, w, d]: (typeof profile)[number]): Ring => [0, y, z, w, d];
    return [
      coat(skin, put(egg(0.172, 0.13, 0.168), [0, 0.07, 0.028]), { shade: 0.12 }),
      coat(shade(skin, 0.6), put(egg(0.016, 0.02, 0.01, 0), [0, 0.035, 0.192]), { shade: 0 }),
      ...profile.slice(0, -1).map((from, i) => coat(i % 2 ? stripe : shirt, loft([ring(from), ring(profile[i + 1]!)], 10), { shade: 0.05 })),
      ...both((s) => coat(shade(shorts, 0.75), pipe([[s * 0.085, 0.0, 0.17], [s * 0.092, 0.13, 0.182], [s * 0.085, 0.25, 0.115], [s * 0.08, 0.31, 0.03], [s * 0.085, 0.2, -0.13], [s * 0.07, 0.0, -0.135]], 0.016, 4), { shade: 0 })),
    ];
  });

  const head = joint(torso, 0, 0.32, 0);
  hang(head, `head-${skin}-${plaster}`, () => {
    const dark = shade(skin, 0.68);
    const parts = [
      coat(skin, put(egg(0.195, 0.165, 0.17), [0, 0.15, 0]), { shade: 0.2 }),
      coat(skin, put(egg(0.15, 0.09, 0.12), [0, 0.065, 0.03]), { shade: 0.1 }),
      // A proper potato of a nose, rosy at the end.
      coat(skin, loft([[0, 0.17, 0.14, 0.035], [0, 0.135, 0.2, 0.055], [0, 0.12, 0.25, 0.05], [0, 0.12, 0.275, 0.02]], 8), { shade: 0, top: skin }),
      coat(0xf07a7a, put(egg(0.034, 0.03, 0.02), [0, 0.122, 0.265]), { smooth: true, shade: 0 }),
      // Ears out sideways.
      ...both((s) => [coat(skin, loft([[s * 0.16, 0.16, 0, 0.03, 0.055], [s * 0.24, 0.18, -0.02, 0.022, 0.065], [s * 0.33, 0.235, -0.05, 0.012, 0.035], [s * 0.37, 0.265, -0.065, 0.004]], 7)), coat(dark, put(egg(0.05, 0.028, 0.01, 0), [s * 0.235, 0.183, 0.012], [0, s * 0.25, s * 0.45]), { shade: 0 })]),
      // The grin, with more gap than tooth.
      coat(0x4a1220, put(egg(0.098, 0.04, 0.03), [0, 0.04, 0.133], [-0.25, 0, 0]), { shade: 0 }),
      coat(0xfff6d8, put(block(0.035, 0.032, 0.016, 0.005), [-0.036, 0.06, 0.16]), { shade: 0 }),
      coat(0xfff6d8, put(block(0.026, 0.026, 0.016, 0.005), [0.045, 0.024, 0.157]), { shade: 0 }),
      coat(0xff7a8a, put(egg(0.034, 0.014, 0.014, 0), [0.0, 0.018, 0.15]), { shade: 0 }),
      // Freckles.
      ...both((s) => [[0.1, 0.105, 0.142], [0.125, 0.12, 0.122], [0.115, 0.09, 0.128]].map(([x, y, z]) => coat(dark, put(egg(0.009, 0.009, 0.006, 0), [s * x!, y!, z!]), { shade: 0 }))),
    ];
    if (plaster) parts.push(coat(0xf2c9a0, put(block(0.09, 0.03, 0.01, 0.004), [0.11, 0.265, 0.1], [-0.75, 0.5, 0.4]), { shade: 0 }));
    return parts;
  });
  hang(head, `brows-${hair}`, () => both((s) => coat(hair, put(egg(0.055, 0.018, 0.02, 0), [s * 0.08, 0.262, 0.125], [-0.3, 0, s * 0.35]), { shade: 0 })));
  const eyes = P.mesh(P.geometry('troll-eyes', () => weld(both((s) => eye(s * 0.075, 0, 0, 0.05, 1, [s * -0.2, -0.1])))), finish(b.env, 'gloss'), 0, 0.2, 0.128);
  head.add(eyes);

  // Hair straight up, in licks, like a struck match. Some keep a propeller cap on it.
  const tuft = joint(head, 0, 0.25, -0.02);
  tuft.rotation.z = lean;
  hang(tuft, `hair-${hair}-${cap}`, () => {
    const tip = new THREE.Color(hair).lerp(new THREE.Color(0xffffff), 0.35).getHex();
    const lick = (x: number, z: number, h: number, r: number, bend: number): Geometry => coat(hair, loft([[x * 0.8, -0.02, z * 0.8, r], [x * 1.15, h * 0.35, z * 1.15, r * 1.08], [x * 1.1 + bend * 0.4, h * 0.7, z, r * 0.62], [x + bend, h, z * 0.7, r * 0.08]], 6), { shade: 0.3, top: tip });
    if (cap) {
      const parts = [
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => lick(Math.cos(i * 0.9 - 1.1 + Math.PI / 2 + 0.3) * 0.16, -0.02 - Math.abs(Math.sin(i * 0.9)) * 0.08, 0.13, 0.05, Math.cos(i * 0.9) * 0.05)),
        ...[0, 1, 2, 3, 4, 5].map((i) => coat([0xe02f35, 0xffd23f, 0x2f7be8][i % 3]!, put(new THREE.SphereGeometry(0.165, 2, 4, (i * Math.PI) / 3, Math.PI / 3, 0, Math.PI / 2), [0, 0.02, 0], [0, 0, 0], [1, 0.85, 1]), { shade: 0.12 })),
        coat(0xe02f35, put(drum(0.12, 0.014, 10), [0, 0.03, 0.12], [0.1, 0, 0]), { shade: 0 }),
        coat(0x9aa6b8, pipe([[0, 0.15, 0], [0, 0.22, 0]], 0.01, 5), { shade: 0 }),
        ...both((s) => coat(s < 0 ? 0xffd23f : 0x3ddc84, put(egg(0.08, 0.008, 0.028), [s * 0.075, 0.222, 0], [s * 0.35, 0.5, 0]), { shade: 0 })),
        coat(0xe02f35, put(egg(0.018), [0, 0.232, 0]), { shade: 0 }),
      ];
      return parts;
    }
    return [
      lick(0, 0, 0.46, 0.085, 0.04),
      ...[0, 1, 2, 3, 4, 5].map((i) => lick(Math.cos(i * 1.047) * 0.085, Math.sin(i * 1.047) * 0.075, 0.3 + ((i * 5) % 3) * 0.05, 0.062, Math.cos(i * 1.047) * 0.07)),
    ];
  });

  const arms = ([-1, 1] as const).map((side) => {
    const shoulder = joint(torso, side * 0.17, 0.27, 0);
    hang(shoulder, `arm-${skin}-${shirt}`, () => [
      coat(shirt, loft([[0, 0.035, 0, 0.045], [0, -0.03, 0, 0.066], [0, -0.1, 0, 0.066], [0, -0.108, 0, 0.05]], 8)),
      coat(stripe, spun([[0.0655, -0.1], [0.069, -0.096], [0.068, -0.075], [0.065, -0.072]], 8), { shade: 0 }),
      coat(skin, loft([[0, -0.08, 0, 0.038], [0, -0.17, 0, 0.034], [0, -0.265, 0, 0.038]], 7)),
      coat(skin, put(egg(0.052, 0.05, 0.048), [0, -0.3, 0])),
      ...[-0.026, 0, 0.026].map((z) => coat(shade(skin, 0.85), put(egg(0.05, 0.013, 0.014, 0), [0, -0.318, z]), { shade: 0 })),
    ]);
    return shoulder;
  });
  return { body, torso, head, arms, legs, eyes };
}
