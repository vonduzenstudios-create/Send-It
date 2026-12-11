/**
 * Road works: a "Road Work Ahead" sign, then a lane closed with cones and
 * barricades, then a taped-off dig in that lane (gravel, a spoil heap, a
 * wheelbarrow, a portable toilet) with a digger on the verge leaning over it.
 *
 * Like the other obstacles, every loose thing is a prop (props.ts): it stands
 * frozen until a vehicle comes near, then goes flying, and nothing pushes the
 * vehicle. The gravel and the heap are road lumps the wheels ride over
 * (roadwork.ts, fed into relief.ts), never colliders. The caution tape is
 * looks only (tape.ts): it catches on whatever drives into it, rides along
 * flapping in the wind for a few seconds, then tears loose.
 *
 * The open lane is always clear, so a vehicle can miss the lot.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Base, Builder, GadgetEnv } from './gadgets';
import { PROP_MODELS, at, bitSpec, coneSpec, lathe, look, painted, scatter, stage, type Stage } from './obstacles';
import type { Prop, PropSpec } from './props';
import { ROADWORK_TUNING, roadworkShape } from './roadwork';
import type { TapeEnd } from './tape';

export const CONSTRUCTION_TUNING = {
  /** Points for each thing knocked over. The tape's are in TAPE_TUNING. */
  points: { sign: 15, barricade: 10, post: 5, barrow: 15, potty: 40 },
  /** Kilograms. Light, like every other prop: what slows a vehicle is what it hands over. */
  mass: { sign: 9, barricade: 7, post: 3, barrow: 16, potty: 22 },
  /** The digger's arm goes up and down this many times a second. */
  digRate: 0.18,
};

for (const name of ['sign', 'barricade', 'post', 'barrow', 'potty', 'digger']) PROP_MODELS[name] ??= null;

const PTS = CONSTRUCTION_TUNING.points;
const M = CONSTRUCTION_TUNING.mass;
const ORANGE = 0xff6b1a;
const WHITE = 0xf7f3e8;
const DARK = 0x2f3542;

// ---------------------------------------------------------------- the props

/** The sign's face: an orange diamond with the words on it, drawn once per track. */
function signFace(env: GadgetEnv): THREE.Material {
  return env.props.material('roadwork-sign-face', () => {
    const material = new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.6, side: THREE.FrontSide, alphaTest: 0.5 });
    if (typeof document === 'undefined') return material;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const pen = canvas.getContext('2d');
    if (!pen) return material;
    const diamond = (inset: number): void => {
      pen.beginPath();
      pen.moveTo(128, inset);
      pen.lineTo(256 - inset, 128);
      pen.lineTo(128, 256 - inset);
      pen.lineTo(inset, 128);
      pen.closePath();
    };
    pen.fillStyle = '#16161d';
    diamond(2);
    pen.fill();
    pen.fillStyle = '#ff7a1a';
    diamond(12);
    pen.fill();
    pen.fillStyle = '#16161d';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.font = 'bold 34px Arial, sans-serif';
    pen.fillText('ROAD', 128, 88);
    pen.fillText('WORK', 128, 128);
    pen.fillText('AHEAD', 128, 168);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    material.map = texture;
    // Lit a little from within, like retroreflective sheeting, so it reads against the sun too.
    material.emissiveMap = texture;
    material.emissive.set(0xffffff);
    material.emissiveIntensity = 0.35;
    material.color.set(0xffffff);
    material.addEventListener('dispose', () => texture.dispose());
    return material;
  });
}

