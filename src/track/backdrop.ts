/**
 * The backdrop: a ring of far country round the horizon (hills, a skyline,
 * mesas, alps) and whatever is up in the air (balloons, a blimp, birds, the
 * odd saucer). It travels with the camera, so it is always the same distance
 * away. Looks only.
 *
 * It sits beyond the fog, where everything would be plain fog colour, so its
 * material lets only part of the fog through: more of it towards the foot of
 * the hills, which leaves them standing in mist, and all of it in thick
 * weather, which hides them. The atmosphere needs to know nothing about it.
 */
import * as THREE from 'three';
import { createRng } from '../core/rng';
import { glow, hash3, Sculpt } from './sculpt';
import type { TrackTheme } from './themes';

const RADIUS = 440;

/** `clarity`: how much of a thing shows through on a clear day, 0 to 1. `misty`: mist gathers below this height (metres, of the model). */
function hazy(clarity: number, misty: number | null, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, ...options });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRise;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRise = position.y;');
    const thin = misty === null ? '1.0' : `smoothstep(${(-misty * 0.25).toFixed(1)}, ${misty.toFixed(1)}, vRise)`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRise;')
      .replace('#include <fog_fragment>', `#ifdef USE_FOG\n  float shows = ${clarity.toFixed(2)} * ${thin} * smoothstep(170.0, 320.0, fogFar);\n  gl_FragColor.rgb = mix(fogColor, gl_FragColor.rgb, shows);\n#endif`);
  };
  material.customProgramCacheKey = () => `hazy-${clarity}-${misty}`;
  return material;
}

