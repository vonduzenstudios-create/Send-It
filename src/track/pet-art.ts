/**
 * What the pets look like. Each is a handful of welded shapes (see craft.ts)
 * hung on joints that critters.ts swings: four legs (two for a duck), a head,
 * a tail. They face +z and stand on the origin. Shapes only: how big an
 * animal is to the physics is `PET_TUNING` in critters.ts.
 */
import * as THREE from 'three';
import type { Rng } from '../core/rng';
import { block, both, coat, drum, egg, eye, finish, kept, label, loft, pipe, put, spike, spun, weld, type Geometry } from './craft';
import type { GadgetEnv } from './gadgets';

export interface Rig {
  root: THREE.Object3D;
  /** Front left, front right, back left, back right: diagonal pairs swing together. */
  legs: THREE.Object3D[];
  head: THREE.Object3D | null;
  tail: THREE.Object3D | null;
  /** Squashed flat for a moment to blink. */
  eyes: THREE.Object3D | null;
  stars: THREE.Object3D;
}

const INK = 0x1c1a20;
const CREAM = 0xfbf6ea;
const PINK = 0xff8fa6;

/** Hang shapes on joints. Everything is shared by its key and freed with the track. */
function hanger(env: GadgetEnv) {
  const P = env.props;
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const hang = (parent: THREE.Object3D, key: string, make: () => Geometry[], x = 0, y = 0, z = 0, gloss = false): THREE.Mesh => {
    const mesh = P.mesh(P.geometry(`pet-${key}`, () => kept(`pet-${key}`, () => weld(make()))), finish(env, gloss ? 'gloss' : 'matte'), x, y, z);
    parent.add(mesh);
    return mesh;
  };
  return { joint, hang };
}

/** Stars going round a sore head. */
function starRing(env: GadgetEnv, parent: THREE.Object3D, y: number, radius: number): THREE.Object3D {
  const ring = hanger(env).joint(parent, 0, y, 0);
  const P = env.props;
  const glow = P.material('pet-stars', () => new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0xffc400, emissiveIntensity: 0.7, roughness: 0.4 }));
  const star = P.geometry('pet-star', () => {
    const points: THREE.Vector2[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.032 : 0.075;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      points.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
    return new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: 0.02, bevelEnabled: false }).translate(0, 0, -0.01);
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const mesh = P.mesh(star, glow, Math.cos(a) * radius, i % 2 ? 0.03 : -0.02, Math.sin(a) * radius);
    mesh.rotation.y = Math.PI / 2 - a;
    mesh.userData.noShadow = true;
    ring.add(mesh);
  }
  ring.visible = false;
  return ring;
}

