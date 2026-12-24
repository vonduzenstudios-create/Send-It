/**
 * The list of everything that can stand beside the track, and the planter
 * that stamps it out.
 *
 * A prop is drawn in code (flora.ts, landmarks.ts) in a few variants, and
 * each variant is drawn once however many copies a stretch of track holds
 * (instancing), which is what lets a cornfield cost one draw call.
 *
 * To replace a prop with a model of your own, put the `.glb` in
 * `public/models` and name it in `PROP_ART_MODELS`, for example
 * `cow: 'scenery/cow'`. It is fitted to the size the drawn one had, standing
 * on the ground, front towards +x.
 */
import * as THREE from 'three';
import type { GameContext } from '../core/contracts';
import { FLORA } from './flora';
import { LANDMARKS } from './landmarks';

const DRAW = { ...FLORA, ...LANDMARKS };
export type PropId = keyof typeof DRAW;

/** Models that take the place of a drawn prop, by path in `public/models` without the extension. */
export const PROP_ART_MODELS: Partial<Record<PropId, string>> = {};

/** How many differently drawn versions there are (colour, shape, hats). One if not listed. */
const VARIANTS: Partial<Record<PropId, number>> = {
  oak: 3, birch: 2, autumn: 2, fir: 3, snowFir: 3, toyTree: 5, bush: 3, flowers: 5, mushrooms: 2, rock: 3, redRock: 3, snowRock: 3, snowMound: 2,
  cactus: 3, cactusDude: 2, tuft: 2, dryTuft: 2, iceCrystal: 3, sunflower: 3, pumpkin: 2, deadTree: 2,
  house: 5, mailbox: 3, parkedCar: 4, waterTower: 2, peg: 9, cow: 4, sheep: 5, chicken: 2, tractor: 2, barn: 2, saloon: 2, alien: 2, cabin: 2, penguin: 6, snowman: 4,
  skiGate: 2, blocks: 3, crayon: 6, rubberDuck: 2, dino: 3, castle: 2, jack: 4, marble: 3, hedge: 2,
};
export const variantsOf = (id: PropId): number => VARIANTS[id] ?? 1;

/** Low clutter: no shadow of its own, so it stays cheap by the hundred. */
const CLUTTER: ReadonlySet<PropId> = new Set<PropId>(['tuft', 'tallGrass', 'dryTuft', 'frostTuft', 'flowers', 'pebbles', 'mushrooms', 'crops']);

export interface Placing {
  x: number;
  y: number;
  z: number;
  yaw?: number;
  scale?: number;
  /** Lean, radians round x and z. */
  lean?: readonly [number, number];
  /** Which variant; taken modulo how many there are. */
  variant?: number;
  /** Brightness, 1 as drawn. */
  shade?: number;
}

export interface PropArt {
  geometry(id: PropId, variant: number): THREE.BufferGeometry;
  readonly material: THREE.MeshStandardMaterial;
  /** Collects placings, then builds them all at once. */
  planter(): { put(id: PropId, at: Placing): void; build(into: THREE.Group): void };
  dispose(): void;
}

export function createPropArt(ctx: GameContext): PropArt {
  const made = new Map<string, THREE.BufferGeometry>();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88 });
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const euler = new THREE.Euler();
  const turn = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();

  const geometry = (id: PropId, variant: number): THREE.BufferGeometry => {
    const key = `${id}/${variant}`;
    let shape = made.get(key);
    if (!shape) {
      shape = (DRAW[id] as (seed: number) => THREE.BufferGeometry)(variant);
      made.set(key, shape);
    }
    return shape;
  };

  return {
    geometry,
    material,
    planter() {
      const beds = new Map<string, { id: PropId; variant: number; placings: Placing[] }>();
      return {
        put(id, at) {
          const variant = Math.abs(at.variant ?? 0) % variantsOf(id);
          const key = `${id}/${variant}`;
          let bed = beds.get(key);
          if (!bed) beds.set(key, (bed = { id, variant, placings: [] }));
          bed.placings.push(at);
        },
        build(into) {
          for (const { id, variant, placings } of beds.values()) {
            const shape = geometry(id, variant);
            const model = PROP_ART_MODELS[id];
            if (model) {
              const size = shape.boundingBox!.getSize(new THREE.Vector3());
              for (const at of placings) {
                const visual = ctx.assets.visual(
                  model,
                  () => {
                    const drawn = new THREE.Mesh(shape, material);
                    drawn.userData.sharedAsset = true;
                    return drawn;
                  },
                  { size: [size.x, shape.boundingBox!.max.y, size.z], anchor: 'bottom' },
                );
                visual.position.set(at.x, at.y, at.z);
                visual.rotation.set(at.lean?.[0] ?? 0, at.yaw ?? 0, at.lean?.[1] ?? 0);
                visual.scale.setScalar(at.scale ?? 1);
                into.add(visual);
              }
              continue;
            }
            const mesh = new THREE.InstancedMesh(shape, material, placings.length);
            mesh.name = id;
            mesh.userData.sharedAsset = true;
            mesh.receiveShadow = true;
            if (CLUTTER.has(id)) mesh.userData.noShadow = true;
            placings.forEach((at, i) => {
              turn.setFromEuler(euler.set(at.lean?.[0] ?? 0, at.yaw ?? 0, at.lean?.[1] ?? 0));
              mesh.setMatrixAt(i, matrix.compose(position.set(at.x, at.y, at.z), turn, scale.setScalar(at.scale ?? 1)));
              mesh.setColorAt(i, tint.setScalar(at.shade ?? 1));
            });
            mesh.computeBoundingSphere();
            into.add(mesh);
          }
          beds.clear();
        },
      };
    },
    dispose() {
      for (const shape of made.values()) shape.dispose();
      made.clear();
      material.dispose();
    },
  };
}

export const PROP_IDS = Object.keys(DRAW) as PropId[];
