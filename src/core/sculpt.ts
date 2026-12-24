/**
 * A small modelling kit for things drawn in code: bevelled blocks, turned
 * profiles, swept tubes and cut-out slabs, each coloured and given a finish,
 * then merged into one mesh. However many shapes a drawing has, it is one
 * geometry, one material and one draw call.
 *
 * Every shape can have its own shine, metalness and glow: they are stored per
 * vertex, next to the colour, and read by one shared material. Metal has
 * something to reflect too: a sky-over-ground gradient made from the scene's
 * hemisphere light, so chrome looks right in every weather without an
 * environment map.
 *
 * Shapes are drawn in any units; `sculpt` can fit the finished drawing to an
 * exact box, so looks always match the physics.
 */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SHARED } from './assets';

export type Vec3 = readonly [number, number, number];
type Axis = 'x' | 'y' | 'z';
const AXIS = { x: 0, y: 1, z: 2 } as const;

/** Edges sharper than this stay crisp; gentler ones are smoothed over. Radians. */
const CREASE = 0.62;

/**
 * One coloured piece of a drawing. Every method changes the piece and returns
 * it, in the order written: `block(1, 1, 1, RED).turn(0, 1, 0).at(0, 2, 0)`.
 */
export class Shape {
  geometry: THREE.BufferGeometry;
  private crease = CREASE;
  /** Faces that are painted as one: two triangles for shapes made of four-sided faces. */
  private face: number;

