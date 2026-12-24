/**
 * A small modelling kit for the code-drawn parts: chamfered boxes, turned
 * shapes, tubes, plump cushions, lofted hulls and block lettering, all merged
 * into one mesh. Everything is drawn at real size, in metres.
 *
 * Edges sharper than `CREASE` stay crisp; anything gentler is shaded smooth, so
 * a 16-sided cylinder looks round and a chamfer still catches the light.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SURFACE } from './surface';

export type V3 = [number, number, number];
export type V2 = [number, number];

const CREASE = (38 * Math.PI) / 180;
export const HALF_PI = Math.PI / 2;
export const TAU = Math.PI * 2;
/** Lays lettering flat on a top surface, reading from behind: the way the chase camera sees it. */
export const FACE_UP: V3 = [-HALF_PI, 0, Math.PI];

/** What something is made of. */
export interface Look {
  color: number;
  /** 0 mirror-smooth, 1 chalk. */
  rough: number;
  /** How strongly it mirrors the sky, 0 to 1. */
  gloss: number;
  /** 1 tints its reflections with its own colour, the way metal does. */
  metal: number;
  /** Strength of the streaks, 0 for none. */
  grain: number;
  /** Streaks per metre, along and across the grain. */
  weave: V2;
}

const look = (color: number, rough: number, gloss = 0, metal = 0, grain = 0, weave: V2 = [4, 90]): Look => ({ color, rough, gloss, metal, grain, weave });
export const matte = (color: number): Look => look(color, 0.92);
export const paint = (color: number): Look => look(color, 0.5, 0.16);
export const plastic = (color: number): Look => look(color, 0.42, 0.2);
/** Enamel, glazed china, varnish. */
export const glaze = (color: number): Look => look(color, 0.18, 0.4);
export const wood = (color: number, grain = 0.55): Look => look(color, 0.78, 0.04, 0, grain);
export const polished = (color: number, grain = 0.4): Look => look(color, 0.25, 0.3, 0, grain);
export const metal = (color = 0xd4dae2): Look => look(color, 0.28, 0.85, 1);
export const steel = (color = 0x8b929d): Look => look(color, 0.45, 0.4, 1, 0.12, [8, 160]);
export const brass = (color = 0xf0b83c): Look => look(color, 0.28, 0.7, 1);
export const rubber = (color = 0x2b2c33): Look => look(color, 0.8, 0.1);
export const cloth = (color: number): Look => look(color, 0.95, 0, 0, 0.22, [120, 120]);
export const card = (color: number): Look => look(color, 0.95, 0, 0, 0.14, [3, 70]);
export const straw = (color: number): Look => look(color, 0.95, 0, 0, 0.75, [9, 110]);

/** The same colour, lighter (above 1) or darker (below 1). */
export function shade(base: Look, amount: number): Look {
  const color = new THREE.Color(base.color);
  const hsl = color.getHSL({ h: 0, s: 0, l: 0 });
  return { ...base, color: color.setHSL(hsl.h, hsl.s, Math.min(0.97, hsl.l * amount)).getHex() };
}

/** Points round a rounded rectangle, anticlockwise seen from the third axis. */
export function roundedRect(halfA: number, halfB: number, radius: number, perCorner = 4): V2[] {
  const r = Math.min(radius, halfA, halfB);
  const out: V2[] = [];
  for (const [sa, sb, start] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) {
    for (let i = 0; i <= perCorner; i++) {
      const angle = (start + i / perCorner) * HALF_PI;
      out.push([sa * (halfA - r) + Math.cos(angle) * r, sb * (halfB - r) + Math.sin(angle) * r]);
    }
  }
  return out;
}

