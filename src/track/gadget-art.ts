/**
 * What the track toys look like. Nothing in here pushes, senses or collides:
 * gadgets.ts decides what a gadget does and where its moving parts go, and
 * asks this file for the parts.
 *
 * Every part is one painted geometry (many shapes, one draw), made once per
 * track and shared by every copy. To replace a part with a model, put the
 * model's name in `GADGET_MODELS`: it is fitted into the same box as the
 * drawn part, so nothing else has to change.
 */
import * as THREE from 'three';
import type { GadgetEnv } from './gadgets';
import { lathe, painted } from './obstacles';

/** The parts, each with a model from `public/models` (for example `'track/cannon'`), or null to draw it in code. */
export const GADGET_MODELS = {
  arrow: null,
  boosterPad: null,
  boosterLights: null,
  rampPiece: 'kenney-toy-car-kit/track-striped-wide-straight-hill-beginning',
  rampFlag: null,
  bumpPiece: 'kenney-toy-car-kit/track-striped-wide-straight-bump-up',
  bumpSign: null,
  dynamiteCrate: null,
  dynamiteStick: null,
  conveyorFrame: null,
  conveyorRibs: null,
  conveyorLights: null,
  trampolineFrame: null,
  trampolineSheet: null,
  trampolineStar: null,
  fanTower: null,
  fanRotor: null,
  fanHoop: null,
  fanSwirl: null,
  cannonBarrel: null,
  cannonLights: null,
  cannonCarriage: null,
  geyserPool: null,
  geyserRock: null,
  geyserColumn: null,
  geyserCrown: null,
  bumperBody: null,
  bumperCap: null,
  bumperLights: null,
  oilDrum: null,
  penguin: null,
  slingshotPost: null,
  slingshotPouch: null,
  propaneTank: null,
  propaneLamp: null,
  spark: null,
  bubble: null,
} satisfies Record<string, string | null>;

export type GadgetPart = keyof typeof GADGET_MODELS;

const C = {
  ink: 0x23263a,
  steel: 0x5d6780,
  silver: 0xc3cbd9,
  white: 0xfaf6ea,
  cream: 0xffe9b8,
  red: 0xe8333a,
  darkRed: 0xa81e2c,
  orange: 0xff7a1f,
  yellow: 0xffc928,
  gold: 0xf2a91e,
  green: 0x4fae4a,
  teal: 0x16a5a3,
  sky: 0x38b6ff,
  blue: 0x2f62e0,
  navy: 0x24327a,
  wood: 0xb9763a,
  woodLight: 0xdb9c57,
  woodDark: 0x7c4a22,
  rope: 0xe6cf9c,
};

type Finish = 'paint' | 'gloss' | 'glow' | 'water' | 'wind';
type Part = [THREE.BufferGeometry, number];

function material(env: GadgetEnv, finish: Finish): THREE.Material {
  return env.props.material<THREE.Material>(`gadget-${finish}`, () => {
    switch (finish) {
      case 'paint':
        return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75 });
      case 'gloss':
        return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.28, metalness: 0.1 });
      case 'glow':
        // Brighter than white where the colour allows, so the bloom pass picks it up.
        return new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.25, 1.25, 1.25) });
      case 'water':
        return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.2, emissive: 0x2a6f80, transparent: true, opacity: 0.82 });
      case 'wind':
        return new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false });
    }
  });
}

/** One part of a gadget: its model if `GADGET_MODELS` names one, otherwise the shapes `make` draws. */
export function part(env: GadgetEnv, name: GadgetPart, make: () => Part[], finish: Finish = 'paint'): THREE.Group {
  const P = env.props;
  const geometry = P.geometry(`gadget-${name}`, () => painted(make()));
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // Drawn about the middle of its box, which is where a model is fitted.
  const visual = env.ctx.assets.visual(GADGET_MODELS[name], () => P.mesh(geometry, material(env, finish), -centre.x, -centre.y, -centre.z), { size: [size.x, size.y, size.z] });
  visual.position.copy(centre);
  const group = new THREE.Group();
  group.name = name;
  group.add(visual);
  return group;
}

/** A part that is different every time (a log, a puddle). Freed with its gadget. */
export function oneOff(env: GadgetEnv, parts: Part[], finish: Finish = 'paint'): THREE.Mesh {
  return new THREE.Mesh(painted(parts), material(env, finish));
}

// ---------------------------------------------------------------- shapes

interface Pose {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

/** Turn a shape (about z, then x, then y) and move it into place. */
const put = (geometry: THREE.BufferGeometry, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 }: Pose): THREE.BufferGeometry =>
  geometry.rotateZ(rz).rotateX(rx).rotateY(ry).translate(x, y, z);
const box = (w: number, h: number, d: number, pose: Pose = {}): THREE.BufferGeometry => put(new THREE.BoxGeometry(w, h, d), pose);
const cyl = (top: number, bottom: number, h: number, sides: number, pose: Pose = {}): THREE.BufferGeometry => put(new THREE.CylinderGeometry(top, bottom, h, sides), pose);
const ball = (r: number, pose: Pose = {}, detail = 1): THREE.BufferGeometry => put(new THREE.IcosahedronGeometry(r, detail), pose);
const ring = (r: number, tube: number, sides: number, pose: Pose = {}, arc = Math.PI * 2, tubeSides = 5): THREE.BufferGeometry =>
  put(new THREE.TorusGeometry(r, tube, tubeSides, sides, arc), pose);

/** A box with every edge cut off, so it catches the light. */
function chunk(w: number, h: number, d: number, cut: number, pose: Pose = {}): THREE.BufferGeometry {
  const x = w / 2 - cut;
  const y = h / 2 - cut;
  const c = cut * 0.6;
  const corners: Array<[number, number]> = [[x - c, -y], [x, c - y], [x, y - c], [x - c, y], [c - x, y], [-x, y - c], [-x, c - y], [c - x, -y]];
  const shape = new THREE.Shape(corners.map(([a, b]) => new THREE.Vector2(a, b)));
  const depth = d - cut * 2;
  return put(new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: cut, bevelSize: cut, bevelSegments: 1 }).translate(0, 0, -depth / 2), pose);
}

/** An outline of [x, z] points lying flat, `h` thick, its underside at `y`. */
function sheet(outline: Array<[number, number]>, h: number, y = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  return new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y + h, 0);
}

/** An outline of [x, y] points standing up, facing along z, `d` thick. */
function plate(outline: Array<[number, number]>, d: number, pose: Pose = {}): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  return put(new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), pose);
}