/** A "Road Work Ahead" diamond on a folding stand, facing up the track. */
const signSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'sign',
  material: 'metal',
  points: PTS.sign,
  scoring: 'topple',
  mass: M.sign,
  comY: 0.4,
  bulk: [0.45, 0.8, 0.3],
  friction: 0.6,
  restitution: 0.2,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.4, 0.45, 0.32).setTranslation(0, 0.45, 0), RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.03).setTranslation(0, 1.5, 0)],
  visual: () => {
    const P = env.props;
    return env.ctx.assets.visual(
      PROP_MODELS.sign ?? null,
      () => {
        const group = new THREE.Group();
        const frame = P.mesh(
          P.geometry('sign-frame', () => {
            const leg = (x: number, z: number, lean: number): [THREE.BufferGeometry, number] => {
              const g = new THREE.BoxGeometry(0.06, 1.25, 0.05);
              g.rotateX(lean);
              return [at(g, x, 0.6, z), DARK];
            };
            return painted([
              leg(-0.36, -0.12, -0.22),
              leg(0.36, -0.12, -0.22),
              leg(-0.36, 0.14, 0.22),
              leg(0.36, 0.14, 0.22),
              [at(new THREE.BoxGeometry(0.8, 0.06, 0.05), 0, 0.35, -0.2), DARK],
              [at(new THREE.BoxGeometry(0.06, 0.95, 0.05), 0, 1.4, 0.02), DARK],
              // The back of the diamond.
              [at(new THREE.BoxGeometry(0.72, 0.72, 0.02).rotateZ(Math.PI / 4), 0, 1.5, 0.05), 0x9aa1ad],
              // Two little flags on top, like the real thing.
              [at(new THREE.BoxGeometry(0.22, 0.16, 0.01), -0.12, 2.15, 0.02), ORANGE],
              [at(new THREE.BoxGeometry(0.22, 0.16, 0.01), 0.12, 2.15, 0.02), ORANGE],
              [at(new THREE.BoxGeometry(0.02, 0.3, 0.02), 0, 2.08, 0.02), DARK],
            ]);
          }),
          P.material('paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 })),
        );
        group.add(frame);
        // The face looks back up the track (-z), at whoever is coming.
        const face = P.mesh(P.geometry('sign-face', () => new THREE.PlaneGeometry(1.04, 1.04).rotateY(Math.PI)), signFace(env), 0, 1.5, 0.035);
        face.castShadow = false;
        group.add(face);
        return group;
      },
      { size: [1.04, 2.25, 0.6], anchor: 'bottom' },
    );
  },
});

/** A striped barricade on two feet. */
const barricadeSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'barricade',
  material: 'plastic',
  points: PTS.barricade,
  scoring: 'topple',
  mass: M.barricade,
  comY: 0.35,
  bulk: [0.8, 0.5, 0.2],
  friction: 0.6,
  restitution: 0.2,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.78, 0.2, 0.05).setTranslation(0, 0.78, 0), RAPIER.ColliderDesc.cuboid(0.72, 0.29, 0.2).setTranslation(0, 0.29, 0)],
  visual: () =>
    look(env, 'barricade', [1.6, 1.02, 0.5], () => {
      const parts: Array<[THREE.BufferGeometry, number]> = [];
      for (const x of [-0.62, 0.62]) {
        parts.push([at(new THREE.BoxGeometry(0.07, 1, 0.07), x, 0.5, 0), WHITE]);
        parts.push([at(new THREE.BoxGeometry(0.12, 0.06, 0.5), x, 0.03, 0), DARK]);
      }
      // Two boards of orange and white stripes, slanting.
      for (const y of [0.88, 0.62]) {
        for (let i = 0; i < 8; i++) {
          const stripe = new THREE.BoxGeometry(0.2, 0.18, 0.04);
          parts.push([at(stripe, -0.7 + i * 0.2, y, -0.05), i % 2 ? WHITE : ORANGE]);
        }
      }
      // A flashing lamp on top.
      parts.push([at(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 7), -0.62, 1.05, 0), 0xffb703]);
      return painted(parts);
    }),
});

