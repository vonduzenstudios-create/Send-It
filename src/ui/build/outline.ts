/**
 * A glowing cel-shade outline for pile items: an inverted hull (the mesh drawn
 * again, back faces only, pushed out along smoothed normals by a constant
 * on-screen thickness) plus a faint silhouette drawn only where something is in
 * front of it, so an item buried under other junk still shows where it is.
 *
 * The outline meshes are children of the item's own meshes, so they follow it
 * anywhere; they never catch a raycast.
 */
import * as THREE from 'three';

import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SHARED } from '../../core/assets';

const VERTEX = /* glsl */ `
  attribute vec3 smoothNormal;
  uniform float thickness;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * smoothNormal);
    // Thickness scales with distance, so the line is the same width on screen near and far.
    view.xyz += n * thickness * max(0.5, -view.z);
    gl_Position = projectionMatrix * view;
  }
`;
const FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  void main() {
    gl_FragColor = vec4(color, opacity);
  }
`;

export interface Outline {
  /** 0 hides it, 1 is full strength. */
  setStrength(strength: number): void;
  dispose(): void;
}

/** A copy of a geometry carrying `smoothNormal`: hard edges averaged, so the hull has no cracks. */
function withSmoothNormals(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', geometry.getAttribute('position'));
  if (geometry.index) hull.setIndex(geometry.index);
  // Weld by position alone, then average the face normals of everything meeting at each corner.
  const welded = mergeVertices(hull.index ? hull.toNonIndexed() : hull, 1e-4);
  welded.computeVertexNormals();
  welded.setAttribute('smoothNormal', welded.getAttribute('normal'));
  welded.deleteAttribute('normal');
  return welded;
}

/** Hulls of geometries that are shared between items and never freed: worked out once, kept with them. */
const hulls = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

const noRaycast = (): void => {};

export function addOutline(target: THREE.Object3D, color: number): Outline {
  const hullMaterial = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color).multiplyScalar(1.6) }, opacity: { value: 1 }, thickness: { value: 0.0065 } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });
  // Faintly, only where something else lies in front: the shape of the item through the heap.
  const ghostMaterial = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: 0.3 }, thickness: { value: 0 } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
  });
  const added: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const meshes: THREE.Mesh[] = [];
  target.traverse((child) => {
    if (child instanceof THREE.Mesh && !child.userData.outline && child.geometry?.getAttribute('position')) meshes.push(child);
  });
  for (const mesh of meshes) {
    let geometry = hulls.get(mesh.geometry);
    if (!geometry) {
      geometry = withSmoothNormals(mesh.geometry);
      if (mesh.userData[SHARED]) hulls.set(mesh.geometry, geometry);
      else geometries.push(geometry);
    }
    for (const [material, order] of [
      [ghostMaterial, 8],
      [hullMaterial, 1],
    ] as const) {
      const hull = new THREE.Mesh(geometry, material);
      hull.userData.outline = true;
      // Freed by `dispose`, not by the item's disposeObject.
      hull.userData.sharedAsset = true;
      hull.raycast = noRaycast;
      hull.renderOrder = order;
      hull.visible = false;
      mesh.add(hull);
      added.push(hull);
    }
  }
  let current = -1;
  return {
    setStrength(strength) {
      const s = Math.max(0, Math.min(1, strength));
      if (Math.abs(s - current) < 0.004) return;
      current = s;
      const on = s > 0.01;
      for (const hull of added) hull.visible = on;
      hullMaterial.uniforms.opacity!.value = s;
      ghostMaterial.uniforms.opacity!.value = 0.45 * s;
    },
    dispose() {
      for (const hull of added) hull.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      hullMaterial.dispose();
      ghostMaterial.dispose();
    },
  };
}
