/**
 * Road art: what is painted, dropped and worn onto the road, and the kerbs
 * along its edges. Looks only. Every line and patch is laid over the same
 * lumps the wheels ride on, a couple of centimetres up, and a whole chunk's
 * worth is one mesh.
 */
import * as THREE from 'three';
import { createRng } from '../core/rng';
import type { Rng } from '../core/rng';
import type { Profile } from './profile';
import { hash3 } from './sculpt';
import type { TrackTheme } from './themes';

export interface RoadArtEnv {
  profile: Profile;
  relief: (x: number, z: number) => number;
  seed: number;
  halfWidth: number;
  theme: TrackTheme;
}

const LIFT = 0.02;
const DASH_EVERY = 5.5;
const EDGE_LINE_AT = 4.5;
const KERB_STEP = 0.6875;

type Point = readonly [number, number];

/** Collects coloured triangles lying on the road. */
class Brush {
  readonly positions: number[] = [];
  readonly colors: number[] = [];
  constructor(private readonly at: (x: number, z: number) => number) {}

  triangle(a: Point, b: Point, c: Point, color: THREE.Color, lift = LIFT): void {
    // Wound so that it always faces up.
    const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    for (const p of up > 0 ? [a, b, c] : [a, c, b]) {
      this.positions.push(p[0], this.at(p[0], p[1]) + lift, p[1]);
      this.colors.push(color.r, color.g, color.b);
    }
  }
  quad(a: Point, b: Point, c: Point, d: Point, color: THREE.Color, lift = LIFT): void {
    this.triangle(a, b, c, color, lift);
    this.triangle(a, c, d, color, lift);
  }
  /** A stripe through a string of points. */
  ribbon(points: readonly Point[], width: number, color: THREE.Color, lift = LIFT): void {
    let previous: [Point, Point] | null = null;
    points.forEach((p, i) => {
      const before = points[Math.max(0, i - 1)]!;
      const after = points[Math.min(points.length - 1, i + 1)]!;
      const dx = after[0] - before[0];
      const dz = after[1] - before[1];
      const long = Math.hypot(dx, dz) || 1;
      const across: Point = [(dz / long) * width * 0.5, (-dx / long) * width * 0.5];
      const edge: [Point, Point] = [[p[0] - across[0], p[1] - across[1]], [p[0] + across[0], p[1] + across[1]]];
      if (previous) this.quad(previous[0], previous[1], edge[1], edge[0], color, lift);
      previous = edge;
    });
  }
  /** A straight stripe down the road from z0 to z1, following every lump. */
  stripe(x: number, z0: number, z1: number, width: number, color: THREE.Color, lift = LIFT): void {
    const steps = Math.max(1, Math.round((z1 - z0) / 0.275));
    const points: Point[] = [];
    for (let i = 0; i <= steps; i++) points.push([x, z0 + ((z1 - z0) * i) / steps]);
    this.ribbon(points, width, color, lift);
  }
  /** A flat blot: round, ragged or long. */
  blot(x: number, z: number, rx: number, rz: number, sides: number, color: THREE.Color, rng: Rng, ragged = 0.3, lift = LIFT): void {
    const ring: Point[] = [];
    const turn = rng.range(0, 6);
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + turn;
      const r = 1 - rng.next() * ragged;
      ring.push([x + Math.cos(a) * rx * r, z + Math.sin(a) * rz * r]);
    }
    const half = ring.map(([px, pz]): Point => [(px + x) / 2, (pz + z) / 2]);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.triangle([x, z], half[i]!, half[j]!, color, lift);
      this.quad(half[i]!, ring[i]!, ring[j]!, half[j]!, color, lift);
    }
  }
}