const star = (r: number, inner = r * 0.45, points = 5): Array<[number, number]> =>
  Array.from({ length: points * 2 }, (_, i) => {
    const a = (i * Math.PI) / points;
    const at = i % 2 ? inner : r;
    return [Math.sin(a) * at, Math.cos(a) * at];
  });

/** Evenly spaced angles. */
const around = <T>(count: number, make: (angle: number, i: number) => T): T[] => Array.from({ length: count }, (_, i) => make((i / count) * Math.PI * 2, i));

/** A bar along z in slices of two colours. */
const striped = (w: number, h: number, from: number, to: number, slice: number, a: number, b: number, x: number, y: number): Part[] => {
  const count = Math.round((to - from) / slice);
  const d = (to - from) / count;
  return Array.from({ length: count }, (_, i): Part => [box(w, h, d, { x, y, z: from + d * (i + 0.5) }), i % 2 ? b : a]);
};

/** A pipe bent through some points. */
const pipe = (points: Array<[number, number, number]>, r: number, steps = 8, sides = 5): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z))), steps, r, sides);

// ---------------------------------------------------------------- shared bits

/** A glowing arrow a metre wide, lying flat and pointing down the track. Scale it to size. */
export const arrow = (env: GadgetEnv): THREE.Group =>
  part(env, 'arrow', () => [[sheet([[0, 0.38], [0.5, -0.02], [0.5, -0.3], [0, 0.1], [-0.5, -0.3], [-0.5, -0.02]], 0.05), 0xffdc2e]], 'glow');

/** The lit end of a fuse. Spin and scale it to make it fizz. */
export const spark = (env: GadgetEnv): THREE.Group =>
  part(env, 'spark', () => [
    [ball(0.09, {}, 0), 0xfff2a8],
    ...around(6, (a, i): Part => [cyl(0, 0.03, 0.2, 3, { y: 0.14 }).rotateZ(a).rotateY(i), i % 2 ? 0xff9a1f : 0xffe066]),
  ], 'glow');

/** How big something moving along a strip from 0 to 1 is drawn, so it grows in and shrinks away instead of popping. */
export const swell = (t: number): number => Math.max(0.01, Math.min(1, t * 8, (1 - t) * 8));

// ---------------------------------------------------------------- booster

export const boosterPad = (env: GadgetEnv, width: number, length: number): THREE.Group =>
  part(env, 'boosterPad', () => {
    const w = width / 2;
    const parts: Part[] = [
      [sheet([[-w, 0.25], [0.4 - w, 0], [w - 0.4, 0], [w, 0.25], [w, length - 0.25], [w - 0.4, length], [0.4 - w, length], [-w, length - 0.25]], 0.05), C.ink],
      [sheet([[0.6 - w, 0.35], [w - 0.6, 0.35], [w - 0.6, length - 0.35], [0.6 - w, length - 0.35]], 0.02, 0.05), 0x3d2a63],
    ];
    for (const side of [-1, 1]) {
      parts.push([chunk(0.3, 0.16, length - 0.5, 0.05, { x: side * (w - 0.2), y: 0.08, z: length / 2 }), C.red]);
      for (const z of [0.4, length - 0.4]) {
        // Little jet engines on the corners, blowing uphill.
        parts.push([cyl(0.15, 0.2, 0.6, 8, { x: side * (w - 0.2), y: 0.24, z, rx: Math.PI / 2 }), C.silver]);
        parts.push([cyl(0.22, 0.22, 0.12, 8, { x: side * (w - 0.2), y: 0.24, z: z - 0.26, rx: Math.PI / 2 }), C.yellow]);
        parts.push([cyl(0, 0.15, 0.25, 8, { x: side * (w - 0.2), y: 0.24, z: z + 0.42, rx: Math.PI / 2 }), C.red]);
      }
    }
    return parts;
  }, 'gloss');

export const boosterLights = (env: GadgetEnv, width: number, length: number): THREE.Group =>
  part(env, 'boosterLights', () => {
    const w = width / 2;
    return [-1, 1].flatMap((side): Part[] => [
      [box(0.07, 0.05, length - 0.9, { x: side * (w - 0.45), y: 0.08, z: length / 2 }), 0x2fd9ff],
      ...[0.4, length - 0.4].map((z): Part => [cyl(0.13, 0.02, 0.34, 6, { x: side * (w - 0.2), y: 0.24, z: z - 0.46, rx: Math.PI / 2 }), 0xff8a1f]),
    ]);
  }, 'glow');

// ---------------------------------------------------------------- ramp and bump

/** A pennant on a pole for each side of the lip, flying down the track. */
export const rampFlag = (env: GadgetEnv): THREE.Group =>
  part(env, 'rampFlag', () => [
    [cyl(0.05, 0.06, 2.3, 6, { y: 1.15 }), C.white],
    [chunk(0.36, 0.3, 0.36, 0.06, { y: 0.15 }), C.blue],
    [ball(0.11, { y: 2.36 }), C.yellow],
    [plate([[0, 0], [0, 0.8], [0.45, 0.62]], 0.05, { y: 1.42, ry: -Math.PI / 2 }), C.yellow],
    [plate([[0.45, 0.18], [0.45, 0.62], [1.1, 0.36]], 0.05, { y: 1.42, ry: -Math.PI / 2 }), C.orange],
  ]);

/** A little road sign with a picture of a hump. Faces back up the track. */
export const bumpSign = (env: GadgetEnv): THREE.Group =>
  part(env, 'bumpSign', () => [
    [cyl(0.05, 0.06, 1.3, 6, { y: 0.65 }), C.silver],
    [plate(star(0.62, 0.62, 2), 0.06, { y: 1.55 }), C.ink],
    [plate(star(0.54, 0.54, 2), 0.06, { y: 1.55, z: -0.03 }), C.yellow],
    [plate([[-0.3, 0], [-0.17, 0.06], [-0.08, 0.2], [0.08, 0.2], [0.17, 0.06], [0.3, 0], [0.3, -0.07], [-0.3, -0.07]], 0.04, { y: 1.5, z: -0.06 }), C.ink],
  ]);

// ---------------------------------------------------------------- dynamite