/** Block capitals as pen strokes on a grid 2 wide and 4 tall. */
const LETTERS: Record<string, number[][]> = {
  A: [[0, 0, 0, 3, 1, 4, 2, 3, 2, 0], [0, 1.7, 2, 1.7]],
  C: [[2, 4, 0, 4, 0, 0, 2, 0]],
  D: [[0, 0, 0, 4, 1.2, 4, 2, 3, 2, 1, 1.2, 0, 0, 0]],
  E: [[2, 4, 0, 4, 0, 0, 2, 0], [0, 2, 1.6, 2]],
  F: [[2, 4, 0, 4, 0, 0], [0, 2, 1.6, 2]],
  G: [[2, 4, 0, 4, 0, 0, 2, 0, 2, 1.9, 1.1, 1.9]],
  I: [[1, 0, 1, 4]],
  L: [[0, 4, 0, 0, 2, 0]],
  N: [[0, 0, 0, 4, 2, 0, 2, 4]],
  O: [[0, 0, 0, 4, 2, 4, 2, 0, 0, 0]],
  P: [[0, 0, 0, 4, 2, 4, 2, 1.9, 0, 1.9]],
  R: [[0, 0, 0, 4, 2, 4, 2, 1.9, 0, 1.9], [0.9, 1.9, 2, 0]],
  S: [[2, 4, 0, 4, 0, 2, 2, 2, 2, 0, 0, 0]],
  T: [[0, 4, 2, 4], [1, 4, 1, 0]],
  1: [[0.4, 3.2, 1, 4, 1, 0]],
  3: [[0, 4, 2, 4, 2, 0, 0, 0], [0.5, 2, 2, 2]],
};

export class Sketch {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly frames: THREE.Matrix4[] = [new THREE.Matrix4()];
  private seed = 7;