export function createRoadArt(env: RoadArtEnv) {
  const { profile, relief, theme, halfWidth } = env;
  const { road } = theme;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const kerbMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  const surface = (x: number, z: number): number => profile.heightAt(z) + relief(x, z);
  const mix = (a: number, b: number, t: number): THREE.Color => new THREE.Color(a).lerp(new THREE.Color(b), t);

  /** A pair of tyre marks that swerve, as somebody's evening went wrong. */
  function skid(brush: Brush, rng: Rng, z0: number, color: THREE.Color): void {
    const x0 = rng.range(-2.6, 2.6);
    const long = rng.range(6, 15);
    const swerve = rng.range(-1.6, 1.6);
    const steps = Math.round(long / 0.5);
    for (const side of [-0.62, 0.62]) {
      const points: Point[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        points.push([Math.max(-4.7, Math.min(4.7, x0 + side + swerve * t * t + 0.3 * Math.sin(t * 7) * t)), z0 + long * t]);
      }
      brush.ribbon(points, 0.24, color, LIFT * 0.8);
    }
  }
  function crack(brush: Brush, rng: Rng, x: number, z: number, color: THREE.Color): void {
    const points: Point[] = [[x, z]];
    let heading = rng.range(0, 6);
    for (let i = 0; i < 7; i++) {
      heading += rng.range(-0.9, 0.9);
      const [px, pz] = points[points.length - 1]!;
      points.push([Math.max(-4.8, Math.min(4.8, px + Math.cos(heading) * 0.42)), pz + Math.sin(heading) * 0.42]);
    }
    brush.ribbon(points, 0.05, color);
    const [bx, bz] = points[3]!;
    brush.ribbon([[bx, bz], [Math.max(-4.8, Math.min(4.8, bx + rng.range(-0.7, 0.7))), bz + rng.range(-0.7, 0.7)]], 0.04, color);
  }
  /** A fat arrow down the hill, in case of doubt. */
  function arrow(brush: Brush, x: number, z: number, color: THREE.Color): void {
    brush.stripe(x, z, z + 2.2, 0.34, color);
    for (let i = 0; i < 4; i++) {
      const w0 = 0.72 * (1 - i / 4);
      const w1 = 0.72 * (1 - (i + 1) / 4);
      brush.quad([x - w0, z + 2.2 + i * 0.35], [x + w0, z + 2.2 + i * 0.35], [x + w1, z + 2.55 + i * 0.35], [x - w1, z + 2.55 + i * 0.35], color);
    }
  }
  function star(brush: Brush, x: number, z: number, r: number, color: THREE.Color): void {
    const at = (i: number): Point => [x + Math.sin((i / 10) * Math.PI * 2) * r * (i % 2 ? 0.45 : 1), z + Math.cos((i / 10) * Math.PI * 2) * r * (i % 2 ? 0.45 : 1)];
    for (let i = 0; i < 10; i++) brush.triangle([x, z], at(i), at((i + 1) % 10), color);
  }

  /** The bits that differ from theme to theme. `z0` starts a 44 m stretch. */
  const DETAILS: Record<TrackTheme['id'], (brush: Brush, rng: Rng, z0: number, long: number) => void> = {
    toy(brush, rng, z0, long) {
      // The clips where one piece of track snaps onto the next.
      const seam = mix(road.color, 0x7a2f10, 0.55);
      for (let z = z0; z < z0 + long - 1; z += DASH_EVERY) {
        for (let i = 0; i < 16; i++) brush.quad([-5 + i * 0.625, z - 0.05], [-4.375 + i * 0.625, z - 0.05], [-4.375 + i * 0.625, z + 0.05], [-5 + i * 0.625, z + 0.05], seam);
      }
      const stickers = [0xffd23f, 0x2f8fd8, 0xffffff, 0x57b85a];
      if (rng.chance(0.8)) star(brush, rng.pick([-3.3, 3.3]), z0 + rng.range(6, 38), 0.95, new THREE.Color(rng.pick(stickers)));
      if (rng.chance(0.6)) arrow(brush, rng.pick([-3.3, 3.3]), z0 + rng.range(4, 36), new THREE.Color(0xfff3d6));
    },
    paved(brush, rng, z0) {
      const tar = mix(road.color, 0x17181d, 0.6);
      for (let i = rng.int(3, 6); i > 0; i--) crack(brush, rng, rng.range(-4.2, 4.2), z0 + rng.range(1, 42), tar);
      for (let i = rng.int(1, 2); i > 0; i--) {
        // A square of newer tarmac, not quite the right colour.
        const x = rng.range(-3.4, 3.4);
        const z = z0 + rng.range(3, 38);
        const w = rng.range(0.6, 1.1);
        const steps = rng.int(4, 9);
        for (let k = 0; k < steps; k++) brush.quad([x - w, z + k * 0.35], [x + w, z + k * 0.35], [x + w, z + k * 0.35 + 0.35], [x - w, z + k * 0.35 + 0.35], tar, LIFT * 0.5);
      }
      if (rng.chance(0.7)) skid(brush, rng, z0 + rng.range(2, 26), mix(road.color, 0x101116, 0.7));
      if (rng.chance(0.4)) {
        const x = rng.pick([-2.6, 2.6]);
        const z = z0 + rng.range(4, 40);
        brush.blot(x, z, 0.46, 0.46, 12, new THREE.Color(0x73767e), rng, 0);
        brush.blot(x, z, 0.34, 0.34, 12, new THREE.Color(0x565962), rng, 0, LIFT * 1.6);
      }
      if (rng.chance(0.45)) for (const x of [-2.5, 2.5]) arrow(brush, x, z0 + 20, new THREE.Color(0xeeeeea));
      if (rng.chance(0.22)) {
        const z = z0 + rng.range(6, 34);
        for (let i = 0; i < 8; i++) brush.stripe(-3.85 + i * 1.1, z, z + 2.75, 0.55, new THREE.Color(0xeeeeea));
      }
    },
    dirt(brush, rng, z0) {
      const pale = mix(road.color, 0xe0b98a, 0.45);
      const dark = mix(road.color, 0x3f2616, 0.45);
      const green = mix(road.color, 0x7f9c3e, 0.45);
      for (let i = 0; i < 26; i++) brush.blot(rng.range(-4.8, 4.8), z0 + rng.range(0.5, 43.5), rng.range(0.06, 0.2), rng.range(0.06, 0.2), 5, rng.chance() ? pale : dark, rng);
      // Grass has a go at the middle.
      for (let i = 0; i < 16; i++) brush.blot(rng.range(-0.55, 0.55), z0 + rng.range(1, 43), rng.range(0.12, 0.26), rng.range(0.25, 0.6), 7, green.clone().multiplyScalar(rng.range(0.8, 1.15)), rng, 0.5);
      for (let i = 0; i < 9; i++) brush.blot(rng.pick([-1, 1]) * rng.range(4.1, 4.7), z0 + rng.range(1, 43), rng.range(0.15, 0.3), rng.range(0.4, 1.1), 7, green.clone().multiplyScalar(rng.range(0.8, 1.1)), rng, 0.5);
      if (rng.chance(0.4)) {
        // Hoofprints, wandering across. The cow got there first.
        let x = rng.range(-3.5, -1);
        let z = z0 + rng.range(3, 24);
        for (let i = 0; i < 11 && x < 4.4; i++) {
          for (const half of [-0.07, 0.07]) brush.blot(x + half, z + (i % 2 ? 0.3 : 0), 0.06, 0.13, 6, dark, rng, 0.1);
          x += 0.5;
          z += 0.95;
        }
      }
      if (rng.chance(0.4)) skid(brush, rng, z0 + rng.range(2, 26), dark);
    },
    desert(brush, rng, z0) {
      const sand = mix(road.color, 0xffe9bd, 0.55);
      const dark = mix(road.color, 0x7a4620, 0.45);
      // Drifts blowing across, in ribs.
      for (let i = rng.int(2, 4); i > 0; i--) {
        const side = rng.pick([-1, 1]);
        const z = z0 + rng.range(3, 38);
        const reach = rng.range(1.5, 3.4);
        for (let k = 0; k < 6; k++) {
          const points: Point[] = [];
          for (let p = 0; p <= 6; p++) points.push([side * (4.9 - reach * (1 - k * 0.12) * (p / 6)), z + k * 0.55 + Math.sin(p * 0.9 + k) * 0.16]);
          brush.ribbon(points, 0.2 - k * 0.012, sand);
        }
      }
      for (let i = 0; i < 18; i++) brush.blot(rng.range(-4.8, 4.8), z0 + rng.range(0.5, 43.5), rng.range(0.05, 0.16), rng.range(0.05, 0.16), 5, rng.chance() ? dark : sand, rng);
      for (let i = rng.int(1, 3); i > 0; i--) crack(brush, rng, rng.range(-4, 4), z0 + rng.range(1, 42), dark);
      if (rng.chance(0.35)) skid(brush, rng, z0 + rng.range(2, 26), dark);
    },
    snow(brush, rng, z0, long) {
      const packed = mix(road.color, 0x86aecb, 0.5);
      const white = mix(road.color, 0xffffff, 0.55);
      for (let i = 0; i < 12; i++) brush.blot(rng.range(-4.6, 4.6), z0 + rng.range(1, 43), rng.range(0.15, 0.38), rng.range(0.25, 0.7), 9, white, rng, 0.45);
      if (rng.chance(0.7)) {
        // Somebody skied down here.
        const x0 = rng.range(-3, 3);
        const wave = rng.range(0.4, 1.2);
        const at = rng.range(0, 6);
        for (const side of [-0.13, 0.13]) {
          const points: Point[] = [];
          for (let i = 0; i <= long / 0.6; i++) points.push([Math.max(-4.8, Math.min(4.8, x0 + side + Math.sin(i * 0.17 + at) * wave * Math.sin((i / (long / 0.6)) * Math.PI))), z0 + i * 0.6]);
          brush.ribbon(points, 0.1, packed);
        }
      }
      if (rng.chance(0.35)) {
        // Somebody much larger walked across. Barefoot.
        let x = -4.2;
        let z = z0 + rng.range(4, 24);
        for (let i = 0; x < 4.3; i++) {
          const foot = z + (i % 2 ? 0.75 : 0);
          brush.blot(x, foot, 0.5, 0.24, 9, packed, rng, 0.08);
          for (let toe = 0; toe < 4; toe++) brush.blot(x + 0.58, foot - 0.2 + toe * 0.13, 0.09, 0.06, 6, packed, rng, 0);
          x += 1.35;
          z += 0.8;
        }
      }
    },
  };

  /** A low kerb down one side, following the hill, in the theme's colours. */
  function kerb(z0: number, z1: number): THREE.Mesh | null {
    const look = theme.kerb;
    if (!look) return null;
    const colors = look.colors.map((c) => new THREE.Color(c));
    const outer = halfWidth / 0.9;
    const wide = outer - halfWidth;
    const positions: number[] = [];
    const paint: number[] = [];
    const tint = new THREE.Color();
    const rows = Math.round((z1 - z0) / KERB_STEP);
    const section = (z: number, side: number): [number, number, number][] => {
      const base = profile.heightAt(z);
      const heap = 1 + look.lump * (hash3(z, side, 0, env.seed) * 2 - 1);
      const top = look.height * heap;
      return [
        [side * (halfWidth - 0.02), base - 0.12, z],
        [side * (halfWidth + 0.02), base + top * 0.7, z],
        [side * (halfWidth + wide * 0.3), base + top, z],
        [side * (halfWidth + wide * 0.8), base + top * 0.96, z],
        [side * (outer + look.lump * 0.25 * heap), base - 0.35, z],
      ];
    };
    for (const side of [-1, 1]) {
      for (let r = 0; r < rows; r++) {
        const za = z0 + r * KERB_STEP;
        const a = section(za, side);
        const b = section(za + KERB_STEP, side);
        const n = Math.floor((za + 0.01) / look.run);
        const color = colors[((n % colors.length) + colors.length) % colors.length]!;
        for (let c = 0; c < a.length - 1; c++) {
          tint.copy(color).multiplyScalar((0.95 + 0.1 * hash3(za, c, side, env.seed)) * (c === 0 || c === 3 ? 0.8 : 1));
          const quad = side > 0 ? [a[c]!, b[c]!, a[c + 1]!, a[c + 1]!, b[c]!, b[c + 1]!] : [a[c]!, a[c + 1]!, b[c]!, a[c + 1]!, b[c + 1]!, b[c]!];
          for (const p of quad) {
            positions.push(...p);
            paint.push(tint.r, tint.g, tint.b);
          }
        }
      }
    }
    return new THREE.Mesh(geometryOf(positions, paint), kerbMaterial);
  }

  function geometryOf(positions: number[], colors: number[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

  return {
    /** Everything lying on or edging the road between z0 and z1. The caller disposes the geometries. */
    build(z0: number, z1: number): THREE.Mesh[] {
      const brush = new Brush(surface);
      if (road.centreLine !== null) {
        const color = new THREE.Color(road.centreLine);
        for (let z = z0; z < z1 - 0.1; z += DASH_EVERY) brush.stripe(0, z + DASH_EVERY * 0.275, z + DASH_EVERY * 0.725, 0.3, color);
      }
      for (const { at, width, color } of [...(road.edgeLine === null ? [] : [{ at: EDGE_LINE_AT, width: 0.18, color: road.edgeLine }]), ...(road.stripes ?? [])]) {
        for (const side of [-1, 1]) brush.stripe(side * at, z0, z1, width, new THREE.Color(color));
      }
      const from = Math.max(0, z0);
      if (from === 0) {
        // The line itself, in chequers.
        const ink = [new THREE.Color(0x15161c), new THREE.Color(0xf7f7f2)];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 20; c++) brush.quad([-5 + c * 0.5, 2.6 + r * 0.5], [-4.5 + c * 0.5, 2.6 + r * 0.5], [-4.5 + c * 0.5, 3.1 + r * 0.5], [-5 + c * 0.5, 3.1 + r * 0.5], ink[(r + c) % 2]!, LIFT * 1.6);
      }
      DETAILS[theme.id](brush, createRng(env.seed).fork(`road-${Math.round(from)}`), from, z1 - from);
      const art = new THREE.Mesh(geometryOf(brush.positions, brush.colors), material);
      // Paint takes shadows but must not cast them.
      art.userData.noShadow = true;
      art.receiveShadow = true;
      const edge = kerb(z0, z1);
      return edge ? [art, edge] : [art];
    },
    dispose(): void {
      material.dispose();
      kerbMaterial.dispose();
    },
  };
}
