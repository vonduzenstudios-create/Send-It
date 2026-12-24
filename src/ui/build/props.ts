/**
 * Code-drawn scenery for the build yard: the turntable the vehicle is built
 * on, the pile bay, and the scrapyard round them. The truck is in truck.ts.
 * Each is created through `assets.visual`, so naming a model there later
 * swaps the looks without touching anything else.
 *
 * Everything that never moves is merged into a couple of meshes, so a yard
 * full of clutter still costs next to nothing to draw. Looks only: the solid
 * floor, turntable and walls are colliders in yard.ts. Things that stand up
 * are kept clear of the bay and the turntable, where items get dropped.
 */
import * as THREE from 'three';
import type { Assets } from '../../core/assets';
import { createRng } from '../../core/rng';
import { Shape, around, ball, block, letters, pair, rod, sculpt, slab, tube, turned } from '../../core/sculpt';

const PI = Math.PI;
const INK = 0x262932;
const HAZARD = 0xffc928;
const CREAM = 0xfff2d8;
const RUBBER = 0x292b33;
const STEEL = 0x9aa3af;
const CHROME = 0xd7dde4;
const RUST = 0xa3542a;
const RED = 0xe5402f;
const TEAL = 0x25a7a0;
const WOOD = 0xc08c55;
const WOOD_DARK = 0x86592f;
const CONCRETE = 0xc3c2ba;

export const TURNTABLE_RADIUS = 2.5;
export const TURNTABLE_HEIGHT = 0.3;

/** A flat marking lying on the ground, `y` just above whatever it is painted on. */
const paint = (shape: THREE.BufferGeometry, color: number, y: number): Shape => new Shape(shape.rotateX(-PI / 2), color).at(0, y, 0).shine(0.95);
const disc = (radius: number, color: number, y: number, sides = 18): Shape => paint(new THREE.CircleGeometry(radius, sides), color, y);
const strip = (width: number, length: number, color: number, y: number): Shape => paint(new THREE.PlaneGeometry(width, length), color, y);

/** The round platform the vehicle is built on. `spin` rotates with the vehicle. */
export function createTurntable(assets: Assets): { object: THREE.Group; spin: THREE.Group } {
  const object = new THREE.Group();
  const spin = new THREE.Group();
  const R = TURNTABLE_RADIUS;
  const H = TURNTABLE_HEIGHT;
  object.add(
    assets.visual(null, () =>
      sculpt(
        [
          turned([[R + 0.45, 0], [R + 0.42, 0.1], [R + 0.26, H * 0.62], [R - 0.1, H * 0.62]], 0x4b5160, 40).shine(0.6, 0.3),
          // Bolts, and little lamps between them.
          ...around(16, (i) => (i % 2 ? rod(0.05, 0.05, 0.05, CHROME, 6).shine(0.25, 0.9) : ball(0.055, 0xffb52e, 1).glow(1)).at(0, 0.15, R + 0.35)),
        ],
        { shade: 0 },
      ),
    ),
  );
  spin.add(
    assets.visual(null, () => {
      const stripes = 32;
      const plate: Shape[] = [
        rod(R, R, H * 0.45, 0x59606f, 48).at(0, H * 0.74, 0).shine(0.55, 0.3),
        disc(R - 0.42, 0x8b94a3, H + 0.012, 48).shine(0.5, 0.35),
        disc(0.62, HAZARD, H + 0.018, 28), disc(0.5, INK, H + 0.022, 28),
        // A star in the middle, for the star of the show.
        paint(new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
          const r = i % 2 ? 0.18 : 0.42;
          return new THREE.Vector2(Math.sin((i / 10) * PI * 2) * r, Math.cos((i / 10) * PI * 2) * r);
        }))), CREAM, H + 0.026),
      ];
      // Hazard stripes round the rim, slanted, so you can see it turn.
      for (let i = 0; i < stripes; i++) {
        const a = (i / stripes) * PI * 2;
        const w = (PI / stripes) * 1.0;
        const lean = 0.07;
        const at = (r: number, angle: number): [number, number] => [Math.sin(angle) * r, Math.cos(angle) * r];
        plate.push(paint(new THREE.ShapeGeometry(new THREE.Shape([at(R - 0.4, a - w + lean), at(R - 0.4, a + w + lean), at(R - 0.02, a + w - lean), at(R - 0.02, a - w - lean)].map(([x, y]) => new THREE.Vector2(x, y)))), i % 2 ? INK : HAZARD, H + 0.014).shine(0.6));
      }
      // Raised treads, laid like chequer plate.
      for (const [ring, count] of [[0.95, 10], [1.35, 14], [1.75, 18]] as const) {
        plate.push(...around(count, (i) => block(0.2, 0.012, 0.055, 0xaab3c0, 0).turn(0, i % 2 ? 0.8 : -0.8, 0).at(0, H + 0.016, ring).shine(0.35, 0.6)));
      }
      return sculpt(plate, { shade: 0 });
    }),
  );
  object.add(spin);
  return { object, spin };
}

