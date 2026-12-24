/**
 * The dump truck: a cheerful wreck with a grin for a grille, one door off
 * another truck and a teddy tied to the front. Drawn in code, in a handful of
 * meshes. Every part goes through `assets.visual`, so naming a model there
 * swaps the looks without touching how it moves.
 */
import * as THREE from 'three';
import type { Assets } from '../../core/assets';
import { Shape, around, ball, block, hoop, letters, pair, rod, sculpt, slab, tube, turned } from '../../core/sculpt';

const PI = Math.PI;
const PAINT = 0xffb81f;
const PAINT_DARK = 0xe08a12;
const CAB = 0xf2592a;
const CAB_DARK = 0xc53d1b;
const TEAL = 0x25a7a0;
const FRAME = 0x2f3441;
const RUBBER = 0x24262d;
const CHROME = 0xd9dfe6;
const STEEL = 0x98a1ad;
const RUST = 0xa3542a;
const GLASS = 0x8fd4ee;
const CREAM = 0xfff2d8;

export interface DumpTruck {
  /**
   * Place this. Its origin is on the ground under the tail (the very back of
   * the bed), and it faces +Z, so backing up means moving towards -Z.
   */
  readonly object: THREE.Group;
  /** 0 = bed flat, 1 = bed fully raised with the tailgate swung open. */
  setTip(amount: number): void;
  /** How full the bed looks, 0..1. */
  setLoad(amount: number): void;
  /** Turn the wheels for this many metres travelled (negative when reversing). */
  roll(metres: number): void;
  /** A little nose dip when it brakes: 0 = level. */
  setBrake(amount: number): void;
}

/** Height of the bed floor above the ground, and where the junk leaves it. */
export const TRUCK_BED_HEIGHT = 1.15;

/** Wheel radius. */
const R = 0.56;