/** A good dog, in `fur` with `patch` ears and saddle. */
export function drawDog(env: GadgetEnv, fur: number, patch: number, rng: Rng): Rig {
  const { joint, hang } = hanger(env);
  const spotty = rng.chance(0.35);
  const bandana = rng.pick([0xe02f35, 0x2f7be8, 0x23a455]);
  const id = `dog-${fur}-${patch}`;
  const root = new THREE.Group();
  const legs = ([[-0.1, 0.25], [0.1, 0.25], [-0.105, -0.27], [0.105, -0.27]] as const).map(([x, z], i) => {
    const hip = joint(root, x, 0.42, z);
    const back = i > 1;
    hang(hip, `${id}-leg-${back}`, () => [
      back
        ? coat(fur, loft([[0, 0.04, 0.03, 0.05, 0.07], [0, -0.06, 0.03, 0.066, 0.1], [0, -0.17, 0, 0.045, 0.055], [0, -0.26, -0.045, 0.034, 0.038], [0, -0.38, -0.01, 0.036, 0.04]], 7))
        : coat(fur, loft([[0, 0.04, 0, 0.055, 0.07], [0, -0.1, 0, 0.05, 0.056], [0, -0.24, -0.005, 0.036, 0.04], [0, -0.38, 0, 0.038, 0.042]], 7)),
      coat(CREAM, put(egg(0.055, 0.036, 0.075), [0, -0.386, 0.025])),
      ...[-0.02, 0.02].map((dx) => coat(0xc9bfae, put(block(0.006, 0.02, 0.03, 0.002), [dx, -0.385, 0.09]), { shade: 0 })),
    ]);
    return hip;
  });
  hang(root, `${id}-body-${spotty}-${bandana}`, () => {
    const parts = [
      // Deep chest, tucked waist, round rump; a cream belly under it.
      coat(fur, loft([[0, 0.55, -0.42, 0.06, 0.07], [0, 0.54, -0.36, 0.13, 0.13], [0, 0.53, -0.22, 0.15, 0.14], [0, 0.52, -0.02, 0.135, 0.13], [0, 0.51, 0.18, 0.165, 0.175], [0, 0.55, 0.32, 0.14, 0.16], [0, 0.64, 0.4, 0.09, 0.1]], 10), { shade: 0.28 }),
      coat(CREAM, put(egg(0.11, 0.1, 0.2), [0, 0.44, 0.17])),
      coat(patch, put(egg(0.15, 0.09, 0.2), [0.012, 0.6, -0.12])),
      // Neck and bandana.
      coat(fur, loft([[0, 0.58, 0.3, 0.11, 0.11], [0, 0.72, 0.38, 0.095, 0.1]], 9), { shade: 0 }),
      coat(bandana, loft([[0, 0.63, 0.325, 0.125, 0.125], [0, 0.672, 0.35, 0.115, 0.118]], 9), { shade: 0.1 }),
      coat(bandana, put(spike(0.095, 0.17, 3), [0, 0.56, 0.45], [Math.PI + 0.35, 0, 0], [1, 1, 0.35]), { shade: 0.1 }),
      coat(0xffc93c, put(egg(0.026, 0.026, 0.012), [0, 0.6, 0.478]), { smooth: true, shade: 0 }),
    ];
    if (spotty) for (const [x, y, z, r] of [[0.14, 0.52, -0.25, 0.05], [-0.14, 0.55, 0.02, 0.045], [0.145, 0.56, 0.14, 0.04], [-0.135, 0.5, -0.24, 0.055]] as const) parts.push(coat(patch, put(egg(0.02, r, r * 1.2), [x, y, z]), { shade: 0 }));
    return parts;
  });
  const head = joint(root, 0, 0.74, 0.39);
  hang(head, `${id}-head`, () => [
    coat(fur, put(egg(0.145, 0.135, 0.14), [0, 0.06, 0.04]), { shade: 0.15 }),
    coat(CREAM, loft([[0, 0.02, 0.12, 0.085, 0.075], [0, 0.005, 0.22, 0.07, 0.058], [0, 0.01, 0.275, 0.045, 0.04]], 8), { shade: 0.18 }),
    coat(CREAM, put(egg(0.035, 0.09, 0.03), [0, 0.13, 0.145], [-0.5, 0, 0]), { shade: 0 }),
    coat(INK, put(egg(0.04, 0.03, 0.028), [0, 0.045, 0.275]), { smooth: true, shade: 0 }),
    // Mouth open, tongue out to one side.
    coat(0x7a2230, put(egg(0.052, 0.02, 0.07), [0, -0.05, 0.2]), { shade: 0 }),
    coat(PINK, loft([[0.02, -0.045, 0.2, 0.03, 0.01], [0.035, -0.06, 0.27, 0.034, 0.01], [0.045, -0.12, 0.295, 0.03, 0.01], [0.047, -0.145, 0.29, 0.012, 0.006]], 6), { shade: 0 }),
    // Flappy ears.
    ...both((s) => coat(patch, loft([[s * 0.09, 0.17, 0.02, 0.03, 0.04], [s * 0.155, 0.16, 0.03, 0.024, 0.065], [s * 0.19, 0.06, 0.04, 0.02, 0.07], [s * 0.185, -0.04, 0.05, 0.014, 0.045]], 7), { shade: 0.2 })),
    ...both((s) => coat(patch, put(egg(0.032, 0.012, 0.014, 0), [s * 0.062, 0.152, 0.15], [0, 0, s * 0.25]), { shade: 0 })),
  ]);
  const eyes = hang(head, 'dog-eyes', () => both((s) => eye(s * 0.062, 0, 0, 0.038, 1, [s * -0.1, -0.05])), 0, 0.092, 0.142, true);
  const tail = joint(root, 0, 0.6, -0.39);
  hang(tail, `${id}-tail`, () => [coat(fur, loft([[0, -0.01, 0.03, 0.04], [0, 0.07, -0.07, 0.042], [0, 0.18, -0.12, 0.05], [0, 0.26, -0.1, 0.035]], 7)), coat(CREAM, loft([[0, 0.24, -0.11, 0.04], [0, 0.29, -0.085, 0.03], [0, 0.33, -0.05, 0.006]], 7), { shade: 0 })]);
  return { root, legs, head, tail, eyes, stars: starRing(env, root, 1.06, 0.24) };
}