// ---------------------------------------------------------------- the ground

/** Bare earth as far as the fog, going from dry to weedy and back. */
function drawEarth(): THREE.Object3D {
  const land = new THREE.PlaneGeometry(240, 240, 40, 40);
  land.rotateX(-PI / 2);
  return sculpt(
    [
      new Shape(land, 0xcfab72)
        .stain((x, _, z) => {
          const n = Math.sin(x * 0.31) * Math.cos(z * 0.27) + Math.sin(x * 0.11 + z * 0.17 + 2);
          return new THREE.Color(0xcfab72).lerp(new THREE.Color(n > 0 ? 0x9aa552 : 0xb98a55), Math.min(1, Math.abs(n) * 0.6)).getHex();
        })
        .at(0, -0.05, 0)
        .shine(1),
    ],
    { shade: 0 },
  );
}

/** Worn tarmac with everything that has ever been spilled on it. */
function drawTarmac(bay: { halfWidth: number; back: number; front: number }): THREE.Object3D {
  const rng = createRng(41);
  const out: Shape[] = [];
  const slabGeometry = new THREE.PlaneGeometry(13, 42, 26, 84);
  slabGeometry.rotateX(-PI / 2);
  out.push(
    new Shape(slabGeometry, 0x7f8694)
      .at(0, 0, 7)
      .pattern((x, _, z) => {
        const n = Math.sin(x * 1.7 + Math.sin(z * 0.9) * 1.4) + Math.sin(z * 1.3 + x * 0.6);
        const speck = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
        return new THREE.Color(0x7f8694).lerp(new THREE.Color(n > 0 ? 0x939aa6 : 0x6c7280), Math.min(1, Math.abs(n) * 0.32 + (speck - Math.floor(speck)) * 0.16)).getHex();
      })
      // The edges have crumbled away into the dirt.
      .bend((p) => {
        const edge = Math.max(Math.abs(p.x) - 5.9, Math.abs(p.z - 7) - 20);
        if (edge > 0) {
          p.x += Math.sin(p.z * 2.3) * 0.3 + Math.sin(p.z * 5.1) * 0.15;
          p.y -= 0.045;
        }
      })
      .shine(0.95),
  );
  // Patches where it has been dug up and filled in, a different black each time.
  for (const [x, z, w, d, a, c] of [[-3.9, 6.8, 1.9, 2.6, 0.1, 0x5f6572], [3.6, -6.4, 1.8, 1.5, -0.2, 0x686e7b], [3.9, 9.8, 1.4, 3, 0.05, 0x5b616e]] as const) out.push(strip(w, d, c, 0).turn(0, a, 0).at(x, 0.006, z));
  // Cracks: wandering lines, thin at the ends.
  const crack = (x: number, z: number, heading: number, length: number): void => {
    let [px, pz, a] = [x, z, heading];
    const steps = Math.round(length / 0.28);
    for (let i = 0; i < steps; i++) {
      a += rng.range(-0.75, 0.75);
      a += (heading - a) * 0.3;
      const wide = 0.055 * Math.sin((PI * (i + 0.6)) / steps) + 0.012;
      out.push(strip(wide, 0.32, 0x4a4f5b, 0.009).turn(0, a, 0).at(px + Math.sin(a) * 0.14, 0, pz + Math.cos(a) * 0.14));
      px += Math.sin(a) * 0.28;
      pz += Math.cos(a) * 0.28;
    }
  };
  crack(-3.6, -6.6, 0.5, 2.6); crack(-4.6, -1.8, 1.1, 1.7); crack(3.1, -0.9, -2.4, 1.3); crack(3.2, 4.4, 0.4, 3.4); crack(-3.2, 5.6, 2.2, 2); crack(1.2, 7.2, 1, 3); crack(-1.5, -7.4, 1.8, 2.4);
  // Oil: a dark pool with a rainbow in it.
  const spill = (x: number, z: number, r: number): void => {
    const blot = (size: number, color: number, y: number): Shape => disc(size, color, y, 16).bend((p) => { const a = Math.atan2(p.z, p.x); const k = 1 + 0.1 * Math.sin(a * 2 + x * 3) + 0.09 * Math.sin(a * 5 + z) + 0.05 * Math.sin(a * 7); p.x *= k; p.z *= k * 0.8; });
    out.push(blot(r, 0x474b57, 0.012).at(x, 0, z).shine(0.35), blot(r * 0.72, 0x4c4f7c, 0.016).at(x + r * 0.05, 0, z).shine(0.2), blot(r * 0.46, 0x3f7f86, 0.02).at(x + r * 0.1, 0, z).shine(0.15), blot(r * 0.2, 0x7f5a94, 0.024).at(x + r * 0.12, 0, z).shine(0.15));
  };
  spill(-3.4, -0.9, 0.42); spill(3.35, -5.6, 0.55); spill(-2.2, 7.4, 0.7); spill(3.3, 1.2, 0.3);
  // Tyre tracks where the truck always comes in.
  for (const x of [-1.05, 0.92]) for (let i = 0; i < 34; i++) out.push(strip(0.46, 0.13, 0x626875, 0.007).turn(0, 0.35 * (x < 0 ? 1 : -1), 0).at(x + Math.sin(i * 0.3) * 0.05, 0, 5.5 + i * 0.34));
  // Painted guides: an arrow from the pile to the turntable each side, and an edge line.
  for (const side of [-1, 1]) {
    out.push(strip(0.12, 1.5, 0xf4e6b4, 0.01).at(side * 3.15, 0, -2.2 + 1.7), paint(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.26, 0), new THREE.Vector2(0.26, 0), new THREE.Vector2(0, 0.42)])), 0xf4e6b4, 0.01).at(side * 3.15, 0, -1.2));
    for (let i = 0; i < 9; i++) out.push(strip(0.14, 1.1, 0xe9c04a, 0.008).at(side * 5.2, 0, -8 + i * 2.3));
  }

  // ------------------------------------------------------------ the pile bay
  const depth = bay.front - bay.back;
  const mid = (bay.front + bay.back) / 2;
  out.push(
    // A concrete floor, stained in the middle by everything dumped on it.
    new Shape(new THREE.PlaneGeometry(bay.halfWidth * 2, depth, 14, 14).rotateX(-PI / 2), 0xa9a79e)
      .stain((x, _, z) => {
        const out = Math.hypot(x / bay.halfWidth, z / (depth / 2));
        const n = Math.sin(x * 2.9 + z * 1.3) * 0.12 + Math.sin(z * 3.7 - x) * 0.1;
        return new THREE.Color(0xb7b3a6).lerp(new THREE.Color(0x7d766c), THREE.MathUtils.clamp(1.05 - out + n, 0, 0.9)).getHex();
      })
      .at(0, 0.014, mid),
    ...[-0.8, 0.8].map((x) => strip(0.03, depth, 0x6f6a61, 0.018).at(x, 0, mid)), ...[-0.8, 0.85].map((z) => strip(bay.halfWidth * 2, 0.03, 0x6f6a61, 0.018).at(0, 0, mid + z)),
  );
  // Scrapes from a thousand buckets.
  for (let i = 0; i < 12; i++) out.push(strip(0.02 + rng.range(0, 0.02), rng.range(0.4, 1.1), 0xcfcabb, 0.02).turn(0, rng.range(-0.3, 0.3), 0).at(rng.range(-2, 2), 0, mid + rng.range(-1.7, 1.7)));
  return sculpt(out, { shade: 0 });
}

