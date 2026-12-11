/**
 * Code-drawn scenery for the build yard: the dumpster, the turntable the
 * vehicle is built on, and the ground. Chunky boxes and flat colours, to sit
 * next to the Kenney and Quaternius models. Each is created through
 * `assets.visual`, so naming a model there later swaps the looks without
 * touching anything else.
 */
import * as THREE from 'three';
import type { Assets } from '../../core/assets';

const flat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...extra });

function box(parent: THREE.Object3D, material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export const DUMPSTER_SIZE = { width: 3.6, height: 1.9, depth: 2.2 };

export interface Dumpster {
  /** Place this. Its origin is on the ground under the front edge, where it tips. */
  readonly object: THREE.Group;
  /** 0 = upright, 1 = fully tipped towards +Z with the lid flung open. */
  setTip(amount: number): void;
  /** Squash on landing: 1 = normal height. */
  setSquash(scale: number): void;
}

export function createDumpster(assets: Assets): Dumpster {
  const { width: w, height: h, depth: d } = DUMPSTER_SIZE;
  const green = flat(0x2f8f5b);
  const dark = flat(0x1f6a43);
  const stripe = flat(0xffd23f);
  const black = flat(0x23262e);
  const inside = flat(0x184a31);

  const object = new THREE.Group();
  object.name = 'dumpster';
  const tip = new THREE.Group(); // hinge along the front bottom edge
  object.add(tip);
  const lid = new THREE.Group(); // hinge along the back top edge

  const body = assets.visual(null, () => {
    const g = new THREE.Group();
    const t = 0.12;
    box(g, inside, w - t, t, d - t, 0, 0.3, -d / 2); // floor
    box(g, green, w, h - 0.3, t, 0, 0.3 + (h - 0.3) / 2, -t / 2).rotation.x = -0.12; // front, leaning out
    box(g, green, w, h - 0.3, t, 0, 0.3 + (h - 0.3) / 2, -d + t / 2); // back
    for (const side of [-1, 1]) {
      box(g, dark, t, h - 0.3, d, (side * (w - t)) / 2, 0.3 + (h - 0.3) / 2, -d / 2);
      box(g, black, 0.5, 0.22, 0.6, side * (w / 2 + 0.2), h * 0.62, -d / 2); // lifting sleeves
      for (const z of [-0.35, -d + 0.35]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 8), black);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * (w / 2 - 0.35), 0.17, z);
        g.add(wheel);
      }
    }
    box(g, stripe, w + 0.04, 0.22, 0.05, 0, h * 0.55, 0.06); // hazard band on the front
    box(g, green, w + 0.1, 0.12, 0.14, 0, h, -0.02); // rim
    box(g, green, w + 0.1, 0.12, 0.14, 0, h, -d + 0.02);
    return g;
  });
  tip.add(body);

  lid.position.set(0, h + 0.07, -d);
  lid.add(
    assets.visual(null, () => {
      const g = new THREE.Group();
      for (const side of [-1, 1]) box(g, black, w / 2 - 0.06, 0.1, d + 0.1, (side * w) / 4, 0, d / 2);
      return g;
    }),
  );
  tip.add(lid);

  return {
    object,
    setTip(amount) {
      tip.rotation.x = amount * 1.85;
      // The lid lags, then flops right open.
      lid.rotation.x = -Math.min(1, amount * 1.6) * 2.4;
    },
    setSquash(scale) {
      object.scale.set(1 + (1 - scale) * 0.5, scale, 1 + (1 - scale) * 0.5);
    },
  };
}

export const TURNTABLE_RADIUS = 2.5;
export const TURNTABLE_HEIGHT = 0.3;

/** The round platform the vehicle is built on. `spin` rotates with the vehicle. */
export function createTurntable(assets: Assets): { object: THREE.Group; spin: THREE.Group } {
  const object = new THREE.Group();
  const spin = new THREE.Group();
  object.add(
    assets.visual(null, () => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(TURNTABLE_RADIUS + 0.25, TURNTABLE_RADIUS + 0.45, TURNTABLE_HEIGHT * 0.6, 20), flat(0x3a3f4b));
      base.position.y = TURNTABLE_HEIGHT * 0.3;
      return base;
    }),
  );
  spin.add(
    assets.visual(null, () => {
      const g = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CylinderGeometry(TURNTABLE_RADIUS, TURNTABLE_RADIUS, TURNTABLE_HEIGHT * 0.5, 20), flat(0xffd23f));
      top.position.y = TURNTABLE_HEIGHT * 0.75;
      g.add(top);
      // Dark chevrons round the rim, so you can see it turn.
      const mark = flat(0x23262e);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const m = box(g, mark, 0.5, 0.04, 0.26, Math.sin(a) * (TURNTABLE_RADIUS - 0.28), TURNTABLE_HEIGHT + 0.01, Math.cos(a) * (TURNTABLE_RADIUS - 0.28));
        m.rotation.y = a;
      }
      return g;
    }),
  );
  object.add(spin);
  return { object, spin };
}

/** Ground, a concrete pad for the pile, and a little set dressing. */
export function createGround(assets: Assets): THREE.Group {
  const group = new THREE.Group();
  const dirt = new THREE.Mesh(new THREE.CircleGeometry(120, 24), flat(0xc7ad7c));
  dirt.rotation.x = -Math.PI / 2;
  dirt.position.y = -0.02;
  group.add(dirt);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(11, 0.1, 24), flat(0x8f97a3));
  pad.position.set(0, -0.045, -1);
  group.add(pad);
  // Painted pile bay.
  const paint = flat(0xf4f1e6);
  for (const x of [-4.05, 4.05]) box(group, paint, 0.12, 0.02, 9.6, x, 0.012, 4);
  box(group, paint, 8.2, 0.02, 0.12, 0, 0.012, -0.8);

  const tree = (name: string, x: number, z: number, height: number): void => {
    const visual = assets.visual(
      `kenney-toy-car-kit/${name}`,
      () => {
        const g = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, height * 0.35, 6), flat(0x8a5a3c));
        trunk.position.y = height * 0.175;
        const crown = new THREE.Mesh(new THREE.ConeGeometry(height * 0.3, height * 0.7, 7), flat(0x4fae5a));
        crown.position.y = height * 0.65;
        g.add(trunk, crown);
        return g;
      },
      { size: [height * 0.6, height, height * 0.6], fit: 'contain', anchor: 'bottom' },
    );
    visual.position.set(x, 0, z);
    group.add(visual);
  };
  tree('tree', -7.5, -8.5, 5);
  tree('tree-pine', 7.2, -10, 6.5);
  tree('tree-pine', -9, -2, 5.5);
  tree('tree', 8.6, -3.5, 4.5);
  tree('tree', -6.2, -13, 6);
  tree('tree-pine', 3.5, -14, 7);

  // A fence along the back.
  const plank = flat(0xb98a5a);
  const rail = flat(0x8a623c);
  for (let i = -9; i <= 9; i++) {
    const h = 1.9 + ((i * 7) % 3) * 0.12;
    box(group, plank, 0.72, h, 0.1, i * 0.8, h / 2, -11.6);
  }
  box(group, rail, 15.4, 0.16, 0.14, 0, 1.3, -11.5);
  box(group, rail, 15.4, 0.16, 0.14, 0, 0.5, -11.5);
  return group;
}