/** An orange post on a heavy rubber foot: the caution tape is tied to these. */
const postSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'post',
  material: 'plastic',
  points: PTS.post,
  scoring: 'topple',
  mass: M.post,
  comY: 0.12,
  bulk: [0.12, 0.5, 0.12],
  friction: 0.7,
  restitution: 0.2,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.18, 0.03, 0.18).setTranslation(0, 0.03, 0), RAPIER.ColliderDesc.cylinder(0.47, 0.05).setTranslation(0, 0.53, 0)],
  visual: () =>
    look(env, 'post', [0.36, 1.02, 0.36], () =>
      painted([
        [at(new THREE.BoxGeometry(0.36, 0.06, 0.36), 0, 0.03, 0), 0x22252e],
        [lathe([[0.05, 0.06], [0.045, 1], [0, 1.02]], 7), ORANGE],
        [lathe([[0.052, 0.62], [0.05, 0.7]], 7), WHITE],
        [lathe([[0.05, 0.8], [0.048, 0.88]], 7), WHITE],
      ]),
    ),
});

/** A wheelbarrow full of gravel. Over it goes, out comes the gravel. */
const barrowSpec = (env: GadgetEnv): PropSpec => ({
  kind: 'barrow',
  material: 'metal',
  points: PTS.barrow,
  scoring: 'topple',
  mass: M.barrow,
  comY: 0.45,
  bulk: [0.32, 0.3, 0.6],
  friction: 0.6,
  restitution: 0.2,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.32, 0.2, 0.42).setTranslation(0, 0.5, 0.05), RAPIER.ColliderDesc.cuboid(0.05, 0.18, 0.05).setTranslation(0, 0.18, 0.62)],
  visual: () =>
    look(env, 'barrow', [0.7, 0.78, 1.5], () => {
      const tray = new THREE.CylinderGeometry(0.45, 0.3, 0.32, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.4);
      const wheel = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 8).rotateZ(Math.PI / 2);
      return painted([
        [at(tray, 0, 0.52, 0.05), 0x2a9d4a],
        [at(new THREE.IcosahedronGeometry(0.27, 0).scale(1, 0.45, 1.3), 0, 0.7, 0.05), 0x8d8478],
        [at(wheel, 0, 0.18, 0.62), 0x22252e],
        [at(new THREE.BoxGeometry(0.04, 0.04, 1.1), -0.24, 0.45, -0.15), 0x9aa1ad],
        [at(new THREE.BoxGeometry(0.04, 0.04, 1.1), 0.24, 0.45, -0.15), 0x9aa1ad],
        [at(new THREE.BoxGeometry(0.04, 0.36, 0.04), -0.2, 0.18, -0.25), 0x9aa1ad],
        [at(new THREE.BoxGeometry(0.04, 0.36, 0.04), 0.2, 0.18, -0.25), 0x9aa1ad],
        [at(new THREE.BoxGeometry(0.06, 0.06, 0.12), -0.24, 0.45, -0.72), 0x22252e],
        [at(new THREE.BoxGeometry(0.06, 0.06, 0.12), 0.24, 0.45, -0.72), 0x22252e],
      ]);
    }),
});

/** A portable toilet. Hope nobody is in it. */
const pottySpec = (env: GadgetEnv): PropSpec => ({
  kind: 'potty',
  material: 'plastic',
  // Scored by hand (see dig), with a shout.
  points: 0,
  scoring: 'topple',
  mass: M.potty,
  comY: 0.75,
  bulk: [0.55, 1.1, 0.55],
  friction: 0.6,
  restitution: 0.15,
  colliders: () => [RAPIER.ColliderDesc.cuboid(0.55, 1.1, 0.55).setTranslation(0, 1.1, 0)],
  visual: () =>
    look(env, 'potty', [1.2, 2.4, 1.2], () =>
      painted([
        [at(new THREE.BoxGeometry(1.1, 2.1, 1.1), 0, 1.05, 0), 0x2a6fdb],
        [at(new THREE.CylinderGeometry(0.5, 0.62, 0.22, 4).rotateY(Math.PI / 4), 0, 2.2, 0), WHITE],
        // The door, with its sign and a little moon, facing up the track.
        [at(new THREE.BoxGeometry(0.8, 1.8, 0.03), 0, 0.98, -0.56), 0x2160c4],
        [at(new THREE.BoxGeometry(0.3, 0.1, 0.02), 0, 1.4, -0.585), 0xd62828],
        [at(new THREE.BoxGeometry(0.12, 0.12, 0.02), 0, 1.75, -0.585), 0xffd23f],
        [at(new THREE.BoxGeometry(0.06, 0.2, 0.06), 0.3, 1.0, -0.6), 0x9aa1ad],
        [at(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), 0.35, 2.4, 0.3), 0x9aa1ad],
      ]),
    ),
});