/** The low walls round the bay: old railway sleepers and concrete, bashed about. */
function drawBay(bay: { halfWidth: number; back: number; front: number }): THREE.Object3D {
  const out: Shape[] = [];
  const height = 0.34;
  const kerb = (w: number, d: number, x: number, z: number, i: number): void => {
    out.push(block(w, height, d, i % 3 === 1 ? 0xb5b3aa : CONCRETE, 0.04).at(x, height / 2, z).rough(0.008, i).shine(0.95));
  };
  const length = (bay.front - bay.back + 0.3) / 4;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = bay.back - 0.15 + (i + 0.5) * length;
      kerb(0.3, length - 0.04, side * (bay.halfWidth + 0.17), z, i + side);
      // Hazard paint on top, most of it knocked off.
      for (const k of [-1, 0, 1]) if ((i * 3 + k + side) % 4) out.push(strip(0.24, 0.17, k % 2 ? INK : HAZARD, height + 0.004).at(side * (bay.halfWidth + 0.17), 0, z + k * 0.34));
    }
    // Bollards at the open end, for the truck to find in the dark.
    const [x, z] = [side * (bay.halfWidth + 0.2), bay.front + 0.42];
    out.push(rod(0.13, 0.14, 0.72, HAZARD, 12).at(x, 0.36, z).shine(0.4), ball(0.13, HAZARD, 2).size(1, 0.6, 1).at(x, 0.72, z).shine(0.4), ...[0.26, 0.5].map((y) => rod(0.142, 0.142, 0.11, INK, 12).at(x, y, z)));
  }
  for (let i = 0; i < 4; i++) kerb((bay.halfWidth * 2 + 0.6) / 4 - 0.04, 0.28, (i - 1.5) * ((bay.halfWidth * 2 + 0.6) / 4), bay.back - 0.17, i + 7);
  const teeth = 11;
  const w = (bay.halfWidth * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const x = (i - (teeth - 1) / 2) * w;
    out.push(paint(new THREE.ShapeGeometry(new THREE.Shape([[-w / 2 - 0.08, -0.15], [w / 2 - 0.08, -0.15], [w / 2 + 0.08, 0.15], [-w / 2 + 0.08, 0.15]].map(([px, py]) => new THREE.Vector2(px, py)))), i % 2 ? INK : HAZARD, 0.022).at(x, 0, bay.front + 0.15));
  }
  return sculpt(out, { shade: 0.1 });
}