const stick = (length: number, pose: Pose = {}): Part[] => {
  const r = 0.13;
  const place = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => put(geometry, pose);
  return [
    [place(cyl(r, r, length, 8)), C.red],
    [place(cyl(r + 0.012, r + 0.012, length * 0.32, 8)), C.cream],
    [place(cyl(r * 0.8, r, 0.05, 8, { y: length / 2 + 0.02 })), C.darkRed],
    [place(cyl(r, r * 0.8, 0.05, 8, { y: -length / 2 - 0.02 })), C.darkRed],
  ];
};

/** One loose stick with a curly fuse, standing on its middle. */
export const dynamiteStick = (env: GadgetEnv): THREE.Group =>
  part(env, 'dynamiteStick', () => [...stick(1), [pipe([[0, 0.5, 0], [0, 0.62, 0], [0.1, 0.7, 0.03], [0.06, 0.8, 0.08]], 0.02, 5, 4), C.rope]]);

/** Where the crate's fuse ends, for the spark. */
export const FUSE_TIP = new THREE.Vector3(0.42, 2.02, -0.1);

export const dynamiteCrate = (env: GadgetEnv): THREE.Group =>
  part(env, 'dynamiteCrate', () => {
    const w = 1.5;
    const h = 0.8;
    const d = 1.1;
    const parts: Part[] = [[box(w - 0.12, h - 0.1, d - 0.12, { y: h / 2 - 0.05 }), 0x4f2d14]];
    for (let row = 0; row < 3; row++) {
      const y = 0.14 + row * 0.26;
      const color = row % 2 ? C.woodLight : C.wood;
      for (const side of [-1, 1]) {
        parts.push([box(w, 0.23, 0.07, { y, z: side * (d / 2 - 0.03) }), color]);
        parts.push([box(0.07, 0.23, d - 0.1, { y, x: side * (w / 2 - 0.03) }), color]);
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push([chunk(0.16, h + 0.06, 0.16, 0.03, { x: (sx * w) / 2, y: h / 2 + 0.03, z: (sz * d) / 2 }), C.woodDark]);
    for (const side of [-1, 1]) {
      // The label, front and back: a cream board that says TNT.
      const board = (g: THREE.BufferGeometry): THREE.BufferGeometry => (side < 0 ? g.rotateY(Math.PI) : g).translate(0, 0.42, side * (d / 2 + 0.03));
      parts.push([board(box(1.08, 0.46, 0.05)), C.cream]);
      for (const x of [-0.34, 0.34]) {
        parts.push([board(box(0.27, 0.08, 0.05, { x, y: 0.12, z: 0.03 })), C.red]);
        parts.push([board(box(0.09, 0.3, 0.05, { x, z: 0.03, y: 0.01 })), C.red]);
      }
      for (const x of [-0.1, 0.1]) parts.push([board(box(0.075, 0.32, 0.05, { x, z: 0.03 })), C.red]);
      parts.push([board(plate([[-0.13, 0.16], [-0.04, 0.16], [0.13, -0.16], [0.04, -0.16]], 0.05, { z: 0.03 })), C.red]);
    }
    // The bundle standing in it, roped together, with an alarm clock wired to the front.
    for (const [x, z, tall] of [[-0.29, 0.1, 1], [0, 0.16, 1.12], [0.29, 0.1, 1], [-0.15, -0.12, 0.94], [0.15, -0.12, 0.94]] as const) parts.push(...stick(tall, { x, y: 0.72 + tall / 2, z }));
    parts.push([put(cyl(0.45, 0.45, 0.08, 10).scale(1, 1, 0.72), { y: 0.95, z: 0.02 }), C.rope]);
    const cy = 1.32;
    const cz = -0.36;
    parts.push([cyl(0.3, 0.3, 0.2, 12, { y: cy, z: cz, rx: Math.PI / 2 }), C.yellow]);
    parts.push([cyl(0.24, 0.24, 0.04, 12, { y: cy, z: cz - 0.1, rx: Math.PI / 2 }), 0xffffff]);
    parts.push([box(0.035, 0.18, 0.03, { y: cy + 0.07, z: cz - 0.13 }), C.ink]);
    parts.push([put(box(0.035, 0.13, 0.03, { y: 0.05 }), { rz: 1.9, y: cy, z: cz - 0.13 }), C.red]);
    for (const side of [-1, 1]) {
      parts.push([put(cyl(0.04, 0.13, 0.12, 8), { x: side * 0.17, y: cy + 0.32, z: cz, rz: -side * 0.5 }), C.gold]);
      parts.push([cyl(0.03, 0.03, 0.12, 5, { x: side * 0.17, y: cy - 0.31, z: cz, rz: side * 0.4 }), C.gold]);
    }
    parts.push([pipe([[0, 1.8, 0.16], [0.05, 1.98, 0.12], [0.22, 2.04, 0], [0.34, 1.94, -0.08], [FUSE_TIP.x, FUSE_TIP.y, FUSE_TIP.z]], 0.025, 8, 4), C.rope]);
    return parts;
  });

// ---------------------------------------------------------------- conveyor

const RIB_STEP = 0.6;
/** The ribs slide by one step and start over, so they look endless. */
export const CONVEYOR_RIB_STEP = RIB_STEP;

export const conveyorFrame = (env: GadgetEnv, width: number, length: number): THREE.Group =>
  part(env, 'conveyorFrame', () => {
    const parts: Part[] = [[box(width, 0.06, length, { y: 0.03, z: length / 2 }), 0x2b2e3b]];
    for (const side of [-1, 1]) {
      const x = side * (width / 2 + 0.15);
      parts.push([box(0.3, 0.2, length + 0.5, { x, y: 0.1, z: length / 2 }), C.steel]);
      parts.push(...striped(0.24, 0.08, -0.2, length + 0.2, 0.6, C.yellow, C.ink, x, 0.24));
      for (const z of [0, length]) parts.push([chunk(0.42, 0.4, 0.8, 0.08, { x, y: 0.2, z }), C.red]);
    }
    for (const z of [0, length]) {
      parts.push([cyl(0.16, 0.16, width, 10, { y: 0.03, z, rz: Math.PI / 2 }), C.silver]);
      for (const x of [-1, 0, 1]) parts.push([cyl(0.175, 0.175, 0.12, 10, { x, y: 0.03, z, rz: Math.PI / 2 }), C.red]);
    }
    return parts;
  }, 'gloss');

export const conveyorRibs = (env: GadgetEnv, width: number, length: number): THREE.Group =>
  part(env, 'conveyorRibs', () => {
    const count = Math.floor((length - 0.4) / RIB_STEP);
    return Array.from({ length: count }, (_, i): Part => [box(width - 0.06, 0.05, 0.14, { y: 0.07, z: 0.2 + i * RIB_STEP }), 0x454a5c]);
  });

/** Running lights down both rails: every third lamp, to be slid along like the ribs. */
export const CONVEYOR_LAMP_STEP = 1.8;
export const conveyorLights = (env: GadgetEnv, width: number, length: number): THREE.Group =>
  part(env, 'conveyorLights', () => {
    const count = Math.floor((length - 0.8) / CONVEYOR_LAMP_STEP);
    return [-1, 1].flatMap((side) => Array.from({ length: count }, (_, i): Part => [box(0.12, 0.06, 0.42, { x: side * (width / 2 + 0.15), y: 0.3, z: 0.6 + i * CONVEYOR_LAMP_STEP }), 0x7dff5a]));
  }, 'glow');

// ---------------------------------------------------------------- trampoline

/** A point `r` (0 to 1) of the way out to the edge of a rounded square with half sizes w and d. */
const squircle = (angle: number, r: number, w: number, d: number): [number, number] => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = r / (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (1 / 5);
  return [c * k * w, s * k * d];
};

export const trampolineFrame = (env: GadgetEnv, width: number, length: number): THREE.Group =>
  part(env, 'trampolineFrame', () => {
    const w = width / 2;
    const d = length / 2;
    const parts: Part[] = [];
    const segments = 24;
    // Padded rim: a bevelled band in alternating colours.
    for (let i = 0; i < segments; i++) {
      const corner = (k: number, r: number): [number, number] => squircle(((i + k) / segments) * Math.PI * 2, r, w, d);
      const outline = [corner(0, 1), corner(1, 1), corner(1, 0.84), corner(0, 0.84)];
      parts.push([sheet(outline, 0.12), i % 4 < 2 ? C.blue : C.sky]);
      parts.push([sheet([corner(0, 0.97), corner(1, 0.97), corner(1, 0.87), corner(0, 0.87)], 0.05, 0.12), i % 4 < 2 ? 0x4c7ff5 : 0x7fd2ff]);
    }
    // Springs between rim and sheet.
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const [x0, z0] = squircle(a, 0.85, w, d);
      const [x1, z1] = squircle(a, 0.74, w, d);
      parts.push([box(Math.hypot(x1 - x0, z1 - z0), 0.05, 0.06, { x: (x0 + x1) / 2, y: 0.09, z: (z0 + z1) / 2, ry: -Math.atan2(z1 - z0, x1 - x0) }), C.silver]);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [x, z] = squircle(Math.atan2(sz, sx), 0.93, w, d);
      parts.push([cyl(0.26, 0.34, 0.24, 8, { x, y: 0.12, z }), C.yellow]);
      parts.push([ball(0.15, { x, y: 0.26, z }), C.red]);
    }
    return parts;
  }, 'gloss');

/**
 * The sheet, as a bowl one metre deep: its rim at y = 0 and its middle at
 * y = 1. Scale y by how far it is stretched up (or, negative, down).
 */
export const trampolineSheet = (env: GadgetEnv, width: number, length: number): THREE.Group =>
  part(env, 'trampolineSheet', () => {
    const rings: Array<[number, number, number]> = [[0, 0.3, C.red], [0.3, 0.42, C.white], [0.42, 0.62, C.red], [0.62, 0.72, C.white], [0.72, 1, C.navy]];
    const w = (width / 2) * 0.76;
    const d = (length / 2) * 0.76;
    const lift = (r: number): number => (1 - r * r) ** 2;
    return rings.map(([r0, r1, color]): Part => {
      const positions: number[] = [];
      const segments = 24;
      for (let i = 0; i < segments; i++) {
        const p = (k: number, r: number): number[] => {
          const [x, z] = squircle(((i + k) / segments) * Math.PI * 2, r, w, d);
          return [x, lift(r), z];
        };
        positions.push(...p(0, r0), ...p(1, r1), ...p(0, r1));
        if (r0 > 0) positions.push(...p(0, r0), ...p(1, r0), ...p(1, r1));
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
      geometry.computeVertexNormals();
      return [geometry, color];
    });
  });

export const trampolineStar = (env: GadgetEnv): THREE.Group => part(env, 'trampolineStar', () => [[sheet(star(0.55), 0.03), C.yellow]]);

// ---------------------------------------------------------------- wind tunnel

const FAN_Y = 4.2;

/** A giant desk fan without its blades. Its hub is `FAN_Y` up; it blows along +z. */
export const fanTower = (env: GadgetEnv): THREE.Group =>
  part(env, 'fanTower', () => {
    const parts: Part[] = [
      [cyl(1.05, 1.35, 0.4, 12, { y: 0.2 }), C.teal],
      [cyl(1.4, 1.5, 0.16, 12, { y: 0.02 }), C.ink],
      [cyl(0.2, 0.34, 3.6, 8, { y: 2.1, z: -0.35 }), C.white],
      [cyl(0.36, 0.36, 0.25, 8, { y: 1, z: -0.35 }), C.teal],
      // The motor.
      [cyl(0.6, 0.42, 1.1, 10, { y: FAN_Y, z: -0.55, rx: Math.PI / 2 }), C.teal],
      [cyl(0.3, 0.1, 0.25, 8, { y: FAN_Y, z: -1.2, rx: Math.PI / 2 }), C.white],
      // The cage: a fat rim, two wire rings and the spokes, front and back.
      [ring(2.6, 0.2, 20, { y: FAN_Y, z: 0.2 }), C.red],
    ];
    // Buttons on the foot: off, breezy, silly.
    for (const [i, color] of [C.white, C.yellow, C.red].entries()) parts.push([cyl(0.13, 0.15, 0.16, 8, { x: (i - 1) * 0.42, y: 0.44, z: -0.75 }), color]);
    for (const [z, bow] of [[0.2, 0.42], [0.2, -0.42]] as const) {
      parts.push([ring(1.75, 0.035, 16, { y: FAN_Y, z: z + bow * 0.75 }, Math.PI * 2, 4), C.silver]);
      parts.push([ring(0.9, 0.035, 12, { y: FAN_Y, z: z + bow }, Math.PI * 2, 4), C.silver]);
      for (const a of around(12, (angle) => angle)) {
        const at3 = (r: number, dz: number): [number, number, number] => [Math.sin(a) * r, FAN_Y + Math.cos(a) * r, z + dz];
        parts.push([pipe([at3(0.35, bow * 1.05), at3(0.9, bow), at3(1.75, bow * 0.75), at3(2.6, 0)], 0.03, 4, 3), C.silver]);
      }
    }
    parts.push([cyl(0.42, 0.42, 0.08, 10, { y: FAN_Y, z: 0.66, rx: Math.PI / 2 }), C.yellow]);
    parts.push([plate(star(0.32), 0.06, { y: FAN_Y, z: 0.72 }), C.red]);
    return parts;
  });

/** The blades, centred on the hub. Spin it about z. */
export const fanRotor = (env: GadgetEnv): THREE.Group =>
  part(env, 'fanRotor', () => {
    const blade: Array<[number, number]> = [[-0.18, 0.3], [-0.62, 1.1], [-0.72, 1.8], [-0.3, 2.25], [0.42, 2.2], [0.62, 1.6], [0.35, 0.9], [0.18, 0.3]];
    const colors = [C.yellow, C.sky, C.orange, C.white, C.green];
    return [
      ...around(5, (angle, i): Part => [plate(blade, 0.05, { ry: 0.32 }).rotateZ(-angle), colors[i]!]),
      [cyl(0.36, 0.42, 0.34, 10, { rx: Math.PI / 2 }), C.ink],
    ];
  }, 'gloss');

export const FAN_HUB = new THREE.Vector3(0, FAN_Y, 0.2);

/** One hoop of the tunnel, in candy stripes with a lamp on every other stripe. */
export const fanHoop = (env: GadgetEnv, radius: number): THREE.Group =>
  part(env, 'fanHoop', () => {
    const count = 24;
    const arc = (Math.PI * 2) / count;
    return Array.from({ length: count }, (_, i): Part[] => {
      const a = (i + 0.5) * arc;
      return [
        [put(new THREE.TorusGeometry(radius, 0.26, 6, 1, arc), { rz: i * arc }), i % 2 ? C.white : C.sky],
        ...(i % 2 ? [] : ([[ball(0.16, { x: Math.cos(a) * (radius - 0.05), y: Math.sin(a) * (radius - 0.05), z: -0.24 }, 0), C.yellow]] as Part[])),
      ];
    }).flat();
  });

/** A curl of cartoon wind. */
export const fanSwirl = (env: GadgetEnv): THREE.Group =>
  part(env, 'fanSwirl', () => {
    const curl: Array<[number, number, number]> = [[0, 0, -1.7], [0, 0, -0.5]];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI * 1.7;
      const r = 0.4 - i * 0.028;
      curl.push([0, 0.4 - Math.cos(a) * r, 0.2 + Math.sin(a) * r]);
    }
    return [[pipe(curl, 0.045, 24, 4), 0xffffff]];
  }, 'wind');

// ---------------------------------------------------------------- cannon

/**
 * The barrel, with a face: +y runs from the mouth (which swallows vehicles)
 * to the muzzle, -z is up. The bore is `R` all the way through.
 */
export const cannonBarrel = (env: GadgetEnv, R: number, length: number): THREE.Group =>
  part(env, 'cannonBarrel', () => {
    const h = length / 2;
    const sides = 16;
    const wall = 0.18;
    const parts: Part[] = [];
    // Outside: the body in broad bands.
    const bands: Array<[number, number, number, number, number]> = [
      [-h - 0.1, -h * 0.5, 0.34, 0.3, C.teal],
      [-h * 0.5, h * 0.35, 0.3, 0.2, C.navy],
      [h * 0.35, h - 0.5, 0.2, wall, C.teal],
      [h - 0.5, h, 0.36, 0.42, C.red],
    ];
    for (const [y0, y1, r0, r1, color] of bands) parts.push([lathe([[R + r0, y0], [R + r1, y1]], sides), color]);
    for (const [y, r] of [[-h * 0.5, 0.32], [h * 0.35, 0.22], [h - 0.5, 0.3]] as const) parts.push([ring(R + r, 0.1, sides, { y, rx: Math.PI / 2 }), C.gold]);
    parts.push([ring(R + 0.2, 0.24, sides, { y: h, rx: Math.PI / 2 }), C.gold]);
    // Inside: throat red, then stripes that rush past.
    const inner = 8;
    for (let i = 0; i < inner; i++) {
      const y0 = -h + (i / inner) * length;
      parts.push([lathe([[R, y0 + length / inner], [R, y0]], sides), i % 2 ? 0x6b1230 : 0x94203c]);
    }
    // The gaping mouth: gums, lips and teeth.
    const lip = -h - 1.2;
    parts.push([lathe([[R, -h], [R + 0.62, lip]], sides), 0xd8405a]);
    parts.push([lathe([[R + 0.62, lip], [R + 0.34, -h - 0.1]], sides), C.teal]);
    parts.push([ring(R + 0.64, 0.2, sides, { y: lip, rx: Math.PI / 2 }), C.red]);
    for (const a of around(sides, (angle) => angle + Math.PI / sides)) {
      // Leaning in over the opening.
      parts.push([put(cyl(0, 0.27, 0.85, 4, { y: 0.4 }), { rx: Math.PI + 0.95, y: lip + 0.05, z: R + 0.6 }).rotateY(a), 0xffffff]);
    }
    // Eyes on top, not quite looking the same way, under cross eyebrows.
    for (const side of [-1, 1]) {
      const x = side * 0.62;
      const z = -(R + 1);
      const y = lip + 0.6;
      parts.push([ball(0.6, { x, y, z }), 0xffffff]);
      parts.push([cyl(0.24, 0.24, 0.1, 10, { x: x - side * 0.1, y: y - 0.55, z: z + (side > 0 ? -0.08 : 0.08) }), C.ink]);
      parts.push([chunk(0.85, 0.3, 0.2, 0.05, { x, y: y - 0.32, z: z - 0.42 }), C.navy]);
    }
    // Gold stars down both flanks.
    for (const side of [-1, 1]) for (const y of [-h * 0.2, h * 0.12]) parts.push([plate(star(0.42), 0.08).rotateX(-Math.PI / 2).rotateZ((-side * Math.PI) / 2).translate(side * (R + 0.26), y, 0), C.yellow]);
    return parts;
  }, 'gloss');

/** Rings of light down the bore. */
export const cannonLights = (env: GadgetEnv, R: number, length: number): THREE.Group =>
  part(env, 'cannonLights', () => [0.12, 0.37, 0.62, 0.87].map((t, i): Part => [ring(R - 0.02, 0.05, 16, { y: (t - 0.5) * length, rx: Math.PI / 2 }), i % 2 ? 0xff7a1f : 0xffd23f]), 'glow');

/** Wheels and cradle. `under(z)` is the height of the barrel's underside `z` metres down from its mouth. */
export const cannonCarriage = (env: GadgetEnv, R: number, length: number, under: (z: number) => number): THREE.Group =>
  part(env, 'cannonCarriage', () => {
    const parts: Part[] = [];
    const wheelZ = length * 0.56;
    const r = 1.3;
    for (const side of [-1, 1]) {
      const x = side * (R + 0.52);
      parts.push([ring(r - 0.12, 0.14, 14, { x, y: r, z: wheelZ, ry: Math.PI / 2 }), C.red]);
      parts.push([ring(r - 0.02, 0.07, 14, { x: x + side * 0.1, y: r, z: wheelZ, ry: Math.PI / 2 }, Math.PI * 2, 4), C.gold]);
      for (let i = 0; i < 4; i++) parts.push([box(0.12, r * 2 - 0.3, 0.17, { rx: (i * Math.PI) / 4, x, y: r, z: wheelZ }), C.woodLight]);
      parts.push([cyl(0.26, 0.26, 0.34, 10, { x, y: r, z: wheelZ, rz: Math.PI / 2 }), C.gold]);
    }
    for (const t of [0.45, 0.9]) {
      const z = length * t;
      const h = under(z) + 0.1;
      if (h < 0.3) continue;
      parts.push([chunk(R * 1.7, 0.24, 0.8, 0.05, { y: 0.12, z }), C.woodDark]);
      parts.push([chunk(R * 1.5, 0.26, 0.6, 0.05, { y: h - 0.13, z }), C.wood]);
      for (const side of [-1, 1]) parts.push([box(0.26, h, 0.36, { x: side * R * 0.55, y: h / 2, z }), C.woodLight]);
    }
    return parts;
  });

// ---------------------------------------------------------------- geyser

export const geyserPool = (env: GadgetEnv): THREE.Group =>
  part(env, 'geyserPool', () => {
    const terrace = (outer: number, inner: number, low: number, high: number, color: number): Part => [lathe([[outer, low], [(outer + inner) / 2, high], [inner, high]], 14), color];
    return [
      terrace(2.75, 2.35, -0.02, 0.07, 0xc96a2b),
      terrace(2.45, 2.1, 0.02, 0.13, 0xf09a3c),
      terrace(2.2, 1.85, 0.06, 0.19, 0xffd876),
      terrace(1.95, 1.6, 0.1, 0.24, 0xf6f0d2),
      [cyl(1.72, 1.72, 0.04, 14, { y: 0.13 }), 0x6fe3c8],
      [cyl(1.4, 1.4, 0.04, 12, { y: 0.15 }), 0x2ec4d8],
      [cyl(1, 1, 0.04, 12, { y: 0.17 }), 0x1583c9],
      [cyl(0.6, 0.6, 0.04, 10, { y: 0.19 }), 0x123f86],
    ];
  }, 'gloss');

/** A boulder about a metre and a half across. */
export const geyserRock = (env: GadgetEnv): THREE.Group =>
  part(env, 'geyserRock', () => [
    [ball(1, {}, 0).scale(1, 0.75, 1), 0x8b8fa6],
    [ball(0.62, { x: 0.5, y: -0.2, z: 0.5 }, 0), 0xa9adc0],
    [ball(0.6, { x: -0.1, y: 0.42, z: 0.05 }, 0).scale(1.1, 0.75, 1.1), 0xf2c063],
  ]);

/** The jet, one metre tall. Scale y to its height. */
export const geyserColumn = (env: GadgetEnv): THREE.Group =>
  part(env, 'geyserColumn', () => {
    const parts: Part[] = [[lathe([[1.5, 0], [1.05, 0.08], [1.15, 0.2], [0.85, 0.34], [1, 0.5], [0.75, 0.64], [0.95, 0.8], [0.7, 0.92], [0.9, 1]], 9), 0x8fe6fa]];
    for (const a of around(5, (angle) => angle)) parts.push([put(cyl(0.12, 0.3, 0.96, 4), { x: 1.02, y: 0.48 }).rotateY(a), 0xffffff]);
    return parts;
  }, 'water');

/** The burst of spray riding on top of the jet. */
export const geyserCrown = (env: GadgetEnv): THREE.Group =>
  part(env, 'geyserCrown', () => [
    [ball(1.25), 0xffffff],
    ...around(8, (a, i): Part => [ball(i % 2 ? 0.55 : 0.75, { x: Math.sin(a) * 1.35, y: i % 2 ? 0.2 : -0.35, z: Math.cos(a) * 1.35 }, 0), i % 2 ? 0xffffff : 0xbdf0fc]),
  ], 'water');

export const bubble = (env: GadgetEnv): THREE.Group => part(env, 'bubble', () => [[ball(0.2), 0xe8fbff]], 'water');

// ---------------------------------------------------------------- pinball bumper

export const bumperBody = (env: GadgetEnv): THREE.Group =>
  part(env, 'bumperBody', () => [
    [cyl(1, 1.08, 0.14, 16, { y: 0.07 }), C.ink],
    [cyl(0.92, 1, 0.1, 16, { y: 0.19 }), C.gold],
    [cyl(0.74, 0.8, 0.9, 16, { y: 0.65 }), C.white],
    ...around(8, (a): Part => [box(0.2, 0.62, 0.05, { z: 0.78 }).rotateY(a).translate(0, 0.6, 0), C.red]),
    [ring(0.86, 0.1, 16, { y: 0.98, rx: Math.PI / 2 }), C.silver],
  ], 'gloss');

/** The mushroom cap, standing on y = 0. */
export const bumperCap = (env: GadgetEnv): THREE.Group =>
  part(env, 'bumperCap', () => [
    [lathe([[0, 0], [0.8, 0], [1.06, 0.1], [1.06, 0.2]], 16), C.darkRed],
    [lathe([[1.06, 0.2], [0.94, 0.36], [0.7, 0.46]], 16), C.red],
    [lathe([[0.7, 0.46], [0.66, 0.5], [0, 0.52]], 16), C.white],
    [sheet(star(0.56), 0.05, 0.5), C.yellow],
  ], 'gloss');

/** The lamps under the cap's brim, and the ring of light. */
export const bumperLights = (env: GadgetEnv): THREE.Group =>
  part(env, 'bumperLights', () => [
    [ring(0.9, 0.06, 16, { y: 0.32, rx: Math.PI / 2 }), 0xff5a3c],
    ...around(10, (a): Part => [ball(0.09, { x: Math.sin(a) * 0.96, y: 1.06, z: Math.cos(a) * 0.96 }, 0), 0xffe066]),
  ], 'glow');

// ---------------------------------------------------------------- log

/** A log along x with somebody living in it. */
export function log(env: GadgetEnv, length: number, r: number): THREE.Mesh {
  const lie = Math.PI / 2;
  const parts: Part[] = [
    [cyl(r, r * 1.08, length, 9, { rz: lie }), 0x8a5429],
    // Ridges of bark.
    ...Array.from({ length: 7 }, (_, i): Part => {
      const a = i * 0.9 + 0.3;
      const long = length * (0.35 + ((i * 37) % 10) / 30);
      return [box(long, r * 0.16, r * 0.3, { y: r * 0.98 }).rotateX(a).translate((((i * 53) % 10) / 10 - 0.45) * (length - long), 0, 0), i % 2 ? 0x6b3d1b : 0x9f6635];
    }),
    // Moss along the top.
    ...[-0.3, -0.18, 0.02].map((t, i): Part => [ball(r * (0.75 - i * 0.1), { x: t * length, y: r * 0.55, z: r * 0.15 }, 0).scale(1, 0.95, 1), i % 2 ? 0x7cc24a : 0x5fa53a]),
    // A sawn-off branch.
    [cyl(r * 0.24, r * 0.32, r * 1.5, 6, { x: length * 0.2, y: r * 1.3, rz: -0.35 }), 0x7a4722],
    [cyl(r * 0.2, r * 0.2, 0.02, 6, { y: r * 0.76 }).rotateZ(-0.35).translate(length * 0.2, r * 1.3, 0), 0xf0c98a],
  ];
  // Rings at both ends.
  for (const end of [-1, 1]) {
    for (const [k, color] of [[0.94, 0xf0c98a], [0.7, 0xc98d4b], [0.5, 0xf0c98a], [0.22, 0xb0722f]] as const) {
      parts.push([cyl(r * k, r * k, 0.03, 9, { rz: lie, x: end * (length / 2 + 0.03 - k * 0.02) }), color]);
    }
  }
  // Toadstools.
  for (const [x, size] of [[0.38, 1], [0.43, 0.65]] as const) {
    parts.push([cyl(r * 0.13 * size, r * 0.17 * size, r * 0.7 * size, 6, { x: x * length, y: r * (0.9 + 0.35 * size) }), C.white]);
    parts.push([cyl(r * 0.12 * size, r * 0.5 * size, r * 0.4 * size, 8, { x: x * length, y: r * (0.9 + 0.8 * size) }), C.red]);
    for (const a of around(4, (angle) => angle)) parts.push([ball(r * 0.08 * size, { x: x * length + Math.sin(a) * r * 0.3 * size, y: r * (0.9 + 0.84 * size), z: Math.cos(a) * r * 0.3 * size }, 0), 0xffffff]);
  }
  // Two wide eyes in a knot-hole, watching what is coming.
  const hole = -length * 0.02;
  parts.push([cyl(r * 0.62, r * 0.7, 0.05, 10, { rx: lie }).scale(1.5, 1, 1).translate(hole, r * 0.2, -r * 0.98), 0x5a3216]);
  parts.push([cyl(r * 0.5, r * 0.5, 0.05, 10, { rx: lie }).scale(1.5, 1, 1).translate(hole, r * 0.2, -r * 1.03), 0x1d100a]);
  for (const side of [-1, 1]) {
    parts.push([ball(r * 0.3, { x: hole + side * r * 0.32, y: r * 0.22, z: -r * 1.02 }), 0xffffff]);
    parts.push([ball(r * 0.13, { x: hole + side * r * 0.29, y: r * 0.24, z: -r * 1.28 }), 0x111111]);
  }
  return oneOff(env, parts);
}

// ---------------------------------------------------------------- slicks

/** The edge of a spill `width` by `length`: `wobble(i)` (0 to 1) says how far each point is drawn in. */
export function spillOutline(width: number, length: number, wobble: (i: number) => number): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  const add = (x: number, z: number, nx: number, nz: number): void => {
    const pull = 0.7 * wobble(points.length);
    points.push([x + nx * pull, z + nz * pull]);
  };
  const across = 7;
  const along = 10;
  const w = width / 2;
  for (let i = 0; i < across; i++) add(-w + ((i + 0.5) / across) * width, 0, 0, 1);
  for (let i = 0; i < along; i++) add(w, ((i + 0.5) / along) * length, -1, 0);
  for (let i = 0; i < across; i++) add(w - ((i + 0.5) / across) * width, length, 0, -1);
  for (let i = 0; i < along; i++) add(-w, length - ((i + 0.5) / along) * length, 1, 0);
  return points;
}