/** A jagged or rolling ridge right round the horizon. */
function ridge(seed: number, radius: number, foot: number, low: number, high: number, sharp: number, base: number, top: number, cap: number | null): THREE.BufferGeometry {
  const steps = 120;
  const positions: number[] = [];
  const colors: number[] = [];
  const rng = createRng(seed).fork(`ridge-${radius}`);
  const waves = [3, 5, 9, 17].map((n) => ({ n, at: rng.range(0, 6) }));
  const peak = (i: number): number => {
    const a = ((i % steps) / steps) * Math.PI * 2;
    let v = 0;
    waves.forEach(({ n, at }, k) => (v += Math.sin(a * n + at) / (k + 1.6)));
    const spike = hash3(i % steps, 3, radius, seed) * sharp;
    return low + (high - low) * Math.min(1, Math.max(0, 0.5 + v * 0.32 * (1 - sharp * 0.5) + spike - sharp * 0.35));
  };
  const at = (i: number, t: number): [number, number, number] => {
    const a = (i / steps) * Math.PI * 2;
    const wobble = t > 0 && t < 1 ? (hash3(i % steps, t, 0, seed) - 0.5) * 0.1 : 0;
    // Slopes lean back towards the top.
    const r = radius + t * 40;
    return [Math.sin(a) * r, foot + (peak(i) - foot) * Math.min(1, Math.max(0, t + wobble)), Math.cos(a) * r];
  };
  const a = new THREE.Color(base);
  const b = new THREE.Color(top);
  const white = new THREE.Color(cap ?? 0xffffff).multiplyScalar(1.7);
  const tint = new THREE.Color();
  const levels = [0, 0.8, 0.92, 1];
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < levels.length - 1; k++) {
      const p = [at(i, levels[k]!), at(i + 1, levels[k]!), at(i + 1, levels[k + 1]!), at(i, levels[k + 1]!)];
      for (const tri of [[0, 2, 1], [0, 3, 2]]) {
        const mid = tri.reduce((sum, c) => sum + p[c]![1], 0) / 3;
        const rise = (mid - low) / (high - low);
        tint.copy(a).lerp(b, Math.min(1, Math.max(0, rise * 1.3))).multiplyScalar(1.12 + 0.2 * hash3(i, k, tri[1]!, seed));
        if (cap !== null && k > 0 && rise > 0.12 + 0.2 * hash3(i, k, 9, seed)) tint.copy(white);
        for (const c of tri) {
          positions.push(...p[c]!);
          colors.push(tint.r, tint.g, tint.b);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Things standing on the horizon: towers, mesas, a very large teddy's castle. */
function skyline(theme: TrackTheme, seed: number): THREE.BufferGeometry | null {
  const s = new Sculpt(seed % 1000);
  const rng = createRng(seed).fork('skyline');
  const at = (angle: number, r = RADIUS - 30): [number, number, number] => [Math.sin(angle) * r, -20, Math.cos(angle) * r];
  if (theme.id === 'paved') {
    // Downtown, straight ahead and a bit to one side.
    const centre = rng.range(-0.22, 0.22);
    for (let i = 0; i < 34; i++) {
      const off = rng.range(-1, 1);
      const angle = centre + off * 0.42;
      const tall = 48 + (1 - Math.abs(off)) ** 2 * rng.range(20, 74);
      const w = rng.range(9, 17);
      const p = at(angle, RADIUS - rng.range(0, 50));
      const wall = rng.pick([[0x5f7fa8, 0xa9c8e6], [0x7a86a0, 0xc9d3e2], [0x9a7f8f, 0xe0c4c4], [0x4f6f8f, 0x8fb5d0]] as const);
      s.box([w, tall, w], p, wall, { rot: [0, angle, 0] });
      for (let f = 0; f < 5; f++) s.box([w * 0.8, 1.6, w + 0.6], [p[0], p[1] + tall * (0.52 + f * 0.09), p[2]], glow(rng.chance(0.6) ? 0xffe3a0 : 0x4f6f8f, 1.2), { rot: [0, angle, 0] });
      if (rng.chance(0.3)) s.tube(0, w * 0.55, w * 0.9, 4, [p[0], p[1] + tall, p[2]], wall, { rot: [0, angle + Math.PI / 4, 0] });
      else if (rng.chance(0.4)) s.box([0.8, 14, 0.8], [p[0], p[1] + tall, p[2]], 0xd9dde3);
    }
  } else if (theme.id === 'desert') {
    for (let i = 0; i < 13; i++) {
      const angle = (i / 13) * Math.PI * 2 + rng.range(-0.14, 0.14);
      const r = rng.range(16, 42);
      const tall = rng.range(42, 78);
      const p = at(angle, RADIUS - 40);
      s.tube(r * 0.8, r * 1.25, tall * 0.6, 9, p, [0x9c4526, 0xd9794a]);
      s.tube(r * 0.74, r * 0.8, tall * 0.2, 9, [p[0], p[1] + tall * 0.6, p[2]], [0xe9a06a, 0xf2b884]);
      s.tube(r * 0.66, r * 0.74, tall * 0.2, 9, [p[0], p[1] + tall * 0.8, p[2]], [0xb05a34, 0xd07a48]);
    }
  } else if (theme.id === 'toy') {
    // Building blocks the size of towns.
    const colors = [0xe8493f, 0x2f8fd8, 0xffc23d, 0x57b85a, 0x9a6bea];
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const w = rng.range(18, 30);
      const p = at(angle);
      s.box([w, w + 26, w], p, colors[i % 5]!, { rot: [0, angle, 0] });
      if (i % 2) s.gable([w * 1.1, w * 0.6, w], [p[0], p[1] + w + 26, p[2]], colors[(i + 2) % 5]!, { rot: [0, angle, 0] });
      else s.box([w * 0.7, w * 0.7, w * 0.7], [p[0], p[1] + w + 26, p[2]], colors[(i + 1) % 5]!, { rot: [0, angle + 0.4, 0] });
    }
  } else return null;
  return s.done({ ground: 0, grain: 0.05 });
}

function rainbow(): THREE.BufferGeometry {
  const s = new Sculpt(1);
  [0xff5a5a, 0xff9f43, 0xffe14d, 0x63d471, 0x4fb3ff, 0x9a7bff].forEach((color, i) => s.torus(170 - i * 7, 3.6, [0, -30, 0], color, { sides: 4, around: 40, arc: Math.PI }));
  return s.done({ ground: 0, grain: 0.02 });
}

function balloon(seed: number): THREE.BufferGeometry {
  const s = new Sculpt(seed);
  const colors = [[0xe8493f, 0xfff3d6], [0x2f8fd8, 0xffd23f], [0x9a6bea, 0xffb1c8], [0x26b3a6, 0xffffff]][seed % 4]!;
  const segments = 12;
  for (let i = 0; i < segments; i++) {
    const gore = new THREE.SphereGeometry(6, 2, 7, (i / segments) * Math.PI * 2, (Math.PI * 2) / segments, 0, Math.PI * 0.82);
    const p = gore.getAttribute('position');
    for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) p.setXYZ(k, p.getX(k) * (1 + p.getY(k) * 0.05), p.getY(k) * 1.35, p.getZ(k) * (1 + p.getY(k) * 0.05));
    s.add(gore, colors[i % 2]!, [0, 12, 0]);
  }
  s.box([1.9, 1.5, 1.9], [0, 0, 0], [0x7a5233, 0xc79c67]);
  for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) s.box([0.09, 4.8, 0.09], [x, 1.3, z], 0x5b3420, { rot: [z * 0.15, 0, -x * 0.15] });
  s.blob(0.42, [0, 2.1, 0], 0xf6cfa4, { lump: 0 }).blob(0.5, [0.1, 4.4, 0], glow(0xffb84d, 2), { lump: 0.2 });
  return s.done({ ground: 0 });
}