// ---------------------------------------------------------------- decoration

/** Put a fixed decoration at (world x, world z, `lift` above the road), turned `yaw`, in the gadget's group. */
function fix(b: Base, s: Stage, object: THREE.Object3D, x: number, z: number, yaw = 0, lift = 0): THREE.Object3D {
  const { position, rotation } = s.stand(x, z, yaw, lift);
  b.local(position, object.position);
  object.quaternion.copy(b.group.quaternion).invert().multiply(rotation);
  b.group.add(object);
  return object;
}

/**
 * A little digger on the verge, its arm over the wall and its bucket working
 * at the dig. Looks only: it has no colliders and stands off the road.
 */
function digger(b: Base, s: Stage, side: number, x: number, z: number): (dt: number) => void {
  const { env } = b;
  const yellow = 0xffb703;
  const root = new THREE.Group();
  const base = env.ctx.assets.visual(
    PROP_MODELS.digger ?? null,
    () => {
      const g = new THREE.Group();
      const tracks = painted([
        [at(new THREE.BoxGeometry(0.42, 0.42, 2.1), -0.55, 0.21, 0), 0x22252e],
        [at(new THREE.BoxGeometry(0.42, 0.42, 2.1), 0.55, 0.21, 0), 0x22252e],
        [at(new THREE.BoxGeometry(0.75, 0.2, 1.4), 0, 0.42, 0), 0x3d4350],
      ]);
      g.add(b.mesh(tracks, b.own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 })), 0, 0, 0, g));
      return g;
    },
    { size: [1.5, 0.55, 2.1], anchor: 'bottom' },
  );
  root.add(base);
  // The house turns towards the road.
  const house = new THREE.Group();
  house.position.y = 0.52;
  house.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  root.add(house);
  const paintMat = b.own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75 }));
  b.mesh(
    painted([
      [at(new THREE.BoxGeometry(1.5, 0.55, 1.6), 0, 0.28, -0.1), yellow],
      [at(new THREE.BoxGeometry(0.95, 0.95, 0.9), -0.25, 1.0, -0.25), yellow],
      [at(new THREE.BoxGeometry(0.8, 0.7, 0.02), -0.25, 1.05, 0.21), 0x8fd3ff],
      [at(new THREE.BoxGeometry(0.02, 0.6, 0.7), -0.73, 1.05, -0.25), 0x8fd3ff],
      [at(new THREE.BoxGeometry(1.5, 0.3, 0.5), 0, 0.15, -0.85), 0x3d4350],
      [at(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 6), -0.45, 1.56, -0.4), 0xff6b1a],
    ]),
    paintMat,
    0,
    0,
    0,
    house,
  );
  // Boom, stick and bucket: each a joint the next hangs from. They point down the house's +z.
  const boom = new THREE.Group();
  boom.position.set(0.4, 0.55, 0.6);
  house.add(boom);
  b.mesh(painted([[at(new THREE.BoxGeometry(0.22, 0.26, 2.3), 0, 0, 1.15), yellow]]), paintMat, 0, 0, 0, boom);
  const stick = new THREE.Group();
  stick.position.set(0, 0, 2.3);
  boom.add(stick);
  b.mesh(painted([[at(new THREE.BoxGeometry(0.16, 0.18, 1.5), 0, 0, 0.75), yellow]]), paintMat, 0, 0, 0, stick);
  const bucket = new THREE.Group();
  bucket.position.set(0, 0, 1.5);
  stick.add(bucket);
  b.mesh(
    painted([
      [at(new THREE.BoxGeometry(0.5, 0.36, 0.3), 0, -0.1, 0.12), 0x3d4350],
      [at(new THREE.BoxGeometry(0.5, 0.06, 0.12), 0, -0.3, 0.3), 0x9aa1ad],
    ]),
    paintMat,
    0,
    0,
    0,
    bucket,
  );
  fix(b, s, root, x, z, 0, -0.03);
  let clock = b.rng.range(0, 10);
  const rate = CONSTRUCTION_TUNING.digRate * Math.PI * 2;
  return (dt) => {
    clock += dt;
    const t = Math.sin(clock * rate);
    boom.rotation.x = -0.55 + 0.18 * t;
    stick.rotation.x = 1.05 - 0.25 * t;
    bucket.rotation.x = 0.4 + 0.45 * Math.sin(clock * rate + 1.2);
    house.rotation.y = (side > 0 ? -Math.PI / 2 : Math.PI / 2) + 0.12 * Math.sin(clock * rate * 0.5);
  };
}