/** An irregular blob of [x, z] points about its own middle. */
export const spillBlob = (x: number, z: number, sx: number, sz: number, turn: number, sides: number): Array<[number, number]> =>
  around(sides, (a) => {
    const r = 1 + 0.12 * Math.sin(a * 2 + turn * 5) + 0.07 * Math.sin(a * 3 + turn * 9);
    const px = Math.cos(a) * r * sx;
    const pz = Math.sin(a) * r * sz;
    return [x + px * Math.cos(turn) + pz * Math.sin(turn), z - px * Math.sin(turn) + pz * Math.cos(turn)];
  });

export { sheet as spill, painted as paintedSpill };

/** A knocked-over drum glugging its last over the edge, its open end towards +x. */
export const oilDrum = (env: GadgetEnv): THREE.Group =>
  part(env, 'oilDrum', () => {
    const lie = Math.PI / 2;
    return [
      [cyl(0.42, 0.42, 1.15, 12, { rz: lie, y: 0.42 }), C.yellow],
      [cyl(0.43, 0.43, 0.36, 12, { rz: lie, y: 0.42 }), C.ink],
      ...[-0.56, -0.2, 0.2, 0.56].map((x): Part => [ring(0.43, 0.035, 12, { x, y: 0.42, ry: lie }, Math.PI * 2, 4), C.steel]),
      [cyl(0.12, 0.12, 0.05, 8, { rz: lie, x: 0.59, y: 0.24 }), 0x0d0b14],
      [pipe([[0.58, 0.24, 0], [0.72, 0.16, 0], [0.8, -0.1, 0], [0.82, -0.4, 0]], 0.07, 6, 6), 0x15121f],
    ];
  }, 'gloss');