  constructor(geometry: THREE.BufferGeometry, color: number) {
    this.face = geometry.type === 'IcosahedronGeometry' || geometry.type === 'ExtrudeGeometry' ? 3 : 6;
    this.geometry = geometry.index ? geometry.toNonIndexed() : geometry;
    if (this.geometry !== geometry) geometry.dispose();
    for (const name of Object.keys(this.geometry.attributes)) if (name !== 'position') this.geometry.deleteAttribute(name);
    this.geometry.clearGroups();
    const count = this.positions.count;
    this.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setAttribute('surface', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.paint(color).shine(0.8);
  }

  private get positions(): THREE.BufferAttribute {
    return this.geometry.getAttribute('position') as THREE.BufferAttribute;
  }

  at(x: number, y: number, z: number): this {
    this.geometry.translate(x, y, z);
    return this;
  }

  /** Turn about the origin: X first, then Y, then Z. Radians. */
  turn(x: number, y = 0, z = 0): this {
    this.geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'ZYX')));
    return this;
  }

  /** Scale about the origin. A negative number mirrors. */
  size(x: number, y = x, z = x): this {
    this.geometry.scale(x, y, z);
    if (x * y * z < 0) {
      // Mirrored triangles face inwards: swap two corners of each to turn them back out.
      for (const attribute of Object.values(this.geometry.attributes) as THREE.BufferAttribute[]) {
        for (let i = 0; i < attribute.count; i += 3) {
          for (let k = 0; k < attribute.itemSize; k++) {
            const held = attribute.getComponent(i + 1, k);
            attribute.setComponent(i + 1, k, attribute.getComponent(i + 2, k));
            attribute.setComponent(i + 2, k, held);
          }
        }
      }
    }
    return this;
  }

  /** Move every point: change the vector it is given. Bends, dents, sags. */
  bend(move: (point: THREE.Vector3) => void): this {
    const point = new THREE.Vector3();
    const { positions } = this;
    for (let i = 0; i < positions.count; i++) {
      move(point.fromBufferAttribute(positions, i));
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    return this;
  }

  /** Shift points about by up to `amount`, the same way every time, for things that are not machine made. */
  rough(amount: number, seed = 1): this {
    return this.bend((p) => {
      // Rounded, so points that touch move together and no gaps open up.
      const key = Math.round(p.x * 64) * 12.9898 + Math.round(p.y * 64) * 78.233 + Math.round(p.z * 64) * 37.719 + seed * 4.137;
      const wobble = (n: number): number => {
        const v = Math.sin(key * n) * 43758.5453;
        return (v - Math.floor(v) - 0.5) * 2 * amount;
      };
      p.set(p.x + wobble(1), p.y + wobble(1.37), p.z + wobble(1.91));
    });
  }

  paint(color: number): this {
    const c = new THREE.Color(color);
    const colors = this.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b);
    return this;
  }

  /** Blend towards another colour at the low end of an axis (or, with `flip`, the high end). */
  fade(color: number, axis: Axis = 'y', flip = false): this {
    this.geometry.computeBoundingBox();
    const { min, max } = this.geometry.boundingBox as THREE.Box3;
    const k = AXIS[axis];
    const low = min.getComponent(k);
    const span = Math.max(1e-6, max.getComponent(k) - low);
    const to = new THREE.Color(color);
    const from = new THREE.Color();
    const colors = this.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < colors.count; i++) {
      const t = (this.positions.getComponent(i, k) - low) / span;
      from.fromBufferAttribute(colors, i).lerp(to, flip ? t : 1 - t);
      colors.setXYZ(i, from.r, from.g, from.b);
    }
    return this;
  }

  /** Repaint face by face: given a face's middle, return a colour, or null to leave it. Stripes, patches, prints. */
  pattern(pick: (x: number, y: number, z: number) => number | null): this {
    const c = new THREE.Color();
    const { positions } = this;
    const colors = this.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i += this.face) {
      const end = Math.min(this.face, positions.count - i);
      const middle = [0, 0, 0];
      for (let j = 0; j < end; j++) for (const k of [0, 1, 2]) middle[k]! += positions.getComponent(i + j, k) / end;
      const color = pick(middle[0]!, middle[1]!, middle[2]!);
      if (color === null) continue;
      c.set(color);
      for (let j = 0; j < end; j++) colors.setXYZ(i + j, c.r, c.g, c.b);
    }
    return this;
  }

  /** Like `pattern`, but point by point, so colours run into each other. Marble, stains, mould. */
  stain(pick: (x: number, y: number, z: number) => number | null): this {
    const c = new THREE.Color();
    const { positions } = this;
    const colors = this.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      const color = pick(positions.getX(i), positions.getY(i), positions.getZ(i));
      if (color === null) continue;
      c.set(color);
      colors.setXYZ(i, c.r, c.g, c.b);
    }
    return this;
  }

  /** 0 is a mirror, 1 is chalk. `metal` runs 0 to 1. */
  shine(roughness: number, metal = 0): this {
    return this.surface(roughness, metal, null);
  }

  /** Shines with its own colour. Over about 1 the bloom picks it up. */
  glow(strength: number): this {
    return this.surface(null, null, strength);
  }

  private surface(...values: (number | null)[]): this {
    const surface = this.geometry.getAttribute('surface') as THREE.BufferAttribute;
    values.forEach((value, k) => {
      if (value === null) return;
      for (let i = 0; i < surface.count; i++) surface.setComponent(i, k, value);
    });
    return this;
  }

  /** Hard-edged facets everywhere, for cut stone, crumpled paper and the like. */
  facet(): this {
    this.crease = 0;
    return this;
  }

  copy(): Shape {
    const twin = Object.create(Shape.prototype) as Shape;
    twin.geometry = this.geometry.clone();
    twin.crease = this.crease;
    twin.face = this.face;
    return twin;
  }

  /** Works out the normals. Called by `sculpt`. */
  finish(): THREE.BufferGeometry {
    if (this.crease > 0) this.geometry = toCreasedNormals(this.geometry, this.crease);
    else this.geometry.computeVertexNormals();
    return this.geometry;
  }
}

// ---------------------------------------------------------------- shapes
// All centred on the origin unless they say otherwise.

/** A box with its edges taken off. `bevel` defaults to a tenth of the thinnest side; 0 leaves it sharp. */
export function block(w: number, h: number, d: number, color: number, bevel = Math.min(w, h, d) * 0.1): Shape {
  return new Shape(bevel > 0 ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d), color);
}

/** A cylinder or cone standing along Y. */
export const rod = (top: number, bottom: number, height: number, color: number, sides = 12): Shape =>
  new Shape(new THREE.CylinderGeometry(top, bottom, height, sides), color);

/** Turned on a lathe about Y: a list of [radius, height], listed from the bottom up (listed downwards, it faces inwards). */
export const turned = (profile: readonly (readonly [number, number])[], color: number, sides = 14): Shape =>
  new Shape(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides), color);

