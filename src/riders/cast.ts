/**
 * Fetches the people: a character from the roster, sculpted (or loaded from a
 * file) and rigged, ready to pose. Shared by the riders on vehicles and the character select screen.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SCULPTED, sculpt } from './people';
import { Rider } from './rider';
import { createRig } from './rig';
import type { Character } from './roster';

// A rigged .glb named after a character's id replaces the sculpted one.
const FILES = import.meta.glob<string>('./characters/*.glb', { query: '?url', import: 'default', eager: true });
// Movements for the intro and the select screen, on the Quaternius skeleton that every character shares.
const CLIPS_URL = new URL('./clips.glb', import.meta.url).href;

const modelUrl = (id: string): string | undefined => FILES[`./characters/${id}.glb`];
/** Whether there is anything to show for this character. */
export const hasLooks = (id: string): boolean => SCULPTED.includes(id) || modelUrl(id) !== undefined;

// Fetch each file once; every load after that parses a fresh copy (each needs its own bones and paint).
THREE.Cache.enabled = true;
const loader = new GLTFLoader();

let clips: Promise<THREE.AnimationClip[]> | null = null;
export const loadClips = (): Promise<THREE.AnimationClip[]> =>
  (clips ??= loader.loadAsync(CLIPS_URL).then(
    (gltf) => gltf.animations,
    (error: unknown) => {
      console.warn('[riders] clips did not load; riders will just hop on', error);
      return [];
    },
  ));

/** Rigs a model at a character's height, or explains why it cannot be posed. */
function toRider(character: Character, model: THREE.Object3D): Rider | null {
  model.traverse((child) => {
    child.castShadow = (child as THREE.Mesh).isMesh === true;
  });
  const rig = createRig(model);
  if (typeof rig === 'string') {
    console.warn(`[riders] "${character.id}" cannot be posed (${rig}); it needs a Quaternius-style skeleton`);
    return null;
  }
  return new Rider(rig, character.height);
}

/** The character as sculpted in people.ts, or null if it has no look there. */
export function sculptRider(character: Character): Rider | null {
  const model = sculpt(character.id);
  return model && toRider(character, model);
}

/** A new, separate copy of `character`, or null (with a warning) if it cannot be loaded or posed. */
export function loadRider(character: Character): Promise<Rider | null> {
  const url = modelUrl(character.id);
  if (!url) return Promise.resolve(sculptRider(character));
  return loader.loadAsync(url).then(
    (gltf) => {
      gltf.scene.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          // Match the game's flat, matt low-poly look.
          const standard = material as THREE.MeshStandardMaterial;
          if (!standard.isMeshStandardMaterial) continue;
          standard.metalness = 0;
          standard.roughness = 0.9;
          standard.flatShading = true;
          standard.needsUpdate = true;
        }
      });
      return toRider(character, gltf.scene);
    },
    (error: unknown) => {
      console.warn(`[riders] "${character.id}" did not load; using the sculpted one`, error);
      return sculptRider(character);
    },
  );
}