function blimp(): THREE.BufferGeometry {
  const s = new Sculpt(2);
  s.blob([15, 5, 5], [0, 0, 0], [0xc92f26, 0xff7a63], { lump: 0, detail: 3 });
  for (const rot of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) s.add(new THREE.BoxGeometry(4.5, 4, 0.4).translate(-12, 4, 0).rotateX(rot), 0xffd23f);
  s.box([6, 1.8, 2], [0, -6.4, 0], [0xd9dde3, 0xffffff]).box([5, 0.8, 2.1], [0, -5.7, 0], glow(0xffe3a0));
  return s.done({ ground: 0 });
}

function plane(theme: TrackTheme): THREE.BufferGeometry {
  const s = new Sculpt(4);
  if (theme.id === 'toy') {
    // Folded paper.
    s.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([5, 0, 0, -4, 0.6, -3.4, -4, 0.2, -0.3, 5, 0, 0, -4, 0.2, 0.3, -4, 0.6, 3.4, 5, 0, 0, -4, 0.2, -0.3, -4, -1.8, 0, 5, 0, 0, -4, -1.8, 0, -4, 0.2, 0.3], 3)), 0xffffff);
    return s.done({ ground: 0, grain: 0.1 });
  }
  const red = theme.id === 'dirt' ? 0xffc23d : 0xe8493f;
  s.blob([4.2, 0.95, 0.95], [0, 0, 0], red, { lump: 0, detail: 2 });
  for (const y of [-0.5, 1.5]) s.box([1.7, 0.2, 10], [0.9, y, 0], red);
  for (const z of [-3.2, 3.2]) s.box([0.2, 2, 0.2], [0.9, -0.5, z], 0xfff3d6);
  s.box([1.1, 1.7, 0.2], [-3.7, 0.1, 0], red).box([1.1, 0.2, 3.6], [-3.7, 0.2, 0], red).blob(0.5, [-0.4, 1, 0], 0xf6cfa4, { lump: 0 }).box([0.12, 3, 0.3], [4.2, -1.5, 0], 0x2a2c33);
  return s.done({ ground: 0 });
}

function saucer(): THREE.BufferGeometry {
  const s = new Sculpt(5);
  s.tube(2, 5.5, 1.4, 14, [0, 0, 0], [0x8f9bb0, 0xdfe8f2]).tube(5.5, 2.6, 1.2, 14, [0, -1.2, 0], [0x5f6b80, 0x8f9bb0]).blob([2, 1.7, 2], [0, 1.4, 0], glow(0x8cf5c8, 1.3), { lump: 0, detail: 2 });
  for (let i = 0; i < 9; i++) s.blob(0.4, [Math.cos(i * 0.7) * 4.8, -0.1, Math.sin(i * 0.7) * 4.8], glow(i % 2 ? 0xffe06b : 0xff6fb0, 2), { detail: 0, lump: 0 });
  return s.done({ ground: 0 });
}

/** Eight small reindeer would be a lot of triangles. Four. */
function sleigh(): THREE.BufferGeometry {
  const s = new Sculpt(6);
  s.box([3.4, 1.4, 1.8], [-3, 0, 0], [0xb8302a, 0xef5a4a], { taper: 1.15 }).blob([1, 1.1, 0.9], [-3.8, 2, 0], 0xb98a5a, { lump: 0.1 }).blob([0.7, 0.9, 0.7], [-2.2, 1.9, 0], 0xe8332b, { lump: 0 }).blob(0.42, [-2.1, 3, 0], 0xffffff, { lump: 0.1 }).tube(0, 0.4, 0.9, 6, [-2.2, 3.2, 0], 0xe8332b, { rot: [0, 0, 0.4] });
  for (const z of [-0.8, 0.8]) s.box([4.6, 0.16, 0.16], [-2.8, -0.5, z], 0xffc23d);
  for (let i = 0; i < 4; i++) {
    const x = 1.4 + i * 2.5;
    const y = 0.5 + i * 0.35;
    s.blob([0.85, 0.42, 0.38], [x, y, 0], 0x8a5a35, { lump: 0 }).blob([0.36, 0.28, 0.24], [x + 0.95, y + 0.8, 0], 0x8a5a35, { lump: 0 }).box([0.2, 0.8, 0.2], [x + 0.6, y + 0.1, 0], 0x8a5a35);
    for (const [k, lean] of [0.7, 0.4, -0.4, -0.7].entries()) s.box([0.12, 0.95, 0.12], [x + (k < 2 ? 0.5 : -0.5), y - 1, k % 2 ? 0.2 : -0.2], 0x6b4430, { rot: [0, 0, lean] });
    for (const z of [-0.2, 0.2]) s.box([0.08, 0.8, 0.08], [x + 0.85, y + 1, z], 0xf2e6c8, { rot: [z * 2, 0, 0.2] });
    s.blob(i === 3 ? 0.2 : 0.1, [x + 1.32, y + 0.8, 0], i === 3 ? glow(0xff2a2a, 3) : 0x2a1a12, { detail: 0, lump: 0 });
  }
  return s.done({ ground: 0 });
}