/** Somebody who came for the ice. Faces +x. */
export const penguin = (env: GadgetEnv): THREE.Group =>
  part(env, 'penguin', () => [
    [ball(0.34, { y: 0.4 }).scale(1, 1.18, 1), 0x2a3050],
    [ball(0.28, { x: 0.12, y: 0.37 }).scale(1, 1.15, 0.95), 0xffffff],
    [ball(0.24, { y: 0.88 }), 0x2a3050],
    [ball(0.15, { x: 0.12, y: 0.86, z: 0.07 }), 0xffffff],
    [ball(0.15, { x: 0.12, y: 0.86, z: -0.07 }), 0xffffff],
    [cyl(0, 0.07, 0.2, 5, { rz: -Math.PI / 2, x: 0.32, y: 0.84 }), C.orange],
    ...[-1, 1].flatMap((side): Part[] => [
      [ball(0.035, { x: 0.255, y: 0.92, z: side * 0.08 }, 0), 0x0b0b12],
      [box(0.1, 0.42, 0.06, { rx: -side * 0.5, y: 0.5, z: side * 0.37 }), 0x2a3050],
      [box(0.26, 0.05, 0.15, { x: 0.1, y: 0.025, z: side * 0.13 }), C.orange],
    ]),
    // Dressed for it.
    [ring(0.2, 0.065, 9, { y: 0.7, rx: Math.PI / 2 }), C.red],
    [box(0.06, 0.3, 0.1, { x: 0.24, y: 0.56, z: 0.12, rz: 0.15 }), C.red],
  ]);