  /** The same sequence every time, so a part always looks the same. */
  rand(from = 0, to = 1): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return from + ((this.seed & 0xffff) / 0xffff) * (to - from);
  }

  /** Draws everything in `draw` moved and turned. Nests. */
  at(position: V3, rotation: V3, draw: () => void): this {
    this.frames.push(this.here().clone().multiply(place(position, rotation)));
    draw();
    this.frames.pop();
    return this;
  }

  private here(): THREE.Matrix4 {
    return this.frames[this.frames.length - 1]!;
  }

  /** Any closed geometry. The grain runs along its longest side unless told otherwise. */
  add(source: THREE.BufferGeometry, of: Look, position: V3 = [0, 0, 0], rotation: V3 = [0, 0, 0], scale: V3 = [1, 1, 1], grainAxis?: 0 | 1 | 2): this {
    const flat = source.index ? source.toNonIndexed() : source;
    if (flat !== source) source.dispose();
    for (const name of Object.keys(flat.attributes)) if (name !== 'position') flat.deleteAttribute(name);
    flat.scale(...scale);
    const at = flat.getAttribute('position');
    const count = at.count;

    flat.computeBoundingBox();
    const size = flat.boundingBox!.getSize(new THREE.Vector3()).toArray();
    const along = grainAxis ?? (size.indexOf(Math.max(...size)) as 0 | 1 | 2);
    const offset = this.rand(0, 40);
    const grain = new Float32Array(count * 3);
    const finish = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color(of.color);
    for (let i = 0; i < count; i++) {
      for (let axis = 0; axis < 3; axis++) grain[i * 3 + axis] = at.getComponent(i, axis) * of.weave[axis === along ? 0 : 1] + offset;
      finish.set([of.rough, of.gloss, of.metal, of.grain], i * 4);
      color.toArray(colors, i * 3);
    }
    flat.setAttribute('grainAt', new THREE.BufferAttribute(grain, 3));
    flat.setAttribute('finish', new THREE.BufferAttribute(finish, 4));
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    flat.applyMatrix4(place(position, rotation).premultiply(this.here()));
    creaseNormals(flat);
    this.parts.push(flat);
    return this;
  }

  /** A box with chamfered edges. `bevel` 0 leaves them sharp (and costs a quarter as much). */
  box(of: Look, size: V3, position?: V3, rotation?: V3, bevel = Math.min(0.014, Math.min(...size) * 0.22), grainAxis?: 0 | 1 | 2): this {
    return this.add(bevel > 0 ? chamferedBox(size, bevel) : new THREE.BoxGeometry(...size), of, position, rotation, undefined, grainAxis);
  }

  /** A cylinder or cone standing along Y. */
  cyl(of: Look, top: number, bottom: number, height: number, position?: V3, rotation?: V3, sides = 14): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, height, sides), of, position, rotation);
  }

  /** The same lying along X, the way wheels and hubs do; `outer` is the +X end. */
  cylX(of: Look, outer: number, inner: number, length: number, position?: V3, sides = 14): this {
    return this.cyl(of, outer, inner, length, position, [0, 0, -HALF_PI], sides);
  }

  /** A shape turned on a lathe around X: [radius, x] pairs, from the inner side to the outer. */
  turnX(of: Look, profile: V2[], position?: V3, sides = 28): this {
    return this.add(outward(new THREE.LatheGeometry(profile.map(([r, x]) => new THREE.Vector2(Math.max(r, 1e-5), x)), sides)), of, position, [0, 0, -HALF_PI]);
  }

  /** The same around Y: [radius, y] pairs. */
  turn(of: Look, profile: V2[], position?: V3, rotation?: V3, sides = 16): this {
    return this.add(outward(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-5), y)), sides)), of, position, rotation);
  }

  /** A ring around X. `flat` squashes its tube across X. */
  ringX(of: Look, radius: number, tube: number, position?: V3, options: { flat?: number; around?: number; section?: number; oval?: number } = {}): this {
    const ring = new THREE.TorusGeometry(radius, tube, options.section ?? 8, options.around ?? 28).rotateY(HALF_PI);
    return this.add(ring, of, position, undefined, [options.flat ?? 1, 1, options.oval ?? 1]);
  }

  ball(of: Look, radius: number, position?: V3, scale?: V3, detail = 1): this {
    return this.add(new THREE.IcosahedronGeometry(radius, detail), of, position, undefined, scale);
  }

  /** A bent rod through the points. */
  tube(of: Look, points: V3[], radius: number, options: { segments?: number; sides?: number; closed?: boolean; tension?: number } = {}): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), options.closed ?? false, 'catmullrom', options.tension ?? 0.3);
    return this.add(new THREE.TubeGeometry(curve, options.segments ?? points.length * 4, radius, options.sides ?? 6, options.closed ?? false), of);
  }

  /** A straight square rod between two points: the cheapest kind of wire. */
  rod(of: Look, from: V3, to: V3, thickness: number): this {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    const middle = a.clone().add(b).multiplyScalar(0.5);
    return this.add(new THREE.BoxGeometry(thickness, a.distanceTo(b), thickness), of, middle.toArray(), [turn.x, turn.y, turn.z]);
  }

  /** A stuffed cushion: rounded edges, faces swelling by `puff`. Never bigger than `size`. */
  cushion(of: Look, size: V3, position?: V3, rotation?: V3, options: { round?: number; puff?: number; segments?: number } = {}): this {
    const segments = options.segments ?? 6;
    const half = size.map((s) => s / 2) as V3;
    const least = Math.min(...half);
    const round = Math.min(options.round ?? least * 0.6, least);
    const puff = options.puff ?? least * 0.25;
    const geometry = new THREE.BoxGeometry(2, 2, 2, segments, segments, segments);
    const at = geometry.getAttribute('position');
    const p = new THREE.Vector3();
    const core = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i);
      // Bunch the vertices towards the edges, where the rounding is.
      const c = p.toArray().map((v) => Math.sin(v * HALF_PI)) as V3;
      const inner = half.map((h) => Math.max(0, h - puff - round)) as V3;
      p.set(c[0] * (inner[0] + round), c[1] * (inner[1] + round), c[2] * (inner[2] + round));
      core.set(...(p.toArray().map((v, axis) => THREE.MathUtils.clamp(v, -inner[axis]!, inner[axis]!)) as V3));
      const out = p.clone().sub(core);
      if (out.lengthSq() > 0) out.normalize();
      p.copy(core).addScaledVector(out, round);
      for (let axis = 0; axis < 3; axis++) {
        const b = c[(axis + 1) % 3]!;
        const d = c[(axis + 2) % 3]!;
        p.setComponent(axis, p.getComponent(axis) + Math.max(-1, Math.min(1, out.getComponent(axis))) * puff * (1 - b * b) * (1 - d * d));
      }
      at.setXYZ(i, p.x, p.y, p.z);
    }
    return this.add(geometry, of, position, rotation);
  }

  /** A flat outline (x, y) given thickness along Z, centred, edges chamfered inside the outline. */
  slab(of: Look, outline: V2[], thickness: number, position?: V3, rotation?: V3, bevel = Math.min(0.01, thickness * 0.22), grainAxis?: 0 | 1 | 2): this {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 6,
    });
    geometry.translate(0, 0, -(thickness - 2 * bevel) / 2);
    return this.add(geometry, of, position, rotation, undefined, grainAxis);
  }

  /** A skin stretched over rings with the same number of points each, closed at both ends (or joined end to end). */
  loft(of: Look, rings: V3[][], options: { loop?: boolean; position?: V3; rotation?: V3 } = {}): this {
    const around = rings[0]!.length;
    const positions: number[] = [];
    const quad = (a: V3, b: V3, c: V3, d: V3): void => void positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    const spans = options.loop ? rings.length : rings.length - 1;
    for (let i = 0; i < spans; i++) {
      const one = rings[i]!;
      const two = rings[(i + 1) % rings.length]!;
      for (let j = 0; j < around; j++) quad(one[j]!, one[(j + 1) % around]!, two[(j + 1) % around]!, two[j]!);
    }
    if (!options.loop) {
      for (const [ring, flip] of [[rings[0]!, true], [rings[rings.length - 1]!, false]] as const) {
        const middle = [0, 1, 2].map((axis) => ring.reduce((sum, p) => sum + p[axis]!, 0) / around) as V3;
        for (let j = 0; j < around; j++) {
          const a = ring[j]!;
          const b = ring[(j + 1) % around]!;
          positions.push(...middle, ...(flip ? b : a), ...(flip ? a : b));
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return this.add(outward(geometry), of, options.position, options.rotation);
  }

  /** Raised lettering in the XY plane, centred, facing +Z. */
  text(of: Look, words: string, height: number, depth: number, position: V3, rotation: V3 = [0, 0, 0], weight = 0.17): this {
    const unit = height / 4;
    const pen = height * weight;
    const pitch = unit * 2 + pen * 1.9;
    return this.at(position, rotation, () => {
      [...words].forEach((letter, i) => {
        const left = (i - (words.length - 1) / 2) * pitch - unit;
        for (const stroke of LETTERS[letter] ?? []) {
          for (let j = 0; j + 3 < stroke.length; j += 2) {
            const [x0, y0, x1, y1] = [stroke[j]! * unit, stroke[j + 1]! * unit, stroke[j + 2]! * unit, stroke[j + 3]! * unit];
            const length = Math.hypot(x1 - x0, y1 - y0) + pen;
            this.add(new THREE.BoxGeometry(length, pen, depth), of, [left + (x0 + x1) / 2, (y0 + y1) / 2 - height / 2, 0], [0, 0, Math.atan2(y1 - y0, x1 - x0)]);
          }
        }
      });
    });
  }

  /** One mesh of everything drawn. `grounded` darkens it gently towards the bottom, for things that stay the right way up. */
  finish(grounded = false): THREE.Mesh {
    const merged = mergeGeometries(this.parts) ?? new THREE.BufferGeometry();
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    merged.computeBoundingBox();
    if (grounded && merged.boundingBox) {
      const { min, max } = merged.boundingBox;
      const at = merged.getAttribute('position');
      const color = merged.getAttribute('color');
      for (let i = 0; i < at.count; i++) {
        const k = 0.72 + 0.28 * THREE.MathUtils.smoothstep((at.getY(i) - min.y) / Math.max(1e-6, max.y - min.y), 0, 0.7);
        color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * (0.3 + 0.7 * k));
      }
    }
    return new THREE.Mesh(merged, SURFACE);
  }
}

function place(position: V3, rotation: V3): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)).setPosition(...position);
}