function bird(): THREE.BufferGeometry {
  const s = new Sculpt(7);
  s.blob([0.7, 0.2, 0.22], [0, 0, 0], 0x2f3340, { detail: 0, lump: 0 });
  return s.done({ ground: 0 });
}
function wing(side: number): THREE.BufferGeometry {
  const s = new Sculpt(7);
  const tri = [0.35, 0, 0, -0.35, 0, 0, -0.35, 0.05, side * 1.7];
  s.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...tri, ...tri.slice(3, 6), ...tri.slice(0, 3), ...tri.slice(6)], 3)), 0x3a3f4f);
  return s.done({ ground: 0 });
}

/** A long streamer with writing on it, towed behind something. Skipped without a browser. */
function banner(text: string, length: number, height: number, back: string, ink: string): THREE.Mesh | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const wide = Math.min(1024, Math.round((128 * length) / height));
  canvas.width = wide;
  canvas.height = 128;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = back;
  pen.fillRect(0, 0, wide, 128);
  pen.fillStyle = ink;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  let px = 104;
  do pen.font = `900 ${px}px "Arial Black", Impact, sans-serif`;
  while (pen.measureText(text).width > wide * 0.92 && (px -= 3) > 12);
  pen.fillText(text, wide / 2, 68);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = hazy(0.92, null, { map, vertexColors: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(length, height), material);
}

export interface Backdrop {
  readonly object: THREE.Group;
  /** `eye` is where the camera is; `land` the height of the country far ahead, which the horizon stands on; `air` that of the ground nearer by. */
  update(time: number, eye: THREE.Vector3, land: number, air: number): void;
  dispose(): void;
}