/** Mud, thrown up from below: browner the lower it is. */
const muddy = (shape: Shape, from: number, to: number): Shape => {
  const mud = new THREE.Color(0x8a6238);
  const c = new THREE.Color();
  const colors = shape.geometry.getAttribute('color') as THREE.BufferAttribute;
  const positions = shape.geometry.getAttribute('position');
  for (let i = 0; i < colors.count; i++) {
    const splash = Math.sin(positions.getZ(i) * 5.1) * 0.08 + Math.sin(positions.getZ(i) * 13) * 0.05;
    const k = THREE.MathUtils.clamp((to + splash - positions.getY(i)) / (to - from), 0, 0.85);
    c.fromBufferAttribute(colors, i).lerp(mud, k);
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  return shape;
};

/** A quarter-round mudguard over a wheel at `z`, on one side. */
const guard = (x: number, z: number, width: number, color: number): Shape => {
  const outline: [number, number][] = [];
  const steps = 9;
  for (let i = 0; i <= steps; i++) outline.push([Math.cos((i / steps) * PI) * 0.84, Math.sin((i / steps) * PI) * 0.84]);
  for (let i = steps; i >= 0; i--) outline.push([Math.cos((i / steps) * PI) * 0.68, Math.sin((i / steps) * PI) * 0.68]);
  return slab(outline, width, color, 0.03).turn(0, PI / 2, 0).at(x, R - 0.02, z).shine(0.35);
};

function drawChassisAndCab(): THREE.Object3D {
  const glossy = (s: Shape): Shape => s.shine(0.28);
  const chrome = (s: Shape): Shape => s.shine(0.15, 0.95);
  const shapes: Shape[] = [
    // Rails, tank, battery box, bumpers.
    ...pair((side) => block(0.2, 0.34, 6.2, FRAME, 0.03).at(side * 0.5, 0.86, 3.4)),
    ...[0.5, 1.7, 3.1, 4.3].map((z) => block(0.9, 0.2, 0.2, FRAME, 0.02).at(0, 0.86, z)),
    chrome(rod(0.32, 0.32, 1.05, CHROME, 14).turn(PI / 2)).at(1.02, 0.74, 3.95),
    ...[3.66, 4.24].map((z) => hoop(0.33, 0.03, FRAME, 14).turn(PI / 2).at(1.02, 0.74, z)),
    muddy(block(0.55, 0.5, 0.95, TEAL, 0.05), -0.4, 0.1).at(-1.02, 0.74, 3.95),
    block(2.5, 0.2, 0.26, FRAME, 0.04).at(0, 0.62, 0.25),
    // Hazard bar, lights and a number plate at the back.
    ...Array.from({ length: 8 }, (_, i) => block(0.2, 0.2, 0.03, i % 2 ? RUBBER : PAINT, 0).at(-0.7 + i * 0.2, 0.62, 0.11)),
    ...pair((side) => [
      block(0.24, 0.18, 0.06, 0xff3b30, 0.02).at(side * 1.08, 0.62, 0.1).glow(0.9),
      block(0.6, 0.5, 0.04, RUBBER, 0).at(side * 1, 0.42, 0.34), // mudflaps
      ...letters(side < 0 ? 'UH' : 'OH', 0.2, 0.02, CREAM).map((s) => s.turn(0, PI, 0).at(side * 1, 0.36, 0.31)),
      guard(side * 1.0, 1.05, 0.64, FRAME), guard(side * 1.0, 2.4, 0.64, FRAME),
    ]),

    // Cab: rounded box, bonnet, and big round front wings.
    muddy(glossy(block(2.24, 1.1, 1.3, CAB, 0.14)), -0.55, 0).at(0, 1.55, 5.1),
    glossy(block(2.16, 0.95, 1.16, CAB, 0.16)).at(0, 2.45, 5.06),
    glossy(block(2.36, 0.2, 1.46, CAB_DARK, 0.09)).at(0, 2.98, 5.12),
    glossy(block(1.56, 0.84, 1.2, CAB, 0.18)).at(0, 1.56, 6.2),
    block(0.5, 0.05, 0.9, CREAM, 0).at(0, 1.985, 6.16), // go-faster stripe
    // Windscreen leaning back, split down the middle, with wipers and a cracked corner.
    ...pair((side) => [
      block(0.9, 0.6, 0.06, GLASS, 0.03).turn(-0.12).at(side * 0.49, 2.46, 5.67).shine(0.05).fade(0x4f9fc4),
      tube([[side * 0.12, 2.2, 5.78], [side * 0.7, 2.42, 5.74]], 0.018, RUBBER, 4),
      // Side windows, door seams, handles.
      block(0.05, 0.56, 0.74, GLASS, 0.02).at(side * 1.085, 2.46, 5.12).shine(0.05).fade(0x4f9fc4),
      chrome(block(0.07, 0.07, 0.24, CHROME, 0.02)).at(side * 1.15, 1.86, 4.78),
      chrome(block(0.36, 0.06, 0.7, STEEL, 0.02)).at(side * 1.18, 0.92, 4.86), // step
      glossy(guard(side * 0.98, 5.7, 0.5, CAB_DARK)),
      // Mirrors on stalks, like ears.
      chrome(tube([[side * 1.05, 2.72, 5.62], [side * 1.4, 2.8, 5.74], [side * 1.42, 2.44, 5.74]], 0.03, CHROME, 5)),
      block(0.2, 0.42, 0.08, FRAME, 0.04).at(side * 1.42, 2.42, 5.76),
      // Headlights: wide awake, slightly cross-eyed, under heavy brows.
      chrome(rod(0.25, 0.25, 0.2, CHROME, 14).turn(PI / 2)).at(side * 0.66, 1.62, 6.8),
      ball(0.21, 0xfff3bf, 2).size(1, 1, 0.42).at(side * 0.66, 1.62, 6.88).glow(0.9),
      rod(0.075, 0.075, 0.04, RUBBER, 10).turn(PI / 2).at(side * 0.6, 1.6, 6.985),
      glossy(block(0.5, 0.1, 0.26, CAB_DARK, 0.04)).turn(0, 0, side * 0.26).at(side * 0.66, 1.9, 6.84),
      block(0.2, 0.12, 0.1, 0xff9a1f, 0.03).at(side * 1.0, 1.42, 6.4).glow(0.8),
      // Air horns.
      chrome(turned([[0.03, 0], [0.035, 0.4], [0.1, 0.6]], CHROME, 10).turn(PI / 2)).at(side * 0.2 - 0.55, 3.18, 4.9),
    ]),
    // The driver's door came off another truck; the other one has been in a fight.
    muddy(block(0.05, 0.92, 0.86, TEAL, 0.02), -0.5, -0.05).at(1.125, 1.56, 5.1).shine(0.5),
    ball(0.2, RUST, 1).size(0.12, 0.8, 1.3).at(-1.12, 1.4, 5.0), ball(0.13, 0x7c3d1e, 1).size(0.12, 1, 1).at(-1.13, 1.3, 5.24),
    ...letters('13', 0.42, 0.03, CREAM).map((s) => s.turn(0, PI / 2, 0).at(1.16, 1.58, 5.1)),
    // A grille like a grin, with one tooth missing.
    block(1.1, 0.46, 0.08, 0x1a1c22, 0.06).at(0, 1.38, 6.8),
    ...[-2, -1, 0, 2].map((i) => block(0.17, 0.34 - Math.abs(i) * 0.03, 0.06, CREAM, 0.03).at(i * 0.2, 1.39, 6.86).shine(0.2)),
    chrome(hoop(0.09, 0.03, CHROME, 12).turn(PI / 2)).at(0, 1.8, 6.82),
    // Bumper, tow hook, number plate.
    chrome(block(2.5, 0.3, 0.26, CHROME, 0.08)).at(0, 0.8, 6.86),
    block(0.72, 0.22, 0.03, CREAM, 0.02).at(0.55, 0.8, 7.01), ...letters('SND 1T', 0.12, 0.02, FRAME).map((s) => s.at(0.55, 0.8, 7.03)),
    tube([[-0.7, 0.72, 6.95], [-0.7, 0.62, 7.1], [-0.7, 0.5, 7.02], [-0.7, 0.54, 6.92]], 0.04, RUST, 6),
    // Exhaust stack with its rain flap up, and a patched elbow.
    chrome(tube([[0.9, 1.2, 4.42], [0.9, 2.4, 4.42], [0.9, 3.5, 4.42], [0.9, 3.76, 4.32]], 0.085, CHROME, 10)),
    rod(0.14, 0.14, 0.9, STEEL, 10).at(0.9, 2.2, 4.42).shine(0.4, 0.8),
    chrome(rod(0.1, 0.1, 0.02, CHROME, 10)).turn(-1).at(0.9, 3.86, 4.24),
    // Roof: beacon, and marker lights in a row.
    rod(0.17, 0.2, 0.07, FRAME, 12).at(0.45, 3.1, 5.2), turned([[0, 0], [0.14, 0], [0.14, 0.14], [0.08, 0.22], [0, 0.24]], 0xff9a1a, 12).at(0.45, 3.13, 5.2).glow(1.3).shine(0.2),
    ...[-2, -1, 0, 1, 2].map((i) => block(0.12, 0.07, 0.07, 0xffb347, 0.02).at(i * 0.36, 3.08, 5.8).glow(0.9)),
    // Through the glass: a dashboard flamingo nobody asked for.
    ball(0.09, 0xff6fa5, 1).at(-0.62, 2.28, 5.78),
  ];
  // The teddy on the bumper: arms out, tied on, having the time of its life.
  const fur = 0xb87a42;
  const teddy = [
    ball(0.2, fur, 1).size(1, 1.1, 0.8), ball(0.14, 0xe7c491, 1).size(1, 1.1, 0.5).at(0, 0, 0.12),
    ball(0.17, fur, 1).at(0, 0.32, 0.03), ball(0.08, 0xe7c491, 1).at(0, 0.28, 0.18), ball(0.03, RUBBER, 0).at(0, 0.31, 0.26),
    ...pair((side) => [
      ball(0.065, fur, 1).at(side * 0.13, 0.46, 0), ball(0.024, RUBBER, 0).at(side * 0.065, 0.37, 0.18),
      tube([[side * 0.14, 0.1, 0], [side * 0.34, 0.26, 0.02]], 0.065, fur, 6), tube([[side * 0.1, -0.14, 0], [side * 0.18, -0.34, 0.08]], 0.075, fur, 6),
    ]),
    block(0.46, 0.04, 0.36, 0xf4f1e4, 0).turn(0, 0, 0.5), block(0.46, 0.04, 0.36, 0xf4f1e4, 0).turn(0, 0, -0.5),
  ].map((s) => s.at(-0.45, 1.16, 7.08));
  return sculpt([...shapes, ...teddy], { shade: 0.12 });
}

function drawWheel(wide: number, side: number): THREE.Object3D {
  const outer = wide / 2;
  const across = (s: Shape): Shape => s.turn(0, 0, -PI / 2);
  return sculpt(
    [
      across(turned([[0.3, -outer], [R - 0.08, -outer], [R - 0.03, -outer * 0.7], [R - 0.03, outer * 0.7], [R - 0.08, outer], [0.3, outer], [0.3, -outer]], RUBBER, 20)).shine(0.85),
      // Chunky tread, staggered in two rows.
      ...pair((row) => Array.from({ length: 14 }, (_, i) => block(wide * 0.44, 0.07, 0.13, 0x33363f, 0).at(row * wide * 0.25, R - 0.03, 0).turn(((i + (row > 0 ? 0.5 : 0)) / 14) * PI * 2))),
      across(turned([[0, outer * 0.35], [0.12, outer * 0.35], [0.26, outer * 0.55], [0.31, outer + 0.015], [0.27, outer + 0.03], [0.22, outer * 0.6]].map(([r, y]) => [r!, y!] as const), PAINT, 16)).size(side, 1, 1).shine(0.35),
      across(rod(0.2, 0.29, wide * 0.5, PAINT, 16)).at(side * outer * 0.25, 0, 0).shine(0.35),
      across(rod(0.09, 0.11, 0.12, CHROME, 10)).at(side * outer * 0.85, 0, 0).shine(0.2, 0.9),
      ...Array.from({ length: 6 }, (_, i) => across(rod(0.028, 0.028, 0.05, CHROME, 6)).at(side * outer * 0.8, 0.16, 0).turn((i / 6) * PI * 2).shine(0.2, 0.9)),
    ],
    { shade: 0 },
  );
}

/** Length of the bed, and how far it hangs back past its hinge. */
const BED = { length: 4.3, back: 0.35 };

function drawBed(): THREE.Object3D {
  const { length, back } = BED;
  const mid = length / 2 - back;
  const paint = (s: Shape): Shape => s.shine(0.38);
  // The lettering reads the right way round on both sides.
  const name = (side: -1 | 1): Shape[] =>
    letters('JUNK', 0.62, 0.05, CREAM).map((s) => s.turn(0, (side * PI) / 2, 0).at(side * 1.4, 0.62, mid));
  return sculpt(
    [
      block(2.6, 0.14, length, 0x8b7f73, 0.03).at(0, 0, mid).pattern((x, _, z) => (Math.sin(x * 9 + z * 5) > 0.6 ? RUST : null)).shine(0.6, 0.3),
      ...[0.2, 1.3, 2.4, 3.5].map((z) => block(2.3, 0.14, 0.16, FRAME, 0.02).at(0, -0.12, z)),
      ...pair((side) => [
        paint(block(0.12, 1.1, length, PAINT, 0.03).at(side * 1.3, 0.6, mid)).fade(PAINT_DARK),
        block(0.03, 0.96, length - 0.2, 0x9c8a6a, 0).at(side * 1.225, 0.6, mid), // scraped bare inside
        paint(block(0.24, 0.16, length + 0.06, PAINT_DARK, 0.04).at(side * 1.32, 1.2, mid)),
        paint(block(0.2, 0.14, length, PAINT_DARK, 0.03).at(side * 1.33, 0.12, mid)),
        ...[-0.2, 0.62, 2.98, 3.78].map((z) => paint(block(0.12, 1.02, 0.16, PAINT_DARK, 0.03)).at(side * 1.39, 0.64, z)),
        ...name(side),
        // Dents, rust and a big plaster.
        ball(0.3, RUST, 1).size(0.1, 0.55, 1).at(side * 1.36, 0.28, side > 0 ? 0.2 : 3.4),
        ball(0.16, 0x7c3d1e, 1).size(0.12, 0.7, 1).at(side * 1.37, 0.24, side > 0 ? 0.42 : 3.16),
      ]),
      ...[0.7, -0.7].map((a) => block(0.03, 0.12, 0.5, 0xf3c9a5, 0).turn(a).at(1.375, 0.98, 3.38)),
      // Headboard, and a lip over the cab.
      paint(block(2.74, 1.5, 0.14, PAINT, 0.04).at(0, 0.78, length - back)).fade(PAINT_DARK),
      paint(block(2.74, 0.12, 1.15, PAINT, 0.04).turn(-0.1).at(0, 1.6, length - back + 0.5)),
      ...[-0.9, 0, 0.9].map((x) => paint(block(0.14, 0.18, 1.05, PAINT_DARK, 0.03)).turn(-0.1).at(x, 1.7, length - back + 0.48)),
      // A shovel and a boot, just riding along.
      tube([[-1.5, 1.32, 0.5], [-1.5, 1.32, 2.2]], 0.035, 0xc08a4c, 6), slab([[-0.14, 0], [0.14, 0], [0.16, 0.3], [0, 0.44], [-0.16, 0.3]], 0.03, STEEL).turn(PI / 2, 0, PI / 2).at(-1.5, 1.32, 2.15).shine(0.3, 0.7),
    ],
    { shade: 0.1 },
  );
}

function drawTailgate(): THREE.Object3D {
  return sculpt(
    [
      block(2.74, 1.12, 0.12, PAINT, 0.03).at(0, -0.575, 0).fade(PAINT_DARK).shine(0.38),
      ...[-1.2, 1.2].map((x) => block(0.16, 1.1, 0.12, PAINT_DARK, 0.03).at(x, -0.575, -0.05).shine(0.38)),
      ...[-0.14, -1.02].map((y) => block(2.6, 0.13, 0.12, PAINT_DARK, 0.03).at(0, y, -0.05).shine(0.38)),
      // The sign on the back.
      block(1.96, 0.62, 0.03, CREAM, 0.01).at(0, -0.58, -0.08),
      ...letters('OOPS!', 0.36, 0.03, CAB_DARK).map((s) => s.turn(0, PI, 0).at(0, -0.58, -0.105)),
      rod(0.06, 0.06, 2.9, STEEL, 8).turn(0, 0, PI / 2).shine(0.3, 0.8),
      ...pair((side) => [ball(0.1, STEEL, 1).at(side * 1.44, 0, 0).shine(0.3, 0.8), hoop(0.09, 0.025, STEEL, 10).turn(PI / 2).at(side * 1.2, -0.95, -0.14).shine(0.3, 0.8)]),
    ],
    { shade: 0 },
  );
}

/** What shows over the sides until the real junk pours out: a heap of things that look the part. */
function drawLoad(): THREE.Object3D {
  const tyre = (radius: number): Shape => new Shape(new THREE.TorusGeometry(radius, radius * 0.42, 8, 16), RUBBER);
  const crate = (size: number): Shape[] => [
    block(size, size, size, 0xc89353, 0.02),
    ...pair((side) => [block(size * 1.04, size * 0.14, size * 1.04, 0x8d5c30, 0).at(0, side * size * 0.43, 0), block(size * 0.14, size, size * 1.04, 0x8d5c30, 0).at(side * size * 0.43, 0, 0)]),
  ];
  const heap = new Shape(new THREE.SphereGeometry(1, 14, 8), 0x86684a).size(1.16, 0.95, 1.95).rough(0.07).facet().at(0, 0.12, 0);
  return sculpt(
    [
      heap,
      tyre(0.36).turn(1.1, 0.3, 0).at(-0.55, 0.98, -0.9), tyre(0.32).turn(1.9, 0, 0.5).at(0.66, 0.8, 0.95),
      ...crate(0.62).map((s) => s.turn(0.4, 0.7, 0.2).at(0.42, 1.02, -0.55)), ...crate(0.46).map((s) => s.turn(0.2, 0.2, 0.5).at(-0.62, 0.95, 0.6)),
      block(1.5, 0.14, 0.7, 0x5fb4d8, 0.05).turn(0.5, 0.4, 0.35).at(0.1, 0.98, 0.35), // mattress
      ball(0.36, 0x3b4250, 1).rough(0.05).facet().at(-0.1, 1.0, -1.3), ball(0.3, 0x4a7d45, 1).rough(0.05).facet().at(0.72, 0.78, -1.4), // bin bags
      tube([[-0.8, 0.9, -0.2], [-0.3, 1.5, 0], [0.1, 1.75, 0.1], [0.2, 1.5, 0.3]], 0.05, STEEL, 7).shine(0.25, 0.8),
      turned([[0.1, 0], [0.34, 0.5], [0.3, 0.5], [0.08, 0.04]], 0xf0d9a0, 12).turn(2.6, 0, 0.3).at(-0.3, 1.62, 0.9),
      rod(0.05, 0.05, 1.7, 0xc08a4c, 6).turn(0.7, 0.4, 0.9).at(0.4, 1.3, 1.1),
      ...around(5, (i) => ball(0.13 + (i % 3) * 0.05, [0xe5402f, 0x3fa7d6, 0xffc928, 0xff7fb0, 0x3fae5a][i]!, 1).at(0, 0.86, 0.62)),
    ],
    { shade: 0.35 },
  );
}

export function createDumpTruck(assets: Assets): DumpTruck {
  const object = new THREE.Group();
  object.name = 'dump-truck';
  const body = new THREE.Group(); // everything that dips when braking
  object.add(body);
  body.add(assets.visual(null, drawChassisAndCab));

  // Wheels: a tandem at the back, one steering axle at the front.
  const wheels: THREE.Object3D[] = [];
  for (const z of [1.05, 2.4, 5.7]) {
    for (const side of [-1, 1]) {
      const wide = z < 4 ? 0.62 : 0.42;
      const wheel = assets.visual(null, () => drawWheel(wide, side));
      wheel.position.set(side * (1.3 - wide / 2), R, z);
      object.add(wheel);
      wheels.push(wheel);
    }
  }

  // The bed, hinged just ahead of the tail.
  const bed = new THREE.Group();
  bed.position.set(0, TRUCK_BED_HEIGHT - 0.07, BED.back);
  body.add(bed);
  bed.add(assets.visual(null, drawBed));
  const load = new THREE.Group();
  load.position.set(0, 0.07, 1.8);
  load.add(assets.visual(null, drawLoad));
  bed.add(load);
  const gate = new THREE.Group(); // hinged along its top edge
  gate.position.set(0, 1.2, -BED.back);
  gate.add(assets.visual(null, drawTailgate));
  bed.add(gate);

  // The ram that lifts it: a sleeve on the chassis and a bright rod sliding out to the bed.
  const foot = new THREE.Vector3(0, 0.8, 2.5);
  const eye = new THREE.Vector3(0, -0.12, 3);
  const ram = new THREE.Group();
  ram.position.copy(foot);
  ram.add(assets.visual(null, () => sculpt([rod(0.13, 0.13, 0.5, FRAME, 12).at(0, 0.25, 0), hoop(0.13, 0.03, STEEL, 12).at(0, 0.5, 0)])));
  const piston = new THREE.Group();
  piston.add(assets.visual(null, () => sculpt([rod(0.08, 0.08, 1, CHROME, 12).at(0, 0.5, 0).shine(0.12, 0.95)])));
  ram.add(piston);
  body.add(ram);
  const reach = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  const setTip = (amount: number): void => {
    // The front of the bed rises; the gate hangs straight down, then flops outwards.
    bed.rotation.x = -amount * 0.92;
    gate.rotation.x = amount * (0.92 + 0.75);
    reach.copy(eye).applyAxisAngle(new THREE.Vector3(1, 0, 0), bed.rotation.x).add(bed.position).sub(foot);
    piston.scale.y = Math.max(0.01, reach.length());
    ram.quaternion.setFromUnitVectors(UP, reach.normalize());
    ram.visible = amount > 0.02;
  };
  setTip(0);

  return {
    object,
    setTip,
    setLoad(amount) {
      load.visible = amount > 0.02;
      load.scale.setScalar(Math.max(0.001, amount));
    },
    roll(metres) {
      for (const wheel of wheels) wheel.rotation.x += metres / R;
    },
    setBrake(amount) {
      body.rotation.x = amount * 0.035;
      body.position.y = -Math.abs(amount) * 0.03;
    },
  };
}
