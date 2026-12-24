import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * How a model is fitted into the space its physics shape occupies. Models
 * come in any size, with their origin anywhere; these options normalise them
 * so swapping a model never means touching physics.
 */
export interface VisualOptions {
  /** Full size [x, y, z] in metres to fit the model into. Omit to keep the model's own size (it is still centred). */
  size?: [number, number, number];
  /** `stretch` (default) fills the box exactly; `contain` keeps the model's proportions inside it. */
  fit?: 'stretch' | 'contain';
  /** Turn the model before fitting, radians around X, Y, Z. For example, to lay a standing fridge on its back. */
  rotation?: [number, number, number];
  /** Where the fitted box sits: centred on the origin (default) or standing on it. */
  anchor?: 'center' | 'bottom';
}

export interface Assets {
  /**
   * A fresh copy of a model from `public/models`, by path without the
   * extension: `'frames/fridge'`, `'kenney-toy-car-kit/wheel-large'`.
   * Loaded once, then cloned. Rejects if the file is missing.
   */
  loadModel(name: string): Promise<THREE.Object3D>;
  /**
   * A visual that can be backed by a model or by generated geometry. Returns
   * a group straight away holding `fallback()`; if `model` is given and
   * loads, the fallback is swapped for the fitted model. With `model` null,
   * or if loading fails, the generated fallback simply stays.
   *
   * Physics never depends on this: build colliders from your own numbers.
   */
  visual(model: string | null, fallback: () => THREE.Object3D, options?: VisualOptions): THREE.Group;
}

/** Mark on `userData` of meshes whose geometry and material are shared, so `disposeObject` leaves them be. */
export const SHARED = 'sharedAsset';

/**
 * Frees an object's geometries and materials. Meshes that came from the
 * model cache are skipped, because every copy shares them.
 */
export function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child.userData[SHARED]) return;
    child.geometry.dispose();
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.dispose();
  });
}

/** Centres, turns and scales `model` according to the options. Returns the wrapper to add to the scene. */
export function fitModel(model: THREE.Object3D, options: VisualOptions = {}): THREE.Group {
  const turned = new THREE.Group();
  turned.add(model);
  if (options.rotation) turned.rotation.set(...options.rotation);
  turned.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(turned);
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  turned.position.sub(centre);

  const wrapper = new THREE.Group();
  wrapper.add(turned);
  if (options.size) {
    const ratio = (axis: 0 | 1 | 2): number => (options.size as number[])[axis]! / Math.max(size.getComponent(axis), 1e-6);
    if (options.fit === 'contain') wrapper.scale.setScalar(Math.min(ratio(0), ratio(1), ratio(2)));
    else wrapper.scale.set(ratio(0), ratio(1), ratio(2));
  }
  if (options.anchor === 'bottom') wrapper.position.y = (size.y * wrapper.scale.y) / 2;
  const outer = new THREE.Group();
  outer.add(wrapper);
  return outer;
}

/** Loads models from `<base>models/<name>.glb`. `base` is Vite's BASE_URL, so it works under a GitHub Pages subpath. */
export function createAssets(base: string): Assets {
  const loader = new GLTFLoader();
  const cache = new Map<string, Promise<THREE.Object3D>>();
  const warned = new Set<string>();

  const template = (name: string): Promise<THREE.Object3D> => {
    let pending = cache.get(name);
    if (!pending) {
      pending = loader.loadAsync(`${base}models/${name}.glb`).then((gltf) => {
        gltf.scene.traverse((child) => {
          child.userData[SHARED] = true;
        });
        return gltf.scene;
      });
      cache.set(name, pending);
    }
    return pending;
  };

  const assets: Assets = {
    loadModel: (name) => template(name).then((scene) => scene.clone(true)),
    visual(model, fallback, options) {
      const group = new THREE.Group();
      const placeholder = fallback();
      group.add(placeholder);
      if (model) {
        assets.loadModel(model).then(
          (loaded) => {
            group.remove(placeholder);
            disposeObject(placeholder);
            group.add(fitModel(loaded, options));
          },
          (error: unknown) => {
            if (!warned.has(model)) console.warn(`[assets] model "${model}" did not load; keeping generated geometry`, error);
            warned.add(model);
          },
        );
      }
      return group;
    },
  };
  return assets;
}

/** Never loads anything: every visual keeps its generated fallback. For tests and headless runs. */
export function createNullAssets(): Assets {
  return {
    loadModel: (name) => Promise.reject(new Error(`No assets in this environment (wanted "${name}")`)),
    visual(_model, fallback) {
      const group = new THREE.Group();
      group.add(fallback());
      return group;
    },
  };
}