// ---------------------------------------------------------------- the clutter

const move = (shapes: Shape[], x: number, y: number, z: number, turn = 0): Shape[] => shapes.map((s) => s.turn(0, turn, 0).at(x, y, z));

const tyre = (r: number, wide: number): Shape => turned([[r * 0.55, -wide / 2], [r * 0.92, -wide / 2], [r, -wide * 0.3], [r, wide * 0.3], [r * 0.92, wide / 2], [r * 0.55, wide / 2], [r * 0.55, -wide / 2]], RUBBER, 13);

function tyreStack(count: number, seed: number): Shape[] {
  const rng = createRng(seed);
  return Array.from({ length: count }, (_, i) => tyre(0.46, 0.27).at(rng.range(-0.07, 0.07), 0.14 + i * 0.275, rng.range(-0.07, 0.07)));
}

/** A car that has been through the crusher: one crumpled brick, still smiling. */
function crushedCar(color: number, seed: number): Shape[] {
  const brick = (w: number, h: number, d: number, c: number): Shape => new Shape(new THREE.BoxGeometry(w, h, d, 7, 2, 5), c).rough(0.09, seed).facet().shine(0.4, 0.2);
  return [
    brick(2.9, 0.62, 1.45, color).at(0, 0.42, 0),
    brick(1.5, 0.34, 1.3, color).at(-0.15, 0.82, 0),
    block(1.1, 0.16, 1.4, 0x5c7f92, 0.02).at(-0.15, 0.84, 0).shine(0.1),
    ...pair((side) => [
      tyre(0.3, 0.18).turn(PI / 2).turn(0, 0, 0.3).at(-0.9, 0.26, side * 0.72), tyre(0.3, 0.18).turn(PI / 2).turn(0, 0.2, 0).at(0.95, 0.24, side * 0.7),
      rod(0.13, 0.13, 0.08, 0xfff0b0, 10).turn(0, 0, PI / 2).at(1.48, 0.46, side * 0.45).shine(0.2),
    ]),
    block(0.1, 0.14, 1.5, CHROME, 0.03).turn(0.06, 0.05, 0).at(1.5, 0.24, 0).shine(0.2, 0.9),
  ];
}