/** Turns a closed shape the right way out, whichever way round it was drawn. */
function outward(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source;
  if (geometry !== source) source.dispose();
  const at = geometry.getAttribute('position');
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let volume = 0;
  for (let i = 0; i < at.count; i += 3) volume += a.fromBufferAttribute(at, i).dot(b.fromBufferAttribute(at, i + 1).cross(c.fromBufferAttribute(at, i + 2)));
  if (volume >= 0) return geometry;
  for (let i = 0; i < at.count; i += 3) {
    b.fromBufferAttribute(at, i + 1);
    c.fromBufferAttribute(at, i + 2);
    at.setXYZ(i + 1, c.x, c.y, c.z);
    at.setXYZ(i + 2, b.x, b.y, b.z);
  }
  return geometry;
}

/**
 * Smooth normals across gentle edges, hard ones across sharp edges. (three's own
 * `toCreasedNormals` treats corners within a centimetre as the same point, which
 * smears anything as small as a wheel nut.)
 */
function creaseNormals(geometry: THREE.BufferGeometry): void {
  const at = geometry.getAttribute('position');
  const faces: THREE.Vector3[] = [];
  const corners = new Map<string, THREE.Vector3[]>();
  const keys: string[] = [];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i);
    // Left at its full length, so big faces count for more.
    const normal = b.fromBufferAttribute(at, i + 1).sub(a).cross(c.fromBufferAttribute(at, i + 2).sub(a)).clone();
    faces.push(normal);
    for (let j = 0; j < 3; j++) {
      const key = `${Math.round(at.getX(i + j) * 2e4)},${Math.round(at.getY(i + j) * 2e4)},${Math.round(at.getZ(i + j) * 2e4)}`;
      keys.push(key);
      const meeting = corners.get(key);
      if (meeting) meeting.push(normal);
      else corners.set(key, [normal]);
    }
  }
  const least = Math.cos(CREASE);
  const normals = new Float32Array(at.count * 3);
  const sum = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    const face = faces[Math.floor(i / 3)]!;
    sum.set(0, 0, 0);
    for (const other of corners.get(keys[i]!)!) if (other.dot(face) >= least * other.length() * face.length()) sum.add(other);
    (sum.lengthSq() > 0 ? sum.normalize() : sum.set(0, 1, 0)).toArray(normals, i * 3);
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
}

