/**
 * A little modelling kit for the things on the track: chamfered blocks,
 * lofted bodies, tubes and lathes, each painted with a soft dark-to-light
 * gradient, then welded into ONE geometry, so a gnome with a fishing rod is
 * still a single draw.
 *
 * Everything welded here shares two materials (`finish`), matte and glossy.
 * Both carry one texture sheet: printed labels ("FRAGILE-ISH", "ROAD WORK
 * AHEAD") are cells of it, and every unprinted surface points at a white
 * patch, so its painted colour shows as it is. A label is black ink on white
 * multiplied by the colour it is painted in, so it looks printed on.
 * Where there is no canvas (tests) the sheet is left out.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GadgetEnv } from './gadgets';

export type Geometry = THREE.BufferGeometry;
export type Triple = readonly [number, number, number];

// ---------------------------------------------------------------- shapes

/** Move (and first scale, then turn) a shape. */
export function put(geometry: Geometry, position: Triple, turn: Triple = [0, 0, 0], scale: Triple = [1, 1, 1]): Geometry {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn));
  return geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position), q, new THREE.Vector3(...scale)));
}

/** Triangles round a convex solid that contains the origin, from its flat faces, whichever way round they are given. */
function convex(faces: THREE.Vector3[][]): Geometry {
  const out: number[] = [];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  for (const face of faces) {
    const [a, b, c] = face as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const outward = ab.subVectors(b, a).cross(ac.subVectors(c, a)).dot(a) > 0;
    for (let i = 1; i + 1 < face.length; i++) {
      const tri = outward ? [face[0]!, face[i]!, face[i + 1]!] : [face[0]!, face[i + 1]!, face[i]!];
      for (const v of tri) out.push(v.x, v.y, v.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return geometry;
}

/** A box with its edges cut off, centred on the origin. `taper` scales the top in x and z. */
export function block(w: number, h: number, d: number, chamfer = Math.min(w, h, d) * 0.18, taper: readonly [number, number] = [1, 1]): Geometry {
  const half = [w / 2, h / 2, d / 2] as const;
  const c = Math.min(chamfer, Math.min(...half) * 0.95);
  /** The corner of face `axis` nearest octant `s`. */
  const corner = (s: Triple, axis: number): THREE.Vector3 => new THREE.Vector3(...([0, 1, 2].map((i) => s[i]! * (half[i]! - (i === axis ? 0 : c))) as [number, number, number]));
  const signs = [-1, 1];
  const faces: THREE.Vector3[][] = [];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const at = (a: number, b: number, e: number): Triple => {
      const s: [number, number, number] = [0, 0, 0];
      s[axis] = a;
      s[u] = b;
      s[v] = e;
      return s;
    };
    for (const a of signs) faces.push([corner(at(a, -1, -1), axis), corner(at(a, 1, -1), axis), corner(at(a, 1, 1), axis), corner(at(a, -1, 1), axis)]);
    // The four edges running along this axis.
    for (const b of signs) for (const e of signs) faces.push([corner(at(-1, b, e), u), corner(at(1, b, e), u), corner(at(1, b, e), v), corner(at(-1, b, e), v)]);
  }
  for (const x of signs) for (const y of signs) for (const z of signs) faces.push([corner([x, y, z], 0), corner([x, y, z], 1), corner([x, y, z], 2)]);
  const geometry = convex(faces);
  if (taper[0] !== 1 || taper[1] !== 1) {
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / h + 0.5;
      p.setX(i, p.getX(i) * (1 + (taper[0] - 1) * t));
      p.setZ(i, p.getZ(i) * (1 + (taper[1] - 1) * t));
    }
  }
  return geometry;
}

/** One ring of a loft: its centre, and its radii (across, and up or along). */
export type Ring = readonly [x: number, y: number, z: number, across: number, up?: number];

/** A skin over rings strung along a path: bodies, limbs, tails, handles. Both ends are closed. */
export function loft(rings: readonly Ring[], sides = 8): Geometry {
  const centre = (i: number): THREE.Vector3 => new THREE.Vector3(rings[i]![0], rings[i]![1], rings[i]![2]);
  const positions: number[] = [];
  const index: number[] = [];
  const along = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = rings.length;
  rings.forEach((ring, i) => {
    along.subVectors(centre(Math.min(n - 1, i + 1)), centre(Math.max(0, i - 1))).normalize();
    a.set(1, 0, 0);
    if (Math.abs(along.x) > 0.9) a.set(0, 0, 1);
    a.addScaledVector(along, -a.dot(along)).normalize();
    b.crossVectors(along, a);
    for (let k = 0; k < sides; k++) {
      const t = ((k + 0.5) / sides) * Math.PI * 2;
      v.copy(centre(i)).addScaledVector(a, Math.cos(t) * ring[3]).addScaledVector(b, Math.sin(t) * (ring[4] ?? ring[3]));
      positions.push(v.x, v.y, v.z);
    }
  });
  for (let i = 0; i + 1 < n; i++) {
    for (let k = 0; k < sides; k++) {
      const p = i * sides + k;
      const q = i * sides + ((k + 1) % sides);
      index.push(p, q, p + sides, q, q + sides, p + sides);
    }
  }
  const start = positions.length / 3;
  for (const i of [0, n - 1]) positions.push(rings[i]![0], rings[i]![1], rings[i]![2]);
  for (let k = 0; k < sides; k++) {
    const q = (k + 1) % sides;
    index.push(start, q, k, start + 1, (n - 1) * sides + k, (n - 1) * sides + q);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A pipe of one thickness through some points. */
export const pipe = (points: readonly Triple[], radius: number, sides = 6): Geometry => loft(points.map(([x, y, z]): Ring => [x, y, z, radius]), sides);

/** An egg: a faceted ball with its own radius each way. `detail` 1 is 80 triangles, 0 is 20. */
export const egg = (rx: number, ry = rx, rz = rx, detail = 1): Geometry => new THREE.IcosahedronGeometry(1, detail).scale(rx, ry, rz);

/** A profile of [radius, height] points spun about the upright. */
export const spun = (points: ReadonlyArray<readonly [number, number]>, segments = 12): Geometry => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);

/** A flat outline ([x, y] points) given a thickness, centred on z = 0. */
export const slab = (outline: ReadonlyArray<readonly [number, number]>, depth: number): Geometry =>
  new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);

export const drum = (r: number, h: number, sides = 10, top = r): Geometry => new THREE.CylinderGeometry(top, r, h, sides);
export const spike = (r: number, h: number, sides = 6): Geometry => new THREE.ConeGeometry(r, h, sides);

/** Do something for the left and the right. */
export const both = <T>(make: (side: -1 | 1) => T | T[]): T[] => ([-1, 1] as const).flatMap(make);

// ---------------------------------------------------------------- the printed sheet

const SHEET = 1024;
type Cell = readonly [x: number, y: number, w: number, h: number];

const CELLS = {
  blank: [0, 0, 128, 128],
  seven: [128, 0, 128, 128],
  goAway: [0, 128, 128, 128],
  occupied: [128, 128, 128, 128],
  fragile: [256, 0, 256, 256],
  wayUp: [512, 0, 256, 256],
  bees: [768, 0, 256, 256],
  notBricks: [0, 256, 256, 256],
  china: [256, 256, 256, 256],
  moreBoxes: [512, 256, 256, 256],
  roadWork: [768, 256, 256, 256],
  delays: [0, 512, 256, 256],
  oops: [256, 512, 256, 256],
  loo: [512, 512, 256, 256],
  roadClosed: [768, 512, 256, 128],
  veryFragile: [768, 640, 256, 128],
  trash: [0, 768, 128, 128],
  stop: [128, 768, 128, 128],
  slow: [256, 768, 128, 128],
} as const satisfies Record<string, Cell>;

export type Label = Exclude<keyof typeof CELLS, 'blank'>;

const INK = '#1b1a20';

/** Lines of text filling a cell, each squeezed to the width it is given. */
function write(pen: CanvasRenderingContext2D, [x, y, w]: Cell, lines: ReadonlyArray<readonly [text: string, size: number, middle: number, share?: number]>, share = 0.86, color = INK): void {
  pen.fillStyle = color;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  for (const [text, size, middle, own] of lines) {
    pen.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
    pen.fillText(text, x + w / 2, y + middle, w * (own ?? share));
  }
}

const PRINT: Record<Label, (pen: CanvasRenderingContext2D, cell: Cell) => void> = {
  seven: (pen, cell) => write(pen, cell, [['7', 112, 70]]),
  goAway: (pen, cell) => write(pen, cell, [['GO', 52, 40], ['AWAY', 44, 88]]),
  occupied(pen, [x, y, w, h]) {
    pen.fillStyle = '#d62828';
    pen.fillRect(x, y, w, h);
    write(pen, [x, y, w, h], [['OCCUPIED', 40, 66]], 0.92, '#ffffff');
  },
  fragile(pen, cell) {
    const [x, y] = cell;
    // A wine glass with a crack in it.
    pen.fillStyle = INK;
    pen.beginPath();
    pen.moveTo(x + 88, y + 28);
    pen.lineTo(x + 168, y + 28);
    pen.quadraticCurveTo(x + 172, y + 96, x + 134, y + 102);
    pen.lineTo(x + 134, y + 134);
    pen.lineTo(x + 162, y + 146);
    pen.lineTo(x + 94, y + 146);
    pen.lineTo(x + 122, y + 134);
    pen.lineTo(x + 122, y + 102);
    pen.quadraticCurveTo(x + 84, y + 96, x + 88, y + 28);
    pen.fill();
    pen.strokeStyle = '#ffffff';
    pen.lineWidth = 6;
    pen.beginPath();
    pen.moveTo(x + 134, y + 26);
    pen.lineTo(x + 122, y + 50);
    pen.lineTo(x + 138, y + 62);
    pen.lineTo(x + 126, y + 88);
    pen.stroke();
    write(pen, cell, [['FRAGILE-ISH', 48, 196]], 0.84);
  },
  wayUp(pen, cell) {
    const [x, y] = cell;
    pen.fillStyle = INK;
    for (const dx of [84, 172]) {
      pen.beginPath();
      pen.moveTo(x + dx, y + 30);
      pen.lineTo(x + dx + 34, y + 78);
      pen.lineTo(x + dx + 13, y + 78);
      pen.lineTo(x + dx + 13, y + 136);
      pen.lineTo(x + dx - 13, y + 136);
      pen.lineTo(x + dx - 13, y + 78);
      pen.lineTo(x + dx - 34, y + 78);
      pen.fill();
    }
    pen.fillRect(x + 36, y + 146, 184, 9);
    write(pen, cell, [['THIS WAY UP', 42, 180], ['(PROBABLY)', 30, 218]], 0.8);
  },
  bees(pen, cell) {
    const [x, y] = cell;
    write(pen, cell, [['1000', 74, 58], ['LIVE BEES', 48, 118]], 0.84);
    for (const [bx, by] of [[70, 184], [130, 206], [190, 178]] as const) {
      pen.fillStyle = INK;
      pen.beginPath();
      pen.ellipse(x + bx, y + by, 21, 14, 0, 0, 7);
      pen.fill();
      pen.fillStyle = '#ffffff';
      pen.fillRect(x + bx - 9, y + by - 14, 6, 28);
      pen.fillRect(x + bx + 4, y + by - 14, 6, 28);
      pen.strokeStyle = INK;
      pen.lineWidth = 4;
      for (const wing of [-6, 8]) {
        pen.beginPath();
        pen.ellipse(x + bx + wing, y + by - 20, 6, 10, wing * 0.05, 0, 7);
        pen.stroke();
      }
    }
  },
  notBricks: (pen, cell) => write(pen, cell, [['DEFINITELY', 44, 62], ['NOT', 78, 122], ['BRICKS', 58, 190]], 0.84),
  china: (pen, cell) => write(pen, cell, [["GRANDMA'S", 44, 66], ['BEST', 64, 122], ['CHINA', 64, 188]], 0.84),
  moreBoxes: (pen, cell) => write(pen, cell, [['CONTENTS:', 34, 62], ['MORE', 66, 116], ['BOXES', 60, 182]], 0.84),
  roadWork: (pen, cell) => (rim(pen, cell), write(pen, cell, [['ROAD', 36, 84, 0.38], ['WORK', 52, 128], ['AHEAD', 34, 171, 0.4]], 0.62)),
  delays: (pen, cell) => (rim(pen, cell), write(pen, cell, [['EXPECT', 32, 84, 0.4], ['DELAYS', 48, 128], ['& PAIN', 32, 171, 0.4]], 0.62)),
  oops: (pen, cell) => (rim(pen, cell), write(pen, cell, [['SLOW', 36, 84, 0.38], ['DOWN?', 52, 128], ['NAH.', 36, 171, 0.36]], 0.62)),
  loo(pen, cell) {
    const [x, y] = cell;
    // The two little people from every toilet door, one of them in a hurry.
    pen.fillStyle = INK;
    for (const [px, lean] of [[88, 0], [168, 0.25]] as const) {
      pen.save();
      pen.translate(x + px, y + 128);
      pen.rotate(lean);
      pen.beginPath();
      pen.arc(0, -92, 17, 0, 7);
      pen.fill();
      pen.fillRect(-20, -70, 40, 46);
      pen.fillRect(-17, -26, 14, 40);
      pen.fillRect(lean ? 5 : 3, -26, 14, 40);
      pen.restore();
    }
    write(pen, cell, [['LOO-TENANT', 46, 178], ['REPORTING FOR DOODY', 22, 218]], 0.9);
  },
  roadClosed: (pen, cell) => write(pen, cell, [['ROAD CLOSED', 46, 48], ['(GO ON THEN)', 28, 92]], 0.88),
  veryFragile: (pen, cell) => write(pen, cell, [['MIND THE', 34, 40], ['GLASS', 56, 86]], 0.8),
  trash: (pen, cell) => write(pen, cell, [['NO', 48, 40], ['PEEKING', 40, 86]], 0.9),
  stop(pen, [x, y, w, h]) {
    pen.fillStyle = '#d8232a';
    pen.fillRect(x, y, w, h);
    write(pen, [x, y, w, h], [['STOP', 54, 66]], 0.84, '#ffffff');
  },
  slow: (pen, cell) => write(pen, cell, [['FASTER', 48, 66]], 0.8),
};

/** The black line round a diamond road sign. */
function rim(pen: CanvasRenderingContext2D, [x, y, w]: Cell): void {
  pen.strokeStyle = INK;
  pen.lineWidth = 8;
  const inset = 20;
  pen.beginPath();
  pen.moveTo(x + w / 2, y + inset);
  pen.lineTo(x + w - inset, y + w / 2);
  pen.lineTo(x + w / 2, y + w - inset);
  pen.lineTo(x + inset, y + w / 2);
  pen.closePath();
  pen.stroke();
}

let printed: THREE.CanvasTexture | null | undefined;
/** The sheet, drawn once and shared by every track. */
function sheet(): THREE.CanvasTexture | null {
  if (printed !== undefined) return printed;
  printed = null;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHEET;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = '#ffffff';
  pen.fillRect(0, 0, SHEET, SHEET);
  for (const [name, draw] of Object.entries(PRINT)) {
    const cell: Cell = CELLS[name as Label];
    pen.save();
    pen.beginPath();
    pen.rect(...cell);
    pen.clip();
    draw(pen, cell);
    pen.restore();
  }
  printed = new THREE.CanvasTexture(canvas);
  printed.colorSpace = THREE.SRGBColorSpace;
  printed.anisotropy = 8;
  return printed;
}

/** Point a flat shape's 0..1 texture coordinates at a cell of the sheet. */
function aim(geometry: Geometry, name: Label): Geometry {
  const [x, y, w, h] = CELLS[name];
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / SHEET, 1 - (y + (1 - uv.getY(i)) * h) / SHEET);
  geometry.userData.printed = true;
  return geometry;
}