const drum = (color: number, lying = false): Shape[] => {
  const parts = [
    rod(0.3, 0.3, 0.9, color, 16).at(0, 0.45, 0).shine(0.4).pattern((x, y, z) => (Math.sin(x * 23 + y * 11 + z * 17) > 0.9 ? RUST : null)),
    ...[0.02, 0.3, 0.6, 0.88].map((y) => rod(0.32, 0.32, 0.035, color, 16).at(0, y, 0).shine(0.35)),
    rod(0.05, 0.05, 0.03, CHROME, 8).at(0.14, 0.91, 0).shine(0.3, 0.8),
  ];
  return lying ? parts.map((s) => s.at(0, -0.45, 0).turn(PI / 2).at(0, 0.31, 0)) : parts;
};

/** A crane with a claw, holding a bathtub over the yard as if that were normal. */
function crane(): Shape[] {
  const boom: [number, number, number] = [4.6, 8.2, 1.6];
  const lattice: Shape[] = [];
  const steps = 9;
  const at = (t: number): [number, number, number] => [boom[0] * t, 2.2 + (boom[1] - 2.2) * t, boom[2] * t];
  for (const [dy, dz] of [[0.24, 0.24], [0.24, -0.24], [-0.24, 0.24], [-0.24, -0.24]] as const) {
    const [bx, by, bz] = at(1);
    lattice.push(tube([[0, 2.2 + dy, dz], [bx, by + dy * 0.4, bz + dz * 0.4]], 0.06, HAZARD, 5));
  }
  for (let i = 0; i < steps; i++) {
    const [ax, ay, az] = at(i / steps);
    const [bx, by, bz] = at((i + 1) / steps);
    const [k, m] = [1 - (i / steps) * 0.6, 1 - ((i + 1) / steps) * 0.6];
    for (const dz of [-1, 1]) lattice.push(tube([[ax, ay + 0.24 * k * (i % 2 ? 1 : -1), az + dz * 0.24 * k], [bx, by + 0.24 * m * (i % 2 ? -1 : 1), bz + dz * 0.24 * m]], 0.035, HAZARD, 4));
  }
  const [tx, ty, tz] = boom;
  return [
    ...pair((side) => [block(2.9, 0.62, 0.62, INK, 0.2).at(0, 0.36, side * 0.95), ...[-1, -0.35, 0.35, 1].map((x) => rod(0.22, 0.22, 0.66, STEEL, 10).turn(PI / 2).at(x, 0.36, side * 0.95).shine(0.4, 0.6))]),
    rod(0.7, 0.8, 0.4, 0x4b5160, 14).at(0, 0.8, 0),
    block(2.7, 1, 1.9, HAZARD, 0.14).at(-0.4, 1.5, 0).shine(0.35), block(0.7, 1.1, 2, 0x4b5160, 0.12).at(-1.7, 1.5, 0),
    block(1.1, 1.2, 0.95, RED, 0.12).at(0.55, 2.3, 0.62).shine(0.35), block(0.8, 0.62, 1, 0x8fd4ee, 0.05).at(0.76, 2.5, 0.64).shine(0.06),
    ...lattice,
    rod(0.2, 0.2, 0.2, STEEL, 12).turn(PI / 2).at(tx, ty, tz).shine(0.3, 0.8),
    tube([[tx, ty, tz], [tx, 6.1, tz]], 0.035, INK, 4), rod(0.36, 0.42, 0.24, RED, 16).at(tx, 6, tz).shine(0.35), rod(0.44, 0.44, 0.08, STEEL, 16).at(tx, 5.86, tz).shine(0.3, 0.8),
    // The bathtub.
    ...[
      turned([[0, 0], [0.5, 0], [0.68, 0.14], [0.78, 0.62], [0.86, 0.66], [0.84, 0.7], [0.72, 0.64], [0.6, 0.18], [0, 0.12]], 0xfaf8f2, 18).size(1.45, 1, 0.8).shine(0.15),
      ...[-0.6, 0.6].flatMap((x) => [-0.28, 0.28].map((z) => ball(0.1, HAZARD, 1).at(x, -0.06, z).shine(0.25, 0.8))),
    ].map((s) => s.turn(0.1, 0.5, 0.16).at(tx, 5.12, tz)),
  ];
}