/** The gravel over the dig: a skin drawn on the lumps the wheels feel. */
function gravel(b: Base, shape: ReturnType<typeof roadworkShape>): void {
  const { profile, ctx } = b.env;
  const relief = ctx.physics.relief;
  const nx = 16;
  const nz = Math.max(4, Math.round((shape.digTo - shape.digFrom) / 0.2));
  const x0 = shape.side * (shape.inner - 0.05);
  const x1 = shape.side * (shape.outer + 0.05);
  const positions = new Float32Array((nx + 1) * (nz + 1) * 3);
  const colors = new Float32Array((nx + 1) * (nz + 1) * 3);
  const tones = [0x8d8478, 0x7a7266, 0x9c9488, 0x6b6359, 0xa49a8a].map((c) => new THREE.Color(c));
  const v = new THREE.Vector3();
  for (let j = 0; j <= nz; j++) {
    const z = shape.digFrom - 0.05 + ((shape.digTo - shape.digFrom + 0.1) * j) / nz;
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      b.local(v.set(x, profile.heightAt(z) + relief.heightAt(x, z) + 0.014, z), v);
      const k = j * (nx + 1) + i;
      positions.set([v.x, v.y, v.z], k * 3);
      const tone = tones[b.rng.int(0, tones.length - 1)]!;
      colors.set([tone.r, tone.g, tone.b], k * 3);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const c = a + nx + 1;
      if (shape.side > 0) index.push(a, c, a + 1, a + 1, c, c + 1);
      else index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = b.mesh(geometry, b.own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })));
  mesh.receiveShadow = true;
  mesh.userData.noShadow = true;
}

// ---------------------------------------------------------------- the set piece