/** A cat with somewhere better to be. */
export function drawCat(env: GadgetEnv, fur: number, belly: number, rng: Rng): Rig {
  const { joint, hang } = hanger(env);
  const tabby = rng.chance(0.6);
  const iris = rng.pick([0x9be564, 0xffc93c, 0x6fd3ff]);
  const stripe = new THREE.Color(fur).multiplyScalar(0.45).getHex();
  const id = `cat-${fur}-${belly}`;
  const root = new THREE.Group();
  const legs = ([[-0.055, 0.15], [0.055, 0.15], [-0.06, -0.15], [0.06, -0.15]] as const).map(([x, z], i) => {
    const hip = joint(root, x, 0.25, z);
    const back = i > 1;
    hang(hip, `${id}-leg-${back}`, () => [
      coat(fur, back ? loft([[0, 0.03, 0.01, 0.03, 0.045], [0, -0.05, 0.015, 0.038, 0.06], [0, -0.13, -0.01, 0.022, 0.026], [0, -0.22, 0, 0.022, 0.024]], 6) : loft([[0, 0.03, 0, 0.032, 0.04], [0, -0.08, 0, 0.026, 0.03], [0, -0.22, 0, 0.021, 0.024]], 6)),
      coat(belly, put(egg(0.031, 0.022, 0.044), [0, -0.226, 0.014])),
    ]);
    return hip;
  });
  hang(root, `${id}-body-${tabby}`, () => {
    const parts = [
      coat(fur, loft([[0, 0.31, -0.26, 0.03, 0.035], [0, 0.31, -0.22, 0.07, 0.075], [0, 0.3, -0.12, 0.088, 0.09], [0, 0.305, 0.02, 0.078, 0.075], [0, 0.305, 0.14, 0.084, 0.09], [0, 0.35, 0.22, 0.066, 0.072], [0, 0.4, 0.255, 0.05, 0.055]], 9), { shade: 0.25 }),
      coat(belly, put(egg(0.056, 0.07, 0.06), [0, 0.3, 0.205])),
      coat(0xe02f35, loft([[0, 0.352, 0.232, 0.074, 0.074], [0, 0.372, 0.243, 0.068, 0.07]], 9), { shade: 0 }),
      coat(0xffc93c, put(egg(0.018), [0, 0.325, 0.305]), { smooth: true, shade: 0.1 }),
    ];
    if (tabby) for (const [z, r] of [[-0.17, 0.081], [-0.09, 0.087], [-0.01, 0.079], [0.07, 0.081]] as const) parts.push(coat(stripe, put(new THREE.TorusGeometry(r, 0.008, 3, 8, Math.PI * 0.8), [0, 0.305, z], [0, 0, Math.PI * 0.1]), { shade: 0 }));
    return parts;
  });
  const head = joint(root, 0, 0.42, 0.255);
  hang(head, `${id}-head-${tabby}`, () => {
    const parts = [
      coat(fur, put(egg(0.105, 0.09, 0.088), [0, 0.03, 0.035]), { shade: 0.15 }),
      ...both((s) => coat(belly, put(egg(0.034, 0.028, 0.03), [s * 0.024, 0, 0.112]))),
      coat(belly, put(egg(0.026, 0.02, 0.025), [0, -0.022, 0.1])),
      coat(PINK, put(egg(0.015, 0.011, 0.012, 0), [0, 0.022, 0.137]), { shade: 0 }),
      ...both((s) => [
        coat(fur, put(spike(0.045, 0.1, 4), [s * 0.064, 0.13, 0.02], [0, Math.PI / 4, s * -0.22]), { shade: 0 }),
        coat(PINK, put(spike(0.027, 0.066, 3), [s * 0.062, 0.122, 0.041], [0, 0, s * -0.22], [1, 1, 0.5]), { shade: 0 }),
        ...[-0.25, 0.05, 0.3].map((tilt) => coat(0xffffff, pipe([[s * 0.045, 0.002, 0.12], [s * 0.15, 0.002 + tilt * 0.12, 0.1]], 0.0025, 3), { shade: 0 })),
      ]),
    ];
    if (tabby) for (const x of [-0.03, 0, 0.03]) parts.push(coat(stripe, put(block(0.01, 0.045, 0.012, 0.003), [x, 0.1, 0.082], [-0.75, 0, 0]), { shade: 0 }));
    return parts;
  });
  const eyes = hang(head, `cat-eyes-${iris}`, () => both((s) => [
    coat(iris, put(egg(0.028, 0.026, 0.016), [s * 0.043, 0, 0], [0, 0, s * 0.25]), { smooth: true, shade: 0 }),
    coat(INK, put(egg(0.007, 0.022, 0.01, 0), [s * 0.042, 0, 0.012]), { shade: 0 }),
    coat(0xffffff, put(egg(0.005, 0.005, 0.004, 0), [s * 0.042 - 0.009, 0.011, 0.015]), { shade: 0 }),
  ]), 0, 0.046, 0.108, true);
  const tail = joint(root, 0, 0.35, -0.23);
  hang(tail, `${id}-tail`, () => [coat(fur, loft([[0, -0.02, 0.03, 0.026], [0, 0.0, -0.07, 0.026], [0, 0.08, -0.13, 0.027], [0, 0.18, -0.11, 0.027], [0, 0.25, -0.06, 0.026]], 6)), coat(belly, loft([[0, 0.24, -0.07, 0.029], [0, 0.29, -0.06, 0.027], [0, 0.32, -0.085, 0.008]], 6), { shade: 0 })]);
  return { root, legs, head, tail, eyes, stars: starRing(env, root, 0.68, 0.16) };
}