/** A shipping container that has become the office. */
function office(): Shape[] {
  const wall = (z: number): Shape[] => Array.from({ length: 16 }, (_, i) => block(0.16, 2.2, 0.07, 0x1f8f89, 0).at(-2.55 + i * 0.34, 1.35, z));
  return [
    block(5.6, 2.5, 2.3, TEAL, 0.05).at(0, 1.35, 0).fade(0x1c6f6b).shine(0.5), ...wall(1.16), ...wall(-1.16),
    ...[0.12, 2.6].map((y) => block(5.7, 0.16, 2.4, 0x176a66, 0.04).at(0, y, 0)),
    block(0.95, 1.9, 0.08, CREAM, 0.03).at(1.75, 1.2, 1.2), ball(0.05, HAZARD, 1).at(2.1, 1.2, 1.28).shine(0.2, 0.9), block(0.5, 0.45, 0.04, 0x8fd4ee, 0).at(1.75, 1.65, 1.25).shine(0.08),
    block(1.7, 0.95, 0.08, WOOD_DARK, 0.03).at(-0.7, 1.55, 1.2), block(1.5, 0.76, 0.06, 0xffe7a0, 0).at(-0.7, 1.55, 1.24).glow(0.45), block(0.06, 0.8, 0.06, WOOD_DARK, 0).at(-0.7, 1.55, 1.27),
    // A striped awning, because it is also the snack bar.
    ...Array.from({ length: 8 }, (_, i) => block(0.25, 0.05, 0.85, i % 2 ? CREAM : RED, 0).turn(0.45).at(-1.58 + i * 0.25, 2.2, 1.52)),
    block(2.1, 0.9, 0.08, INK, 0.04).at(-1.2, 3.2, 0.9), ...letters('OPEN', 0.5, 0.05, 0xff5a7a).map((s) => s.at(-1.2, 3.2, 0.97).glow(1.2)),
    ...pair((side) => rod(0.04, 0.04, 0.5, INK, 6).at(-1.2 + side * 0.8, 2.75, 0.9)),
    // A satellite dish made from a wok.
    turned([[0, 0], [0.3, 0.05], [0.5, 0.2], [0.52, 0.2], [0.3, 0.02], [0, -0.03]], CHROME, 16).turn(0.9, 0.5, 0).at(1.9, 3.15, 0).shine(0.3, 0.6), rod(0.04, 0.04, 0.5, INK, 6).at(1.9, 2.9, 0),
  ];
}

/** The back fence: no two boards the same, patched with whatever was lying about. */
function fence(): Shape[] {
  const rng = createRng(9);
  const out: Shape[] = [];
  const tones = [0xb98552, 0xa9744a, 0xc89a66, 0x9c6b42, 0xb07d4e];
  for (let i = -15; i <= 15; i++) {
    if (i === 4) continue; // somebody got out
    const h = 2 + rng.range(-0.16, 0.24);
    const x = i * 0.62;
    const painted = i % 9 === 2 ? 0x6fb3c4 : i % 11 === 5 ? 0xd9584a : rng.pick(tones);
    out.push(
      slab([[-0.28, 0], [0.28, 0], [0.28, h - 0.14], [0.16, h], [-0.2, h - rng.range(0, 0.1)], [-0.28, h - 0.12]], 0.09, painted, 0.012).turn(0, 0, rng.range(-0.035, 0.035)).at(x, 0, -11.6 + rng.range(-0.02, 0.02)).shine(0.9),
    );
    for (const y of [0.5, 1.4]) out.push(ball(0.025, INK, 0).at(x, y, -11.54));
  }
  for (const y of [0.5, 1.4]) out.push(block(19, 0.15, 0.1, WOOD_DARK, 0.02).at(0, y, -11.7));
  // A road sign and a car door for patches.
  out.push(rod(0.5, 0.5, 0.05, RED, 8).turn(PI / 8).turn(PI / 2).at(-5.2, 1.2, -11.5).shine(0.35), ...letters('NOPE', 0.24, 0.03, CREAM).map((s) => s.at(-5.2, 1.2, -11.45)));
  return out;
}