// ---------------------------------------------------------------- slingshot

/** One post, `tall` high to the middle of its knob, with the band tied on at `tie`. */
export const slingshotPost = (env: GadgetEnv, tall: number, tie: number): THREE.Group =>
  part(env, 'slingshotPost', () => [
    [cyl(0.2, 0.3, tall, 8, { y: tall / 2 }), C.wood],
    ...[0.42, 1.3, 1.85].map((y, i): Part => [cyl(0.27 - i * 0.02, 0.29 - i * 0.02, 0.1, 8, { y }), C.woodDark]),
    ...around(6, (a, i): Part => [ball(0.2, { x: Math.sin(a) * 0.3, y: 0.08, z: Math.cos(a) * 0.3 }, 0), i % 2 ? 0x8b8fa6 : 0xa9adc0]),
    // The band's knot.
    ...[-0.13, 0, 0.13].map((dy, i): Part => [ring(0.27, 0.07, 9, { y: tie + dy, rx: Math.PI / 2 + (i - 1) * 0.12 }), i === 1 ? C.darkRed : C.red]),
    [cyl(0.28, 0.2, 0.14, 8, { y: tall - 0.24 }), C.gold],
    [ball(0.32, { y: tall }), C.yellow],
    ...around(6, (a): Part => [cyl(0, 0.08, 0.2, 4, { y: 0.36 }).rotateX(Math.PI / 2).rotateY(a).translate(0, tall, 0), C.red]),
    [cyl(0, 0.09, 0.24, 4, { y: tall + 0.38 }), C.red],
  ]);