function chamferedBox(size: V3, bevel: number): THREE.BufferGeometry {
  const half = size.map((s) => s / 2) as V3;
  const b = Math.min(bevel, ...half);
  const positions: number[] = [];
  /** The corner with these signs, on the face of `axis`. */
  const corner = (signs: V3, axis: number): V3 => signs.map((s, i) => s * (half[i]! - (i === axis ? 0 : b))) as V3;
  const polygon = (points: V3[], out: V3): void => {
    const [p, q, r] = [new THREE.Vector3(...points[0]!), new THREE.Vector3(...points[1]!), new THREE.Vector3(...points[2]!)];
    const ordered = q.sub(p).cross(r.sub(p)).dot(new THREE.Vector3(...out)) < 0 ? [...points].reverse() : points;
    for (let i = 1; i + 1 < ordered.length; i++) positions.push(...ordered[0]!, ...ordered[i]!, ...ordered[i + 1]!);
  };
  const signs = [-1, 1] as const;
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const make = (a: number, su: number, sv: number): V3 => {
      const s: V3 = [0, 0, 0];
      [s[axis], s[u], s[v]] = [a, su, sv];
      return s;
    };
    for (const a of signs) {
      const out: V3 = [0, 0, 0];
      out[axis] = a;
      polygon([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([su, sv]) => corner(make(a, su!, sv!), axis)), out);
    }
    // The four edges running along this axis.
    for (const su of signs) {
      for (const sv of signs) {
        const [low, high] = [make(-1, su, sv), make(1, su, sv)];
        polygon([corner(low, u), corner(high, u), corner(high, v), corner(low, v)], make(0, su, sv));
      }
    }
  }
  for (const x of signs) for (const y of signs) for (const z of signs) polygon([0, 1, 2].map((axis) => corner([x, y, z], axis)), [x, y, z]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}
