/**
 * Loads the people: a character from the roster, painted and rigged, ready to
 * pose. Shared by the riders on vehicles and the character select screen.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Rider } from './rider';
import { createRig } from './rig';
import type { Character } from './roster';

// Every .glb in characters/ is a model a character can be made from.
const FILES = import.meta.glob<string>('./characters/*.glb', { query: '?url', import: 'default', eager: true });
// Movements for the intro and the select screen. Every character shares the Quaternius skeleton, so one set fits all.
const CLIPS_URL = new URL('./clips.glb', import.meta.url).href;

/** The models shipped in `characters/`, by file name. */
export const MODELS: readonly string[] = Object.keys(FILES)
  .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.glb'.length))
  .sort();

const modelUrl = (model: string): string | undefined => FILES[`./characters/${model}.glb`];
export const hasModel = (model: string): boolean => modelUrl(model) !== undefined;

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

/** A new, separate copy of `character`, or null (with a warning) if it cannot be loaded or posed. */
export function loadRider(character: Character): Promise<Rider | null> {
  const url = modelUrl(character.model);
  if (!url) {
    console.warn(`[riders] "${character.id}" needs characters/${character.model}.glb, which is not there`);
    return Promise.resolve(null);
  }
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
          const paint = character.paint[standard.name];
          if (paint !== undefined) standard.color.setHex(paint);
          standard.needsUpdate = true;
        }
      });
      const rig = createRig(gltf.scene);
      if (typeof rig === 'string') {
        console.warn(`[riders] "${character.id}" cannot be posed (${rig}); it needs a Quaternius-style skeleton`);
        return null;
      }
      return new Rider(rig, character.height);
    },
    (error: unknown) => {
      console.warn(`[riders] "${character.id}" did not load`, error);
      return null;
    },
  );
}