export const slingshotPouch = (env: GadgetEnv): THREE.Group =>
  part(env, 'slingshotPouch', () => [
    [chunk(0.8, 0.56, 0.22, 0.08), 0x7a4a2a],
    [chunk(0.56, 0.36, 0.1, 0.04, { z: -0.1 }), 0xa66a3c],
    ...[-1, 1].flatMap((side) => [-0.16, 0, 0.16].map((y): Part => [box(0.09, 0.04, 0.04, { x: side * 0.33, y, z: -0.12 }), C.cream])),
    [plate(star(0.15), 0.04, { z: -0.16 }), C.yellow],
  ]);

// ---------------------------------------------------------------- propane tank

export const propaneTank = (env: GadgetEnv, white: boolean): THREE.Group => {
  const flame: Array<[number, number]> = [[0, 0.24], [0.1, 0.08], [0.16, 0.12], [0.17, -0.08], [0.08, -0.2], [-0.08, -0.2], [-0.17, -0.08], [-0.13, 0.06], [-0.06, 0.02]];
  const group = part(env, 'propaneTank', () => [
    [cyl(0.42, 0.5, 0.16, 12, { y: 0.08 }), C.ink],
    [lathe([[0.4, 0.12], [0.6, 0.28], [0.62, 0.42]], 12), C.silver],
    [lathe([[0.62, 0.42], [0.62, 1.22]], 12), 0xffffff],
    [lathe([[0.62, 1.22], [0.58, 1.42], [0.4, 1.6], [0, 1.68]], 12), C.silver],
    [ring(0.63, 0.04, 12, { y: 0.42, rx: Math.PI / 2 }, Math.PI * 2, 4), C.steel],
    [ring(0.63, 0.04, 12, { y: 1.22, rx: Math.PI / 2 }, Math.PI * 2, 4), C.steel],
    // The collar round the valve, with hand-holds.
    ...around(4, (a): Part => [box(0.36, 0.34, 0.05, { y: 1.76, z: 0.33 }).rotateY(a), C.steel]),
    [cyl(0.09, 0.11, 0.36, 6, { y: 1.8 }), C.gold],
    [ring(0.15, 0.045, 8, { y: 2, rx: Math.PI / 2 }), C.red],
    // Flame signs, front and back.
    ...[-1, 1].flatMap((side): Part[] => [
      [plate(star(0.42, 0.42, 2), 0.04, { y: 0.82, z: side * 0.63 }), C.ink],
      [plate(star(0.36, 0.36, 2), 0.04, { y: 0.82, z: side * 0.65 }), C.yellow],
      [plate(flame, 0.03, { y: 0.8, z: side * 0.68 }), C.red],
    ]),
  ], 'gloss');
  // Two paint jobs from one part: a coloured sleeve over the white one.
  if (!white && !GADGET_MODELS.propaneTank) {
    const P = env.props;
    group.add(P.mesh(P.geometry('gadget-propane-sleeve', () => painted([[lathe([[0.63, 0.44], [0.63, 1.2]], 12), C.red]])), material(env, 'gloss')));
  }
  return group;
};

/** The warning lamp on a tank. */
export const propaneLamp = (env: GadgetEnv): THREE.Group => part(env, 'propaneLamp', () => [[ball(0.12), 0xff3b2f]], 'glow');