export function createBackdrop(theme: TrackTheme, seed: number): Backdrop {
  const object = new THREE.Group();
  object.name = 'backdrop';
  const rng = createRng(seed).fork('backdrop');
  const country = hazy(0.62, 40);
  const nearer = hazy(0.5, 26);
  const sky = hazy(0.92, null);
  const moves: ((time: number) => void)[] = [];
  const far = theme.far;

  /** Whatever flies, which keeps clear of the nearer hills. */
  const aloft = new THREE.Group();
  object.add(aloft);

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = object): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.noShadow = true;
    mesh.frustumCulled = parent !== object;
    parent.add(mesh);
    return mesh;
  };

  // ---- the horizon, back to front
  add(ridge(seed, RADIUS + 20, -240, far.low, far.high, far.sharp, far.base, far.top, far.cap), country);
  add(ridge(seed + 1, RADIUS - 70, -240, far.low * 0.3, far.high * 0.36, far.sharp * 0.4, theme.ground[2], theme.ground[1], null), nearer);
  const towers = skyline(theme, seed);
  if (towers) add(towers, country);
  if (theme.id === 'toy') {
    const arch = add(rainbow(), hazy(0.5, 60));
    arch.position.set(rng.range(-90, 90), 0, RADIUS - 60);
  }

  // ---- up in the air
  const fly = (): THREE.Group => {
    const holder = new THREE.Group();
    aloft.add(holder);
    return holder;
  };
  const balloons = theme.id === 'desert' ? 5 : 3;
  for (let i = 0; i < balloons; i++) {
    const holder = fly();
    add(balloon(rng.int(0, 3)), sky, holder);
    const angle = rng.range(-0.55, 0.55) + (i % 3 === 2 ? Math.PI : 0);
    const r = rng.range(150, 270);
    const y = rng.range(16, 60);
    const start = rng.range(0, 6);
    moves.push((t) => {
      const a = angle + Math.sin(t * 0.021 + start) * 0.16;
      holder.position.set(Math.sin(a) * r, y + Math.sin(t * 0.35 + start) * 2.5, Math.cos(a) * r);
      holder.rotation.y = t * 0.06 + start;
    });
  }

  /** Something crossing the sky ahead from side to side, over and over, with long gaps. */
  const cross = (holder: THREE.Object3D, every: number, y: number, z: number, wobble: number): void => {
    const start = rng.next();
    const way = rng.pick([-1, 1]);
    // Models fly nose towards +x.
    holder.rotation.y = way > 0 ? 0 : Math.PI;
    moves.push((t) => {
      const run = ((t / every + start) % 1) * 2 - 1;
      holder.position.set(way * run * 260, y + Math.sin(t * 0.9) * wobble, z);
      holder.rotation.z = Math.cos(t * 0.9) * wobble * 0.03;
    });
  };

  const trailing = (holder: THREE.Group, text: string, back: string, ink: string): void => {
    const strip = banner(text, 34, 4.4, back, ink);
    if (!strip) return;
    // One each way round, so it always reads forwards.
    for (const turn of [0, Math.PI]) {
      const side = turn ? strip.clone() : strip;
      side.position.set(-26, 0.3, 0);
      side.rotation.y = turn;
      side.userData.noShadow = true;
      holder.add(side);
    }
  };

  const flyer = fly();
  if (theme.id === 'desert') {
    add(saucer(), sky, flyer);
    const start = rng.range(0, 9);
    // It hovers. Then it is somewhere else.
    moves.push((t) => {
      const hop = Math.floor((t + start) / 5);
      const a = (hash3(hop, 1, 1, seed) - 0.5) * 0.9;
      flyer.position.set(Math.sin(a) * 210, 34 + hash3(hop, 2, 1, seed) * 30 + Math.sin(t * 2.2) * 1.2, Math.cos(a) * 210);
      flyer.rotation.set(Math.sin(t * 1.7) * 0.12, t * 1.4, 0);
    });
  } else if (theme.id === 'snow') {
    add(sleigh(), sky, flyer);
    cross(flyer, 46, 46, 180, 2);
  } else {
    add(plane(theme), sky, flyer);
    trailing(flyer, theme.id === 'toy' ? 'CATCH ME IF YOU CAN' : theme.id === 'dirt' ? 'EAT MORE TURNIPS' : 'BRAKES ARE FOR QUITTERS', '#fff3d6', '#c0272d');
    cross(flyer, 52, 42, 200, 1.6);
  }

  const ship = fly();
  add(blimp(), sky, ship);
  const name = banner('SEND IT!', 17, 3.4, '#fff3d6', '#c0272d');
  if (name) for (const side of [-1, 1]) {
    const sign = side > 0 ? name : name.clone();
    sign.position.set(0, 0, side * 5.05);
    sign.rotation.y = side > 0 ? 0 : Math.PI;
    sign.userData.noShadow = true;
    ship.add(sign);
  }
  cross(ship, 150, 72, 250, 1);

  // A skein of birds (vultures, in the desert: they circle).
  const flock = fly();
  const body = bird();
  const left = wing(-1);
  const right = wing(1);
  const flaps: THREE.Object3D[] = [];
  for (let i = 0; i < 7; i++) {
    const one = new THREE.Group();
    const place = i === 0 ? 0 : Math.ceil(i / 2);
    one.position.set(-place * 3.2, rng.range(-0.6, 0.6), (i % 2 ? 1 : -1) * place * 2.6);
    add(body, sky, one);
    flaps.push(add(left, sky, one), add(right, sky, one));
    flock.add(one);
  }
  flock.scale.setScalar(theme.id === 'desert' ? 2 : 1.4);
  moves.push((t) => flaps.forEach((flap, i) => (flap.rotation.x = (i % 2 ? -1 : 1) * Math.sin(t * (theme.id === 'desert' ? 2.4 : 7) + Math.floor(i / 2) * 0.7) * 0.6)));
  if (theme.id === 'desert') {
    moves.push((t) => {
      flock.position.set(Math.cos(t * 0.3) * 26, 52, 170 + Math.sin(t * 0.3) * 26);
      flock.rotation.y = -t * 0.3 - Math.PI / 2;
    });
  } else cross(flock, 38, 58, 160, 2);

  return {
    object,
    update(time, eye, land, air) {
      object.position.set(eye.x, land, eye.z);
      aloft.position.y = air - land;
      for (const move of moves) move(time);
    },
    dispose() {
      const materials = new Set<THREE.Material>();
      object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.geometry.dispose();
        materials.add(child.material as THREE.Material);
      });
      for (const material of materials) {
        (material as THREE.MeshStandardMaterial).map?.dispose();
        material.dispose();
      }
      object.removeFromParent();
    },
  };
}