/** A printed label, facing +z. Paint it the colour of what it is stuck to and only the ink shows. */
export const label = (name: Label, w: number, h: number): Geometry => aim(new THREE.PlaneGeometry(w, h), name);
/** The same, as a diamond (corner to corner `size`) for road signs. */
export const diamondLabel = (name: Label, size: number): Geometry => aim(new THREE.CircleGeometry(size / 2, 4), name);
/** The same, as an eight-sided plate. */
export const octagonLabel = (name: Label, size: number): Geometry => aim(new THREE.CircleGeometry(size / 2, 8, Math.PI / 8), name);

// ---------------------------------------------------------------- paint

export interface Coat {
  /** Round it off (keep the shape's own normals) instead of showing its facets. */
  smooth?: boolean;
  /** How much darker the bottom is than the top, 0..1. */
  shade?: number;
  /** Shade it as part of something reaching from here to here, so a label matches the box it is on. */
  span?: readonly [bottom: number, top: number];
  /** Blend to this colour towards the top. */
  top?: number;
}

/** Paint a shape, once it is where it belongs: the gradient runs up it as it stands. Uses the shape up. */
export function coat(color: number, geometry: Geometry, options: Coat = {}): Geometry {
  const print = geometry.userData.printed === true;
  const shade = options.shade ?? (print ? 0 : 0.2);
  const piece = geometry.index ? geometry.toNonIndexed() : geometry;
  if (piece !== geometry) geometry.dispose();
  if (!options.smooth || !piece.getAttribute('normal')) piece.computeVertexNormals();
  const p = piece.getAttribute('position');
  if (!print) {
    const [x, y, w, h] = CELLS.blank;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) uv.set([(x + w / 2) / SHEET, 1 - (y + h / 2) / SHEET], i * 2);
    piece.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  for (const name of Object.keys(piece.attributes)) if (!['position', 'normal', 'uv'].includes(name)) piece.deleteAttribute(name);
  piece.computeBoundingBox();
  const [low, high] = options.span ?? [piece.boundingBox!.min.y, piece.boundingBox!.max.y];
  const base = new THREE.Color(color);
  const top = new THREE.Color(options.top ?? color);
  const mix = new THREE.Color();
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = high - low < 1e-4 ? 1 : (p.getY(i) - low) / (high - low);
    mix.lerpColors(base, top, t).multiplyScalar(1 - shade * (1 - t));
    colors.set([mix.r, mix.g, mix.b], i * 3);
  }
  piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  piece.userData = {};
  piece.boundingBox = null;
  return piece;
}