export const ball = (radius: number, color: number, detail = 2): Shape => new Shape(new THREE.IcosahedronGeometry(radius, detail), color);

/** A hoop lying flat, its axis along Y. `arc` below a full turn leaves it open. */
export const hoop = (radius: number, thickness: number, color: number, sides = 18, arc = Math.PI * 2): Shape =>
  new Shape(new THREE.TorusGeometry(radius, thickness, 7, sides, arc).rotateX(Math.PI / 2), color);

/** A flat outline in X and Y, given thickness along Z. Points run anticlockwise; holes likewise. */
export function slab(outline: readonly (readonly [number, number])[], depth: number, color: number, bevel = 0, holes: readonly (readonly (readonly [number, number])[])[] = []): Shape {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
    curveSegments: 8,
  });
  geometry.translate(0, 0, -depth / 2 + bevel);
  return new Shape(geometry, color);
}

/**
 * A tube through a list of points, smoothly curved, with closed ends. `radius`
 * may change along it: give a function of 0 (first point) to 1 (last).
 */
export function tube(points: readonly Vec3[], radius: number | ((t: number) => number), color: number, sides = 8, steps = Math.max(1, points.length - 1) * 4): Shape {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const count = points.length === 2 && typeof radius === 'number' ? 1 : steps;
  const frames = curve.computeFrenetFrames(count, false);
  const thickness = typeof radius === 'number' ? (): number => radius : radius;
  const middles: THREE.Vector3[] = [];
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= count; i++) {
    const middle = curve.getPointAt(i / count);
    middles.push(middle);
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const r = thickness(i / count);
      ring.push(
        middle
          .clone()
          .addScaledVector(frames.normals[i] as THREE.Vector3, Math.cos(a) * r)
          .addScaledVector(frames.binormals[i] as THREE.Vector3, Math.sin(a) * r),
      );
    }
    rings.push(ring);
  }
  const corners: THREE.Vector3[] = [];
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides;
    for (let i = 0; i < count; i++) {
      const [a, b, c, d] = [rings[i]![j]!, rings[i]![k]!, rings[i + 1]![k]!, rings[i + 1]![j]!];
      corners.push(a, b, c, a, c, d);
    }
    corners.push(middles[0]!, rings[0]![k]!, rings[0]![j]!, middles[count]!, rings[count]![j]!, rings[count]![k]!);
  }
  return new Shape(new THREE.BufferGeometry().setFromPoints(corners), color);
}

/** The same thing on both sides: `make` is called with -1 and 1. */
export const pair = (make: (side: -1 | 1) => Shape | Shape[]): Shape[] => ([-1, 1] as const).flatMap(make);

/** `count` copies spread round the Y axis; `make` gets each one's index. */
export const around = (count: number, make: (index: number) => Shape, start = 0): Shape[] =>
  Array.from({ length: count }, (_, i) => make(i).turn(0, start + (i / count) * Math.PI * 2, 0));

/** Capital letters and figures on a 3 by 5 grid, one string of rows each. */
const FONT: Record<string, string> = {
  A: '757550', B: '656560', C: '744470', D: '655560', E: '746470', F: '746440', G: '745570', H: '557550', I: '722270', J: '111570', K: '556550',
  L: '444470', M: '577550', N: '755550', O: '755570', P: '757440', Q: '755710', R: '756550', S: '747170', T: '722220', U: '555570', V: '555520',
  W: '557750', X: '552550', Y: '552220', Z: '712470', '0': '755570', '1': '262270', '2': '717470', '3': '717170', '4': '557110', '5': '747170',
  '6': '747570', '7': '711110', '8': '757570', '9': '757170', '-': '007000', '!': '222020', ':': '020200', '+': '027200',
};

/** Blocky raised lettering in X and Y, facing +Z, `height` tall and centred. */
export function letters(text: string, height: number, depth: number, color: number): Shape[] {
  const cell = height / 5;
  const width = (text.length * 4 - 1) * cell;
  const out: Shape[] = [];
  [...text.toUpperCase()].forEach((character, index) => {
    [...(FONT[character] ?? '')].slice(0, 5).forEach((row, y) => {
      // Neighbouring cells in a row are one block, to save triangles.
      for (let x = 0; x < 3; x++) {
        const on = (column: number): boolean => column < 3 && ((Number(row) >> (2 - column)) & 1) === 1;
        if (!on(x)) continue;
        let run = 1;
        while (on(x + run)) run++;
        out.push(block(cell * run, cell, depth, color, 0).at((index * 4 + x + run / 2) * cell - width / 2, height / 2 - (y + 0.5) * cell, 0));
        x += run;
      }
    });
  });
  return out;
}