/** A wooden board on two legs, with blocky painted words. */
function board(lines: readonly string[], size: number, face: number, ink: number): Shape[] {
  const width = Math.max(...lines.map((line) => line.length)) * size * 0.8 + size * 0.9;
  const height = lines.length * size * 1.45 + size * 0.6;
  return [
    block(width + 0.14, height + 0.14, 0.08, WOOD_DARK, 0.03), block(width, height, 0.1, face, 0.02),
    ...pair((side) => block(0.12, height + 3.4, 0.1, WOOD_DARK, 0.02).at(side * width * 0.36, -1.7, -0.07)),
    ...lines.flatMap((line, i) => letters(line, size, 0.05, ink).map((s) => s.at(0, ((lines.length - 1) / 2 - i) * size * 1.45, 0.06))),
  ];
}

/** A hill of scrap in the distance. Lumps, with a few things you can almost make out. */
function scrapHill(seed: number, wide: number, high: number): Shape[] {
  const rng = createRng(seed);
  const tones = [0x8f7355, 0x7a7f8a, 0xa3542a, 0x5d7f96, 0xb98552, 0x6d7a56, 0xc9a24a];
  const out: Shape[] = [new Shape(new THREE.SphereGeometry(1, 14, 7), 0x8b7458).size(wide, high, wide * 0.7).rough(0.5, seed).facet()];
  for (let i = 0; i < 60; i++) {
    const a = rng.range(0, PI * 2);
    const up = rng.range(0.1, 0.95);
    const r = Math.sqrt(1 - up * up);
    const s = rng.range(0.4, 1.25);
    const thing = i % 4 === 0 ? tyre(s * 0.6, s * 0.35) : i % 4 === 1 ? rod(s * 0.35, s * 0.35, s, rng.pick(tones), 8) : block(s, s * rng.range(0.3, 0.9), s * rng.range(0.6, 1.2), rng.pick(tones), 0);
    out.push(thing.turn(rng.range(-1, 1), rng.range(0, 3), rng.range(-1, 1)).at(Math.cos(a) * wide * r, up * high, Math.sin(a) * wide * 0.7 * r));
  }
  return out;
}

const weed = (seed: number): Shape[] => {
  const rng = createRng(seed);
  return Array.from({ length: 6 }, (_, i) => rod(0, 0.045, rng.range(0.22, 0.5), i % 2 ? 0x6fa63f : 0x8dbb4c, 4).size(1, 1, 0.4).at(0, 0.16, 0).turn(rng.range(0.15, 0.6), i * 1.05, 0));
};