/** Join painted shapes into one. Uses them up. */
export function weld(parts: Geometry[]): Geometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('craft: shapes that were not painted cannot be welded');
  for (const part of parts) part.dispose();
  return merged;
}

/** A cartoon eye looking along z (`dir` +1 or -1), `r` across. `gaze` shifts the pupil. */
export function eye(x: number, y: number, z: number, r: number, dir: 1 | -1 = 1, gaze: readonly [number, number] = [0, 0], white = 0xffffff): Geometry[] {
  return [
    coat(white, put(egg(r, r, r * 0.6), [x, y, z]), { smooth: true, shade: 0.08 }),
    coat(0x17151c, put(egg(r * 0.55, r * 0.6, r * 0.3, 0), [x + gaze[0] * r, y + gaze[1] * r, z + dir * r * 0.5]), { smooth: true, shade: 0 }),
    coat(0xffffff, put(egg(r * 0.17, r * 0.17, r * 0.1, 0), [x + (gaze[0] - 0.18) * r, y + (gaze[1] + 0.26) * r, z + dir * r * 0.78]), { shade: 0 }),
  ];
}

const store = new Map<string, Geometry>();
/**
 * A finished shape, modelled once and kept for as long as the page is open:
 * modelling takes a few milliseconds, which is a dropped frame in the middle
 * of a run. A track that disposes it only frees the graphics card's copy.
 */
export function kept(key: string, make: () => Geometry): Geometry {
  let shape = store.get(key);
  if (!shape) store.set(key, (shape = make()));
  return shape;
}

/** Model these ahead of time, one at a time, whenever the page has nothing better to do. */
export function warm(shapes: Array<[key: string, make: () => Geometry]>): void {
  if (typeof window === 'undefined') return;
  const idle = window.requestIdleCallback ? (run: () => void) => window.requestIdleCallback(run) : (run: () => void) => window.setTimeout(run, 60);
  const next = (): void => {
    const shape = shapes.shift();
    if (!shape) return;
    kept(...shape);
    idle(next);
  };
  idle(next);
}

/** The shared materials for welded shapes; freed with the track. */
export function finish(env: GadgetEnv, kind: 'matte' | 'gloss' = 'matte'): THREE.Material {
  return env.props.material(`craft-${kind}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, map: sheet(), roughness: kind === 'gloss' ? 0.28 : 0.78 }));
}