// ---------------------------------------------------------------- the material

const SURFACE_VERTEX = 'attribute vec3 surface;\nvarying vec3 vSurface;';
const REFLECTION = /* glsl */ `
  #if NUM_HEMI_LIGHTS > 0
  {
    vec3 mirrored = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
    float gloss = 1.0 - roughnessFactor;
    // A horizon: sky above, ground below, blurred by roughness.
    float skyward = smoothstep(-0.12 - roughnessFactor, 0.12 + roughnessFactor, mirrored.y);
    vec3 surroundings = mix(hemisphereLights[0].groundColor * 0.45, hemisphereLights[0].skyColor, skyward);
    float facing = saturate(dot(normal, geometryViewDir));
    vec3 tint = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
    tint += (max(vec3(gloss), tint) - tint) * pow(1.0 - facing, 5.0);
    reflectedLight.indirectSpecular += surroundings * tint * mix(gloss * gloss, 1.0, metalnessFactor) * 0.8;
  }
  #endif
`;

/** The shared finish for sculpted meshes: colour, roughness, metalness and glow all come from the vertices. */
export function sculptMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SURFACE_VERTEX}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurface;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vSurface.z;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${REFLECTION}`);
  };
  material.customProgramCacheKey = () => 'sculpt';
  return material;
}

let shared: THREE.MeshStandardMaterial | null = null;

export interface SculptOptions {
  /** Centre the drawing and stretch it to exactly this full size [x, y, z]. */
  fit?: Vec3;
  /** Pieces that move with the rest but may stick out of the fitted box: aerials, a bad smell. */
  loose?: readonly Shape[];
  /** How much darker the underside is than the top, 0 to 1: a cheap stand-in for soft shade. */
  shade?: number;
}

/** Merges shapes into one mesh. The shapes are used up. */
export function sculpt(shapes: readonly Shape[], options: SculptOptions = {}): THREE.Mesh {
  const merge = (list: readonly Shape[]): THREE.BufferGeometry | null => {
    if (!list.length) return null;
    const parts = list.map((shape) => shape.finish());
    const merged = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    return merged;
  };
  const main = merge(shapes) ?? new THREE.BufferGeometry();
  const loose = merge(options.loose ?? []);
  main.computeBoundingBox();
  const box = main.boundingBox as THREE.Box3;
  const shade = options.shade ?? 0.2;
  const low = box.min.y;
  const height = Math.max(1e-6, box.max.y - low);
  const colors = main.getAttribute('color') as THREE.BufferAttribute;
  const positions = main.getAttribute('position');
  for (let i = 0; i < colors.count; i++) {
    const k = 1 - shade * (1 - (positions.getY(i) - low) / height) ** 2;
    colors.setXYZ(i, colors.getX(i) * k, colors.getY(i) * k, colors.getZ(i) * k);
  }
  let geometry = main;
  if (options.fit) {
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const [w, h, d] = options.fit;
    for (const part of [main, loose]) part?.translate(-centre.x, -centre.y, -centre.z).scale(w / size.x, h / size.y, d / size.z);
  }
  if (loose) {
    geometry = mergeGeometries([main, loose]);
    main.dispose();
    loose.dispose();
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  shared ??= sculptMaterial();
  const mesh = new THREE.Mesh(geometry, shared);
  // The material belongs to every sculpted mesh, so `disposeObject` must leave it alone.
  mesh.userData[SHARED] = true;
  return mesh;
}

const drawn = new Map<string, THREE.Mesh>();

/** A sculpted mesh that is drawn once and handed out as cheap copies sharing one geometry. */
export function sculptOnce(key: string, make: () => THREE.Mesh): THREE.Mesh {
  let original = drawn.get(key);
  if (!original) drawn.set(key, (original = make()));
  return original.clone();
}
