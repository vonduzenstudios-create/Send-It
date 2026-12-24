/**
 * Sculpt: a small kit for drawing low-poly models in code.
 *
 * A model is a pile of simple shapes merged into one flat-shaded geometry
 * with its colours in the vertices, so a whole barn (or five hundred corn
 * plants) is one draw call. What makes it look modelled rather than stacked:
 * every shape can fade from one colour at its foot to another at its top,
 * every facet is a hair lighter or darker than its neighbours, and
 * everything darkens a little where it meets the ground.
 *
 * Shapes stand on their `at` point (the middle of their base) and turn about
 * it, except `blob` and `torus`, which are centred on it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../core/rng';

export type At = readonly [number, number, number];
/** One colour, or a fade from the foot of the shape to its top. */
export type Paint = number | readonly [number, number];

export interface Turn {
  rot?: At;
}

/** A colour brighter than white light alone would make it: reads as lit from inside, and blooms at dusk. */
export function glow(color: number, strength = 1.7): THREE.Color {
  return new THREE.Color(color).multiplyScalar(strength);
}

/** A steady number from 0 to 1 for a point in space, so corners shared by two facets move together. */
export function hash3(x: number, y: number, z: number, seed = 0): number {
  let h = Math.imul(Math.round(x * 512), 374761393) ^ Math.imul(Math.round(y * 512), 668265263) ^ Math.imul(Math.round(z * 512), 1440662683) ^ Math.imul(seed + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Sculpt {
  private readonly parts: THREE.BufferGeometry[] = [];

  constructor(private readonly seed = 0) {}

  /** Adds any geometry, painted, turned and moved into place. */
  add(source: THREE.BufferGeometry, paint: Paint | THREE.Color, at: At = [0, 0, 0], turn: Turn = {}): this {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    for (const name of Object.keys(geometry.attributes)) if (name !== 'position') geometry.deleteAttribute(name);
    if (turn.rot) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn.rot)));
    geometry.translate(...at);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const positions = geometry.getAttribute('position');
    const colors = new Float32Array(positions.count * 3);
    const foot = paint instanceof THREE.Color ? paint : new THREE.Color(typeof paint === 'number' ? paint : paint[0]);
    const top = paint instanceof THREE.Color || typeof paint === 'number' ? foot : new THREE.Color(paint[1]);
    const tint = new THREE.Color();
    for (let i = 0; i < positions.count; i++) {
      tint.copy(foot).lerp(top, (positions.getY(i) - min.y) / Math.max(1e-6, max.y - min.y));
      colors.set([tint.r, tint.g, tint.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(geometry);
    return this;
  }

  /** `taper` narrows (or widens) the top against the base. */
  box(size: At, at: At, paint: Paint | THREE.Color, turn: Turn & { taper?: number } = {}): this {
    const geometry = new THREE.BoxGeometry(...size).translate(0, size[1] / 2, 0);
    if (turn.taper !== undefined) {
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (p.getY(i) > size[1] / 2) p.setXYZ(i, p.getX(i) * turn.taper, p.getY(i), p.getZ(i) * turn.taper);
    }
    return this.add(geometry, paint, at, turn);
  }

  /** A post, drum or cone (`top` 0). `jag` roughens the lower edge, for boughs and drips. */
  tube(top: number, foot: number, height: number, sides: number, at: At, paint: Paint | THREE.Color, turn: Turn & { jag?: number } = {}): this {
    const geometry = new THREE.CylinderGeometry(top, foot, height, sides).translate(0, height / 2, 0);
    if (turn.jag) {
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        if (p.getY(i) > height * 0.01 || Math.hypot(x, z) < foot * 0.5) continue;
        const roll = hash3(x, at[1], z, this.seed);
        const out = 1 + (roll - 0.5) * turn.jag;
        p.setXYZ(i, x * out, -height * turn.jag * 0.5 * (1 - roll), z * out);
      }
    }
    return this.add(geometry, paint, at, turn);
  }

  /** A lumpy ball: leaves, rocks, snow, bodies. Centred on `at`. */
  blob(radius: number | At, at: At, paint: Paint | THREE.Color, turn: Turn & { detail?: number; lump?: number } = {}): this {
    const [rx, ry, rz] = typeof radius === 'number' ? [radius, radius, radius] : radius;
    const geometry = new THREE.IcosahedronGeometry(1, turn.detail ?? 1);
    const lump = turn.lump ?? 0.18;
    const p = geometry.getAttribute('position');
    const phase = hash3(at[0], at[1], at[2], this.seed);
    for (let i = 0; i < p.count; i++) {
      const out = 1 + (hash3(p.getX(i) + phase, p.getY(i), p.getZ(i), this.seed) - 0.5) * lump * 2;
      p.setXYZ(i, p.getX(i) * out * rx, p.getY(i) * out * ry, p.getZ(i) * out * rz);
    }
    return this.add(geometry, paint, at, turn);
  }

  torus(radius: number, thick: number, at: At, paint: Paint, turn: Turn & { arc?: number; sides?: number; around?: number } = {}): this {
    return this.add(new THREE.TorusGeometry(radius, thick, turn.sides ?? 6, turn.around ?? 12, turn.arc ?? Math.PI * 2), paint, at, turn);
  }

  /** A pitched roof or a wedge: `size` is across, up and along the ridge (which runs along z). */
  gable(size: At, at: At, paint: Paint, turn: Turn = {}): this {
    const [w, h, d] = [size[0] / 2, size[1], size[2] / 2];
    const a: At = [-w, 0, -d], b: At = [w, 0, -d], c: At = [0, h, -d], e: At = [-w, 0, d], f: At = [w, 0, d], g: At = [0, h, d];
    const faces = [a, c, b, e, f, g, a, e, g, a, g, c, b, c, g, b, g, f, a, b, f, a, f, e];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
    return this.add(geometry, paint, at, turn);
  }

  /** Two sloping slabs over a gable of the same size, with eaves sticking out. Ridge along z. */
  roof(size: At, at: At, paint: Paint, thick = 0.18, eave = 0.4): this {
    const [w, h, d] = size;
    const pitch = Math.atan2(h, w / 2);
    const slope = Math.hypot(h, w / 2) + eave;
    for (const side of [-1, 1]) {
      const slab = new THREE.BoxGeometry(slope, thick, d + eave * 2).translate(side * (slope / 2), thick / 2, 0).rotateZ(-side * pitch);
      this.add(slab, paint, [at[0], at[1] + h, at[2]]);
    }
    return this;
  }

  /** Repeats a drawing step round a circle or along a row. */
  each(count: number, draw: (index: number) => void): this {
    for (let i = 0; i < count; i++) draw(i);
    return this;
  }

  /**
   * Merges the lot. `ground` is how much everything darkens towards the
   * foot; `grain` how far facets differ from each other; `snow` paints
   * facets that face the sky white.
   */
  done(options: { ground?: number; grain?: number; snow?: number } = {}): THREE.BufferGeometry {
    const { ground = 0.22, grain = 0.07, snow = 0 } = options;
    const merged = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    merged.computeVertexNormals();
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const p = merged.getAttribute('position');
    const n = merged.getAttribute('normal');
    const c = merged.getAttribute('color');
    const height = Math.max(0.01, merged.boundingBox!.max.y);
    const reach = Math.min(1.2, height * 0.35);
    for (let i = 0; i < p.count; i += 3) {
      const facet = 1 + (hash3(p.getX(i), p.getY(i), p.getZ(i), this.seed + 7) - 0.5) * 2 * grain;
      const white = snow > 0 && n.getY(i) > 1 - snow;
      for (let k = i; k < i + 3; k++) {
        const near = Math.min(1, Math.max(0, p.getY(k) / reach));
        const shade = facet * (1 - ground * (1 - near) ** 2);
        if (white) c.setXYZ(k, 0.94 * facet, 0.97 * facet, facet);
        else c.setXYZ(k, c.getX(k) * shade, c.getY(k) * shade, c.getZ(k) * shade);
      }
    }
    return merged;
  }
}

/** A drawing pad with its own steady randomness. */
export function sculpt(seed: number): { s: Sculpt; rng: ReturnType<typeof createRng> } {
  return { s: new Sculpt(seed), rng: createRng(seed) };
}
