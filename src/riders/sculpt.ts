/**
 * Sculpts a low-poly character: simple shapes and lofted tubes, each face one
 * flat colour, all merged into a single skinned mesh (one draw call). Work in
 * the model's space in the bind pose: metres, Y up, facing +Z, arms straight
 * out along X.
 */
import * as THREE from 'three';
import type { Skeleton } from './skeleton';

/** An sRGB hex colour, or one worked out from where a face's middle is (in the shape's own space before it is placed). */
export type Paint = number | ((x: number, y: number, z: number) => number);
export type Vec = readonly [number, number, number];
/** Bone and weight pairs, at most four. */
type Weights = Array<[string, number]>;

/** One cross-section of a loft: how far along it is, its two radii, and where its middle is. */
export interface Ring {
  at: number;
  r: readonly [number, number];
  /** Middle of the ring, across the axis. Default 0, 0. */
  c?: readonly [number, number];
  /** Colour from this ring to the next. Default: the loft's paint. */
  paint?: number;
}

export interface LoftOptions {
  sides?: number;
  /** 2 is an ellipse; higher is boxier. */
  square?: number;
  /** Adds rings at every multiple of this distance, so painted stripes and checks have clean edges. */
  grain?: number;
}

/** Rings with more put in between at every multiple of `grain`, on straight lines between their neighbours. */
function withGrain(rings: readonly Ring[], grain: number): Ring[] {
  const out: Ring[] = [];
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  rings.forEach((near, i) => {
    out.push(near);
    const far = rings[i + 1];
    if (!far) return;
    const lines: number[] = [];
    const [low, high] = [Math.min(near.at, far.at), Math.max(near.at, far.at)];
    for (let k = Math.floor(low / grain) + 1; k * grain < high - 1e-4; k++) if (k * grain > low + 1e-4) lines.push(k * grain);
    if (far.at < near.at) lines.reverse();
    for (const at of lines) {
      const t = (at - near.at) / (far.at - near.at);
      const [a, b] = [near.c ?? [0, 0], far.c ?? [0, 0]];
      out.push({ at, r: [mix(near.r[0], far.r[0], t), mix(near.r[1], far.r[1], t)], c: [mix(a[0], b[0], t), mix(a[1], b[1], t)], paint: near.paint });
    }
  });
  return out;
}

const _color = new THREE.Color();
const _v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
const _mid = new THREE.Vector3();
const _n = new THREE.Vector3();
const _e = new THREE.Vector3();

export class Sculptor {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly skinIndex: number[] = [];
  private readonly skinWeight: number[] = [];
  private faces = 0;

  constructor(readonly skeleton: Skeleton) {}