export const roadwork: Builder = (b) => {
  const { env } = b;
  const shape = roadworkShape(b.placement, env.halfWidth);
  const side = shape.side;
  const z0 = b.placement.z;
  const T = ROADWORK_TUNING;
  const tape = env.tape;

  // Each part is its own obstacle, let loose when a vehicle nears it rather than all forty metres at once.
  const signs = stage(b);
  const sign = signSpec(env);
  signs.put(sign, side * (env.halfWidth - 0.75), T.signZ + z0, b.rng.range(-0.15, 0.15));
  if (shape.bothSigns) signs.put(sign, -side * (env.halfWidth - 0.75), T.signZ + z0 + 0.4, b.rng.range(-0.15, 0.15));

  // The lane closes: a diagonal of cones, then barricades across the closed lane.
  const taper = stage(b);
  const cone = coneSpec(env);
  const [t0, t1] = T.taper;
  const cones = 6;
  for (let i = 0; i < cones; i++) {
    const t = i / (cones - 1);
    const x = side * (shape.outer - (shape.outer - shape.inner) * t);
    taper.put(cone, x, z0 + t0 + (t1 - t0) * t, b.rng.range(0, 6));
  }
  const barricade = barricadeSpec(env);
  const laneMiddle = (shape.inner + shape.outer) / 2;
  for (const dx of [-0.85, 0.85]) taper.put(barricade, side * (laneMiddle + dx), z0 + T.barricadeZ, b.rng.range(-0.08, 0.08));
  // A cone each side of the gap to the dig, along the lane's edge.
  taper.put(cone, side * shape.inner, z0 + T.barricadeZ + 1.6, b.rng.range(0, 6));

  // The dig, taped off.
  const dig = stage(b);
  const post = postSpec(env);
  const mid = (shape.digFrom + shape.digTo) / 2;
  const corners: Array<[number, number]> = [
    [shape.inner, shape.digFrom],
    [shape.outer, shape.digFrom],
    [shape.inner, mid],
    [shape.inner, shape.digTo],
    [shape.outer, shape.digTo],
  ];
  const posts = corners.map(([x, z]) => dig.put(post, side * x, z, b.rng.range(0, 6)));
  const tie = (prop: Prop): TapeEnd => ({ prop, at: { x: 0, y: T.tapeHeight, z: 0 } });
  const strands: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [2, 3],
    [3, 4],
  ];
  if (tape) {
    for (const [i, j] of strands) tape.string(tie(posts[i]!), tie(posts[j]!), { owner: dig.owner, seed: b.rng.int(0, 0x7fffffff) });
    b.offs.push(() => tape.removeUntouched(dig.owner));
  }
  gravel(b, shape);
  // A wheelbarrow beside the heap, and the toilet at the back.
  const heap = shape.heap;
  const barrowX = Math.abs(heap.x) - shape.inner > shape.outer - Math.abs(heap.x) ? shape.inner + 0.65 : shape.outer - 0.65;
  const spill = [0x8d8478, 0x6b6359, 0xa49a8a].map((color) => bitSpec(env, 'barrow', 'soft', color, [0.06, 0.04, 0.06]));
  dig.put(barrowSpec(env), side * barrowX, heap.z + b.rng.range(-0.6, 0.6), b.rng.range(-0.6, 0.6), 0, (prop) => {
    const from = prop.body.translation();
    const v = prop.body.linvel();
    for (let k = 0; k < 6; k++) scatter(b, b.rng.pick(spill), 1, { x: from.x, y: from.y + 0.5, z: from.z }, { x: v.x, y: v.y + 1.5, z: v.z }, 2.2);
  });
  dig.put(pottySpec(env), side * (shape.outer - 0.65), shape.digTo - 1, Math.PI + b.rng.range(-0.2, 0.2), 0, (prop) =>
    env.props.score('potty', PTS.potty, prop.body.translation(), 'plastic', 'OCCUPIED!'),
  );

  // Back out again after the dig.
  const exit = stage(b);
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    exit.put(cone, side * (shape.inner + (shape.outer - shape.inner) * t), shape.digTo + 1.5 + t * 3, b.rng.range(0, 6));
  }

  // Tape right across the road: everyone gets some.
  if (shape.across !== null && tape) {
    const across = stage(b);
    const reach = env.halfWidth - 0.35;
    const left = across.put(post, -reach, shape.across, b.rng.range(0, 6));
    const right = across.put(post, reach, shape.across, b.rng.range(0, 6));
    tape.string(tie(left), tie(right), { owner: across.owner, seed: b.rng.int(0, 0x7fffffff) });
    b.offs.push(() => tape.removeUntouched(across.owner));
  }

  // The digger, on the verge, where there is one.
  const animate = env.raised === false ? digger(b, dig, side, side * (env.halfWidth / 0.9 + 0.85), mid + b.rng.range(-1.5, 1.5)) : null;

  return animate ? { update: animate } : undefined;
};