/** The near clutter, which throws shadows on the yard. */
function drawClutter(): THREE.Object3D {
  const out: Shape[] = [
    ...fence(),
    ...move(office(), -8.4, 0, 1.6, PI / 2 - 0.12),
    ...move(crane(), -7.4, 0, -13.4, 0.1),
    // Cars, pressed and stacked.
    ...move(crushedCar(0xe5533d, 1), -6.4, 0, -9.7, 0.2), ...move(crushedCar(0x3f9ed0, 2), -6.3, 1.02, -9.75, -0.12), ...move(crushedCar(0xf0c33c, 3), -6.5, 2.04, -9.65, 0.3),
    ...move(crushedCar(0x68b36b, 4), 8, 0, -8.8, 1.3), ...move(crushedCar(0xe98bb0, 5), 7.9, 1.02, -8.7, 1.5),
    ...move(crushedCar(0x8f7bd0, 6), -8.6, 0, 7.6, 1.2), ...move(crushedCar(0xf08a3c, 7), -8.7, 1.02, 7.5, 1.45),
    // Tyres, drums, a bench of tools and other trip hazards round the edge.
    ...move(tyreStack(5, 1), -4.7, 0, -7.6), ...move(tyreStack(3, 2), -5.7, 0, -7.2), ...move(tyreStack(4, 3), 5.5, 0, -6.8), ...move(tyreStack(3, 4), 6.4, 0, 3.4), ...move(tyreStack(6, 5), -6, 0, 12),
    tyre(0.46, 0.27).turn(1.2, 0.6, 0).at(-3.9, 0.36, -7.6),
    ...move(drum(TEAL), 5.4, 0, -4.4), ...move(drum(RED), 5.95, 0, -4.9), ...move(drum(HAZARD, true), 5.5, 0, -3.4, 0.5), ...move(drum(0x3f7fc4), -5.6, 0, -3.4), ...move(drum(HAZARD), -5.7, 0, -4.1),
    ...move(board(['BEWARE OF', 'THE DUCK'], 0.3, 0xffd23f, INK), 5.9, 2.6, -10.9, -0.14),
    ...move(board(['NO REFUNDS', 'NO BRAKES'], 0.32, CREAM, 0xc5301f), -6.4, 2.7, 4.8, PI / 2 - 0.2),
    // The gate posts the truck comes in by, with bunting for no reason.
    ...pair((side) => block(0.3, 3.6, 0.3, WOOD, 0.04).at(side * 6.6, 1.8, 15)),
    tube([[-6.6, 3.4, 15], [0, 4.9, 15], [6.6, 3.4, 15]], 0.03, INK, 4, 16),
  ];
  return sculpt(out, { shade: 0 });
}

/** Hills of scrap in the distance and weeds: too far or too small for anyone to miss their shadows. */
function drawFarOff(): THREE.Object3D {
  const out: Shape[] = [
    ...move(scrapHill(3, 5, 3.4), 15, 0, -12), ...move(scrapHill(4, 6, 4.4), -17, 0, -6), ...move(scrapHill(5, 5.5, 3.2), -15, 0, 9), ...move(scrapHill(6, 5, 3), 14, 0, 6), ...move(scrapHill(8, 6, 5), 3, 0, -24),
  ];
  for (let i = 0; i < 40; i++) {
    const rng = createRng(100 + i);
    const side = i % 2 ? 1 : -1;
    out.push(...move(weed(200 + i), i < 26 ? side * rng.range(6, 7.4) : rng.range(-9, 9), -0.03, i < 26 ? rng.range(-10, 16) : -11.3 + rng.range(0, 0.3)));
  }
  const mesh = sculpt(out, { shade: 0 });
  mesh.userData.noShadow = true;
  return mesh;
}

/** Ground, the bay for the pile, and the scrapyard all round. */
export function createGround(assets: Assets, bay: { halfWidth: number; back: number; front: number }): THREE.Group {
  const group = new THREE.Group();
  group.add(assets.visual(null, drawEarth), assets.visual(null, () => drawTarmac(bay)), assets.visual(null, () => drawBay(bay)), assets.visual(null, drawClutter), assets.visual(null, drawFarOff));

  const tree = (name: string, x: number, z: number, height: number): void => {
    const visual = assets.visual(
      `kenney-toy-car-kit/${name}`,
      () =>
        sculpt([
          rod(0.2, 0.3, height * 0.35, 0x8a5a3c, 7).at(0, height * 0.175, 0),
          rod(0, height * 0.3, height * 0.7, 0x4fae5a, 8).at(0, height * 0.65, 0),
        ]),
      { size: [height * 0.6, height, height * 0.6], fit: 'contain', anchor: 'bottom' },
    );
    visual.position.set(x, 0, z);
    group.add(visual);
  };
  tree('tree-pine', 9.4, -13.5, 6.5);
  tree('tree', 11.5, -3.5, 4.5);
  tree('tree-pine', -12.5, -13, 6);
  tree('tree-pine', 5.4, -15.5, 7.5);
  tree('tree', -2.4, -15, 5.6);
  tree('tree-pine', -12.5, 4.6, 5.5);
  return group;
}