  private triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, hex: number, weigh: (p: THREE.Vector3) => Weights): void {
    // A touch of hand-painted unevenness, and darker undersides, so big flat areas are not dead.
    _n.copy(b).sub(a).cross(_e.copy(c).sub(a));
    if (_n.lengthSq() < 1e-14) return;
    _n.normalize();
    const uneven = 1 + 0.035 * Math.sin(++this.faces * 12.9898) + 0.1 * Math.min(0, _n.y);
    _color.setHex(hex).multiplyScalar(uneven);
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(_color.r, _color.g, _color.b);
      const weights = weigh(p);
      for (let i = 0; i < 4; i++) {
        const pair = weights[i];
        this.skinIndex.push(pair ? this.skeleton.indexOf(pair[0]) : 0);
        this.skinWeight.push(pair ? pair[1] : 0);
      }
    }
  }

  /** A shape fixed to one bone, its middle at `at` in the model's space. */
  add(shape: THREE.BufferGeometry, paint: Paint, bone: string, at: Vec | THREE.Vector3, turn: Vec = [0, 0, 0], scale: Vec = [1, 1, 1]): this {
    const flat = shape.index ? shape.toNonIndexed() : shape;
    const position = flat.getAttribute('position');
    const where = at instanceof THREE.Vector3 ? at : new THREE.Vector3(...at);
    const place = new THREE.Matrix4().compose(where, new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale));
    const flipped = scale[0] * scale[1] * scale[2] < 0;
    const weights: Weights = [[bone, 1]];
    for (let i = 0; i + 2 < position.count; i += 3) {
      for (let k = 0; k < 3; k++) _v[k]!.fromBufferAttribute(position, i + k);
      _mid.copy(_v[0]).add(_v[1]).add(_v[2]).divideScalar(3);
      const hex = typeof paint === 'number' ? paint : paint(_mid.x, _mid.y, _mid.z);
      for (const v of _v) v.applyMatrix4(place);
      if (flipped) this.triangle(_v[0], _v[2], _v[1], hex, () => weights);
      else this.triangle(_v[0], _v[1], _v[2], hex, () => weights);
    }
    if (flat !== shape) flat.dispose();
    shape.dispose();
    return this;
  }

  /** The same shape on both sides of the body: `bone` ends in `.L` (the +X side), or is a bone in the middle. */
  pair(make: () => THREE.BufferGeometry, paint: Paint, bone: string, at: Vec, turn: Vec = [0, 0, 0]): this {
    this.add(make(), paint, bone, at, turn);
    const other = bone.endsWith('.L') ? `${bone.slice(0, -2)}.R` : bone;
    return this.add(make(), paint, other, [-at[0], at[1], at[2]], [turn[0], -turn[1], -turn[2]]);
  }

  /**
   * A closed tube through `sections`, along X (radii are up, ahead) or Y (radii
   * are across, ahead). `weigh` says which bones move a point.
   */
  loft(axis: 'x' | 'y', sections: readonly Ring[], paint: Paint, weigh: (p: THREE.Vector3) => Weights, options: LoftOptions = {}): this {
    const rings = options.grain ? withGrain(sections, options.grain) : sections;
    const sides = options.sides ?? 10;
    const power = 2 / (options.square ?? 2);
    const point = (ring: Ring, side: number, out: THREE.Vector3): THREE.Vector3 => {
      const angle = ((side + 0.5) / sides) * Math.PI * 2;
      const round = (v: number): number => Math.sign(v) * Math.abs(v) ** power;
      const a = (ring.c?.[0] ?? 0) + ring.r[0] * round(Math.cos(angle));
      const b = (ring.c?.[1] ?? 0) + ring.r[1] * round(Math.sin(angle));
      return axis === 'y' ? out.set(a, ring.at, b) : out.set(ring.at, a, b);
    };
    const middle = (ring: Ring): THREE.Vector3 => {
      const [a, b] = ring.c ?? [0, 0];
      return axis === 'y' ? new THREE.Vector3(a, ring.at, b) : new THREE.Vector3(ring.at, a, b);
    };
    const first = rings[0];
    const last = rings[rings.length - 1];
    if (!first || !last) return this;
    // Keep faces pointing outwards whichever way the rings run and whichever axis they are on.
    const flip = last.at > first.at === (axis === 'y');
    // Both triangles of a panel take the colour at the panel's middle, so patterns come out square.
    const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ring: Ring, across?: [THREE.Vector3, THREE.Vector3]): void => {
      if (across) _mid.copy(across[0]).add(across[1]).multiplyScalar(0.5);
      else _mid.copy(a).add(b).add(c).divideScalar(3);
      const hex = ring.paint ?? (typeof paint === 'number' ? paint : paint(_mid.x, _mid.y, _mid.z));
      if (flip) this.triangle(a, c, b, hex, weigh);
      else this.triangle(a, b, c, hex, weigh);
    };
    const [a, b, c, d] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i + 1 < rings.length; i++) {
      const near = rings[i]!;
      const far = rings[i + 1]!;
      for (let k = 0; k < sides; k++) {
        point(near, k, a);
        point(near, k + 1, b);
        point(far, k, c);
        point(far, k + 1, d);
        face(a, b, d, near, [a, d]);
        face(a, d, c, near, [a, d]);
      }
    }
    for (let k = 0; k < sides; k++) {
      face(middle(first), point(first, k + 1, b), point(first, k, a), first);
      face(middle(last), point(last, k, a), point(last, k + 1, b), rings[rings.length - 2] ?? last);
    }
    return this;
  }

  /** Everything so far, as one mesh geometry in the model's space. */
  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeight, 4));
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** Weights for a point `v` along a chain of bones, each taking over at its `from`, blended over `blend` metres either side. */
export function chain(links: ReadonlyArray<readonly [bone: string, from: number]>, blend: number): (v: number) => Weights {
  return (v) => {
    let current = 0;
    for (let i = 1; i < links.length; i++) if (v >= links[i]![1]) current = i;
    const here = links[current]!;
    const next = links[current + 1];
    const previous = links[current - 1];
    if (next && next[1] - v < blend) {
      const t = 0.5 - (0.5 * (next[1] - v)) / blend;
      return [[here[0], 1 - t], [next[0], t]];
    }
    if (previous && v - here[1] < blend) {
      const t = 0.5 - (0.5 * (v - here[1])) / blend;
      return [[here[0], 1 - t], [previous[0], t]];
    }
    return [[here[0], 1]];
  };
}

// Shapes, all centred on the origin.
export const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
/** Beads and buttons are cut from fewer faces than big shapes. */
export const ball = (x: number, y = x, z = x, detail = Math.max(x, y, z) < 0.03 ? 0 : 1): THREE.BufferGeometry => new THREE.IcosahedronGeometry(1, detail).scale(x, y, z);
/** A cylinder along Y: top radius, bottom radius, height. */
export const cyl = (top: number, bottom: number, height: number, sides = 10): THREE.BufferGeometry => new THREE.CylinderGeometry(top, bottom, height, sides);
export const cone = (radius: number, height: number, sides = 6): THREE.BufferGeometry => new THREE.ConeGeometry(radius, height, sides);
/** A ring lying flat (hole up). */
export const ring = (radius: number, thick: number, sides = 12): THREE.BufferGeometry => new THREE.TorusGeometry(radius, thick, 6, sides).rotateX(Math.PI / 2);
/** The top half of a ball, open underneath. */
export const dome = (x: number, y = x, z = x, sides = 10, sweep = Math.PI / 2): THREE.BufferGeometry =>
  new THREE.SphereGeometry(1, sides, 4, 0, Math.PI * 2, 0, sweep).scale(x, y, z);
/** A flat shape facing +Z, `depth` thick, from points in order. */
export const cutout = (points: ReadonlyArray<readonly [number, number]>, depth: number): THREE.BufferGeometry =>
  new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
export function star(outer: number, depth: number, points = 5): THREE.BufferGeometry {
  return cutout(Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 ? outer * 0.45 : outer;
    const a = Math.PI / 2 + (i * Math.PI) / points;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  }), depth);
}
