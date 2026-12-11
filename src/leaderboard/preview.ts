import * as THREE from 'three';

/**
 * Draws vehicles into small 2D canvases for the leaderboard. One hidden
 * WebGL canvas is shared by every thumbnail, so a long list costs one
 * context, and the game's own renderer is never touched.
 */
export interface PreviewPainter {
  /** Draw `object` (centred on its own origin) into `target`, turned by `yaw` radians. */
  paint(object: THREE.Object3D, target: HTMLCanvasElement, yaw?: number): void;
  dispose(): void;
}

const DEFAULT_YAW = -0.7;

export function createPreviewPainter(): PreviewPainter | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return null; // No WebGL to spare: the list simply shows no pictures.
  }
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdff4ff, 0x6b5a45, 1.8));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(3, 6, -4);
  scene.add(sun);
  const turntable = new THREE.Group();
  scene.add(turntable);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);

  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();
  const centre = new THREE.Vector3();

  return {
    paint(object, target, yaw = DEFAULT_YAW) {
      const width = target.width;
      const height = target.height;
      const context = target.getContext('2d');
      if (!context || !width || !height) return;
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height, false);

      turntable.rotation.set(0, 0, 0);
      turntable.add(object);
      // Frame the vehicle from its size at rest so it does not pulse as it turns.
      turntable.updateMatrixWorld(true);
      box.setFromObject(object);
      if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
      box.getBoundingSphere(sphere);
      centre.copy(sphere.center);
      turntable.rotation.y = yaw;
      centre.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);

      camera.aspect = width / height;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const fit = Math.min(1, camera.aspect); // a narrow picture needs more room
      const distance = (sphere.radius * 1.08) / Math.sin(Math.atan(Math.tan(halfFov) * fit));
      camera.position.set(centre.x, centre.y + distance * 0.42, centre.z - distance * 0.9);
      camera.lookAt(centre);
      camera.updateProjectionMatrix();

      renderer.render(scene, camera);
      turntable.remove(object);
      context.clearRect(0, 0, width, height);
      context.drawImage(renderer.domElement, 0, 0, width, height);
    },
    dispose() {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
