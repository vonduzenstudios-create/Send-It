/**
 * Code-drawn scenery for the build yard: the dump truck, the turntable the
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

export function createDumpTruck(assets: Assets): DumpTruck {
  const yellow = flat(0xffc62e);
  const orange = flat(0xf2622e);
  const dark = flat(0x2b2f38);
  const black = flat(0x1b1d22);
  const glass = flat(0x9fd8ee, { roughness: 0.4 });
  const steel = flat(0x8f97a3);
  const lamp = flat(0xfff2b0, { emissive: 0xffe9a0, emissiveIntensity: 0.6 });
  const red = flat(0xd83a3a, { emissive: 0xd83a3a, emissiveIntensity: 0.4 });

  const object = new THREE.Group();
  object.name = 'dump-truck';
  const body = new THREE.Group(); // everything that dips when braking
  object.add(body);
  const wheels: THREE.Object3D[] = [];
  const R = 0.56;

  body.add(
    assets.visual(null, () => {
      const g = new THREE.Group();
      box(g, dark, 1.5, 0.32, 6.6, 0, 0.86, 3.5); // chassis rails
      box(g, dark, 2.5, 0.22, 0.3, 0, 0.62, 0.25); // rear bumper bar
      for (const x of [-0.95, 0.95]) box(g, red, 0.3, 0.18, 0.06, x, 0.62, 0.08); // tail lights
      // Cab.
      box(g, orange, 2.5, 1.5, 1.75, 0, 1.75, 5.85);
      box(g, orange, 2.5, 0.55, 1.2, 0, 2.75, 5.6); // roof
      box(g, glass, 2.3, 0.62, 0.08, 0, 2.3, 6.74); // windscreen
      for (const side of [-1, 1]) {
        box(g, glass, 0.08, 0.6, 0.9, side * 1.26, 2.3, 5.85); // side windows
        box(g, lamp, 0.42, 0.24, 0.08, side * 0.85, 1.25, 6.75); // headlights
        box(g, dark, 0.1, 0.5, 0.14, side * 1.42, 2.35, 6.5); // mirrors
      }
      box(g, dark, 2.6, 0.34, 0.3, 0, 0.72, 6.8); // front bumper
      box(g, black, 1.3, 0.5, 0.06, 0, 1.55, 6.75); // grille
      box(g, steel, 0.16, 1.5, 0.16, 0.95, 3.2, 4.85); // exhaust stack
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.2, 8), flat(0xff9a1a, { emissive: 0xff8a00, emissiveIntensity: 0.9 }));
      beacon.position.set(0, 3.12, 5.6);
      g.add(beacon);
      // Mudguards over the rear tandem.
      for (const side of [-1, 1]) box(g, dark, 0.7, 0.08, 2.9, side * 1.02, 1.08, 1.75);
      return g;
    }),
  );

  // Wheels: a tandem at the back, one steering axle under the cab.
  for (const z of [1.05, 2.4, 5.7]) {
    for (const side of [-1, 1]) {
      const wide = z < 4 ? 0.62 : 0.42;
      const wheel = assets.visual(null, () => {
        const g = new THREE.Group();
        const tyre = new THREE.Mesh(new THREE.CylinderGeometry(R, R, wide, 10), black);
        tyre.rotation.z = Math.PI / 2;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.5, R * 0.5, wide + 0.04, 6), yellow);
        hub.rotation.z = Math.PI / 2;
        g.add(tyre, hub);
        return g;
      });
      wheel.position.set(side * (1.3 - wide / 2), R, z);
      object.add(wheel);
      wheels.push(wheel);
    }
  }

  // The bed, hinged just ahead of the tail.
  const bed = new THREE.Group();
  bed.position.set(0, TRUCK_BED_HEIGHT - 0.07, 0.35);
  body.add(bed);
  const load = new THREE.Group();
  const gate = new THREE.Group(); // hinged along its top edge
  bed.add(
    assets.visual(null, () => {
      const g = new THREE.Group();
      const len = 4.3;
      box(g, steel, 2.6, 0.14, len, 0, 0, len / 2 - 0.35); // floor
      for (const side of [-1, 1]) {
        box(g, yellow, 0.14, 1.15, len, side * 1.3, 0.6, len / 2 - 0.35);
        box(g, dark, 0.18, 0.12, len + 0.04, side * 1.3, 1.2, len / 2 - 0.35); // top rail
        for (const z of [0.4, 1.7, 3.0]) box(g, orange, 0.06, 1.0, 0.16, side * 1.39, 0.6, z); // ribs
      }
      box(g, yellow, 2.74, 1.35, 0.14, 0, 0.7, len - 0.35); // headboard
      box(g, yellow, 2.74, 0.12, 0.9, 0, 1.4, len + 0.05); // cab guard
      return g;
    }),
  );
  load.position.set(0, 0.07, 1.8);
  load.add(
    assets.visual(null, () => {
      const g = new THREE.Group();
      const colours = [0x8a623c, 0x6f7783, 0xb98a5a, 0x4f6f8f, 0x9a4b3c, 0x5c8a4f, 0xc7ad7c];
      // A heap of anonymous boxes; the real junk appears as it pours out.
      let seed = 7;
      const next = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 16; i++) {
        const s = 0.45 + next() * 0.55;
        const m = box(g, flat(colours[i % colours.length] as number), s, s * 0.8, s * 1.1, (next() - 0.5) * 1.7, 0.3 + next() * 0.9, (next() - 0.5) * 3.1);
        m.rotation.set(next() * 3, next() * 3, next() * 3);
      }
      return g;
    }),
  );
  bed.add(load);
  gate.position.set(0, 1.2, -0.35);
  gate.add(
    assets.visual(null, () => {
      const g = new THREE.Group();
      box(g, yellow, 2.74, 1.15, 0.12, 0, -0.575, 0);
      box(g, dark, 2.5, 0.14, 0.14, 0, -0.3, -0.02);
      box(g, dark, 2.5, 0.14, 0.14, 0, -0.85, -0.02);
      return g;
    }),
  );
  bed.add(gate);

  return {
    object,
    setTip(amount) {
      // The front of the bed rises; the gate hangs straight down, then flops outwards.
      bed.rotation.x = -amount * 0.92;
      gate.rotation.x = amount * (0.92 + 0.75);
    },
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
export function createGround(assets: Assets, bay: { halfWidth: number; back: number; front: number }): THREE.Group {
  const group = new THREE.Group();
  const dirt = new THREE.Mesh(new THREE.CircleGeometry(120, 24), flat(0xc7ad7c));
  dirt.rotation.x = -Math.PI / 2;
  dirt.position.y = -0.02;
  group.add(dirt);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(11, 0.1, 40), flat(0x8f97a3));
  pad.position.set(0, -0.045, 7);
  group.add(pad);
  // The pile bay: low concrete kerbs on three sides, hazard paint where the truck backs in.
  const kerb = flat(0xb9bfc8);
  const paint = flat(0xffd23f);
  const depth = bay.front - bay.back;
  const mid = (bay.front + bay.back) / 2;
  for (const side of [-1, 1]) box(group, kerb, 0.3, 0.32, depth + 0.6, side * (bay.halfWidth + 0.15), 0.16, mid);
  box(group, kerb, bay.halfWidth * 2 + 0.6, 0.32, 0.3, 0, 0.16, bay.back - 0.15);
  for (let i = -4; i <= 4; i++) box(group, i % 2 ? flat(0x23262e) : paint, (bay.halfWidth * 2) / 9, 0.02, 0.3, (i * bay.halfWidth * 2) / 9, 0.012, bay.front + 0.15);
  const stain = new THREE.Mesh(new THREE.CircleGeometry(Math.min(bay.halfWidth, depth / 2) - 0.3, 14), flat(0x7d8591));
  stain.rotation.x = -Math.PI / 2;
  stain.scale.set(1.15, 1, 1);
  stain.position.set(0, 0.008, mid);
  group.add(stain);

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