/** Mother duck in her best bonnet, or a duckling (one of which has not quite finished hatching). */
export function drawDuck(env: GadgetEnv, baby: boolean, rng: Rng): Rig {
  const { joint, hang } = hanger(env);
  const hatching = baby && rng.chance(0.35);
  const color = baby ? 0xffd83f : 0xffffff;
  const wing = baby ? 0xf5bd1a : 0xe4ebf2;
  const id = baby ? 'duckling' : 'duck';
  const s = baby ? 0.45 : 1;
  const root = new THREE.Group();
  const inner = joint(root, 0, 0, 0);
  inner.scale.setScalar(s);
  const legs = [-0.06, 0.06].map((x) => {
    const hip = joint(inner, x, 0.13, 0);
    hang(hip, 'duck-leg', () => [coat(0xff8a1f, pipe([[0, 0.02, 0], [0, -0.115, 0]], 0.015, 5)), coat(0xff8a1f, put(put(drum(0.075, 0.016, 3), [0, 0, 0.02]), [0, -0.119, 0.02], [0, 0, 0], [0.85, 1, 1]), { shade: 0 })]);
    return hip;
  });
  hang(inner, `${id}-body`, () => [
    // Round in front, turned up behind.
    coat(color, loft([[0, 0.36, -0.29, 0.012, 0.01], [0, 0.31, -0.23, 0.055, 0.035], [0, 0.25, -0.14, 0.115, 0.09], [0, 0.22, 0.0, 0.145, 0.115], [0, 0.23, 0.1, 0.13, 0.115], [0, 0.29, 0.165, 0.085, 0.08], [0, 0.37, 0.165, 0.055, 0.055]], 10), { shade: 0.22 }),
    ...both((e) => coat(wing, put(loft([[0, 0.02, 0.1, 0.012, 0.03], [0, 0.01, 0.04, 0.03, 0.075], [0, 0.0, -0.06, 0.028, 0.07], [0, 0.035, -0.16, 0.014, 0.03], [0, 0.06, -0.2, 0.004]], 6), [e * 0.14, 0.24, 0], [0, e * -0.12, 0]), { shade: 0.2 })),
  ]);
  const head = joint(inner, 0, 0.38, 0.15);
  hang(head, `${id}-head-${hatching}`, () => {
    const size = baby ? 1.22 : 1;
    const parts = [
      coat(color, put(egg(0.085 * size, 0.082 * size, 0.085 * size), [0, 0.05, 0.01]), { shade: 0.12 }),
      ...both((e) => coat(0xffa9b8, put(egg(0.02, 0.015, 0.01, 0), [e * 0.06 * size, 0.028, 0.065 * size]), { shade: 0 })),
      // Upper and lower bill.
      coat(0xff8a1f, loft([[0, 0.032, 0.07, 0.042, 0.028], [0, 0.026, 0.12, 0.044, 0.016], [0, 0.03, 0.165, 0.034, 0.008]], 7), { shade: 0.1 }),
      coat(0xe0661a, loft([[0, 0.01, 0.07, 0.03, 0.012], [0, 0.006, 0.13, 0.03, 0.006]], 6), { shade: 0 }),
    ];
    if (hatching) {
      // Half an eggshell for a hat.
      parts.push(coat(0xfdf6e3, put(new THREE.SphereGeometry(0.108, 9, 3, 0, Math.PI * 2, 0, Math.PI * 0.42), [0, 0.075, 0], [-0.12, 0, 0.1]), { shade: 0.1 }));
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        parts.push(coat(0xfdf6e3, put(spike(0.03, 0.04, 3), [Math.cos(a) * 0.104, 0.092, Math.sin(a) * 0.104], [Math.PI, 0, 0]), { shade: 0 }));
      }
    } else if (baby) parts.push(...[-0.3, 0.1, 0.5].map((t) => coat(color, pipe([[0, 0.14, 0], [t * 0.05, 0.19, -0.02 - t * 0.02]], 0.008, 3), { shade: 0 })));
    else {
      // The bonnet: a brim, a crown, a ribbon and a daisy.
      parts.push(coat(0x5aa9f0, put(spun([[0.06, 0], [0.125, -0.012], [0.13, 0], [0.075, 0.018], [0.07, 0.055], [0.045, 0.082], [0, 0.088]], 10), [0, 0.092, -0.012], [-0.22, 0, 0]), { shade: 0.15 }));
      parts.push(coat(CREAM, put(spun([[0.0765, 0.016], [0.0735, 0.036]], 10), [0, 0.092, -0.012], [-0.22, 0, 0]), { shade: 0 }));
      for (let i = 0; i < 5; i++) parts.push(coat(0xffffff, put(egg(0.012, 0.012, 0.006, 0), [0.05 + Math.cos(i * 1.257) * 0.017, 0.135 + Math.sin(i * 1.257) * 0.017, 0.062]), { shade: 0 }));
      parts.push(coat(0xffc93c, put(egg(0.01, 0.01, 0.008, 0), [0.05, 0.135, 0.067]), { shade: 0 }));
    }
    return parts;
  });
  const eyes = hang(head, `${id}-eyes`, () => both((e) => [coat(INK, put(egg(0.022, 0.029, 0.022), [e * (baby ? 0.073 : 0.058), 0, 0]), { smooth: true, shade: 0 }), coat(0xffffff, put(egg(0.008, 0.008, 0.007, 0), [e * (baby ? 0.085 : 0.07), 0.013, 0.015]), { shade: 0 })]), 0, 0.066, baby ? 0.072 : 0.058, true);
  return { root, legs, head, tail: null, eyes, stars: starRing(env, root, baby ? 0.34 : 0.68, 0.14 * (baby ? 0.6 : 1)) };
}

/** A tortoise, entered as number 7, giving a snail a lift. */
export function drawTortoise(env: GadgetEnv, shell: number): Rig {
  const { joint, hang } = hanger(env);
  const skin = 0x9db36a;
  const id = `tortoise-${shell}`;
  const root = new THREE.Group();
  const legs = ([[-0.23, 0.23], [0.23, 0.23], [-0.23, -0.23], [0.23, -0.23]] as const).map(([x, z]) => {
    const hip = joint(root, x, 0.14, z);
    hang(hip, 'tortoise-leg', () => [
      coat(skin, loft([[0, 0.05, 0, 0.06], [0, -0.04, 0, 0.07], [0, -0.11, 0, 0.066], [0, -0.138, 0.005, 0.072]], 7)),
      ...[-0.035, 0, 0.035].map((dx) => coat(CREAM, put(egg(0.014, 0.014, 0.016, 0), [dx, -0.125, 0.066]), { shade: 0 })),
    ]);
    return hip;
  });
  // A dome: height and slope at a point, to lay the plates on.
  const rx = 0.33;
  const ry = 0.3;
  const rz = 0.41;
  const base = 0.12;
  hang(root, `${id}-body`, () => {
    const light = new THREE.Color(shell).lerp(new THREE.Color(0xf2dc8a), 0.45).getHex();
    const parts = [
      coat(new THREE.Color(shell).multiplyScalar(0.6).getHex(), put(new THREE.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), [0, base, 0], [0, 0, 0], [rx, ry, rz]), { shade: 0.2 }),
      // The rim, and the belly under it.
      coat(0xd9c27a, put(spun([[0.8, -0.1], [1.06, -0.03], [1.08, 0.08], [0.98, 0.13]], 14), [0, base, 0], [0, 0, 0], [rx, 0.3, rz]), { shade: 0.2 }),
      coat(0xe8d79a, put(drum(1, 0.03, 12), [0, base - 0.025, 0], [0, 0, 0], [rx * 0.86, 1, rz * 0.86]), { shade: 0 }),
    ];
    const plate = (polar: number, round: number, size: number): void => {
      const n = new THREE.Vector3(Math.sin(polar) * Math.sin(round), Math.cos(polar), Math.sin(polar) * Math.cos(round));
      const out = new THREE.Vector3(n.x / rx, n.y / ry, n.z / rz).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
      const e = new THREE.Euler().setFromQuaternion(q);
      const at = [n.x * rx, base + n.y * ry, n.z * rz] as const;
      parts.push(coat(shell, put(drum(size, 0.05, 6, size * 0.72), at, [e.x, e.y, e.z]), { shade: 0.1 }));
      parts.push(coat(light, put(drum(size * 0.5, 0.058, 6, size * 0.4), at, [e.x, e.y, e.z]), { shade: 0 }));
    };
    plate(0, 0, 0.115);
    for (let i = 0; i < 6; i++) plate(0.68, (i / 6) * Math.PI * 2, 0.108);
    for (let i = 0; i < 10; i++) plate(1.2, ((i + 0.5) / 10) * Math.PI * 2, 0.085);
    // Racing number, one on each flank.
    parts.push(...both((s) => [coat(0xffffff, put(drum(0.088, 0.014, 14), [s * 0.332, base + 0.125, 0], [0, 0, s * -(Math.PI / 2 - 0.42)]), { shade: 0 }), coat(0xffffff, put(put(label('seven', 0.115, 0.115), [0, 0, 0.0095], [-0.42, 0, 0]), [s * 0.336, base + 0.127, 0], [0, (s * Math.PI) / 2, 0]), { shade: 0 })]));
    // The passenger.
    parts.push(
      coat(0xf0c9a0, loft([[0, 0.455, -0.13, 0.012, 0.01], [0, 0.462, -0.06, 0.028, 0.016], [0, 0.465, 0.03, 0.026, 0.018], [0, 0.505, 0.065, 0.02, 0.02], [0, 0.525, 0.075, 0.012]], 7)),
      coat(0xe0602f, put(egg(0.034, 0.062, 0.062), [0, 0.515, -0.05])),
      ...both((s) => [coat(0xffc93c, put(new THREE.TorusGeometry(0.03, 0.009, 4, 9), [s * 0.028, 0.518, -0.05], [0, Math.PI / 2, 0]), { shade: 0 }), coat(0xf0c9a0, pipe([[s * 0.008, 0.525, 0.07], [s * 0.02, 0.57, 0.085]], 0.004, 4), { shade: 0 }), coat(INK, put(egg(0.01, 0.01, 0.01, 0), [s * 0.02, 0.576, 0.086]), { shade: 0 })]),
    );
    return parts;
  });
  const head = joint(root, 0, 0.19, 0.38);
  hang(head, 'tortoise-head', () => [
    coat(skin, loft([[0, -0.03, -0.06, 0.06], [0, 0.0, 0.04, 0.052, 0.055], [0, 0.05, 0.1, 0.055, 0.058]], 8)),
    coat(skin, put(egg(0.085, 0.075, 0.1), [0, 0.085, 0.15]), { shade: 0.15 }),
    coat(0x7d9150, put(egg(0.05, 0.028, 0.05), [0, 0.065, 0.212]), { shade: 0 }),
    coat(INK, put(block(0.09, 0.008, 0.02, 0.002), [0, 0.052, 0.225]), { shade: 0 }),
    // Heavy lids: seen it all.
    ...both((s) => coat(0x7d9150, put(egg(0.034, 0.02, 0.026), [s * 0.05, 0.138, 0.2], [0.2, 0, s * -0.15]), { shade: 0 })),
  ]);
  const eyes = hang(head, 'tortoise-eyes', () => both((s) => eye(s * 0.05, 0, 0, 0.03, 1, [0, -0.15])), 0, 0.12, 0.205, true);
  const tail = joint(root, 0, 0.13, -0.4);
  hang(tail, 'tortoise-tail', () => [coat(skin, loft([[0, 0.01, 0.03, 0.03], [0, -0.01, -0.05, 0.018], [0, -0.03, -0.09, 0.004]], 6))]);
  return { root, legs, head, tail, eyes, stars: starRing(env, root, 0.72, 0.22) };
}
