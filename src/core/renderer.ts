import * as THREE from 'three';

export interface View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  render(): void;
}

const SKY = 0x7ec8e3;

/**
 * Renderer, scene, base lighting and the one camera, sized to the portrait
 * stage. The look is low-poly: use flat-shaded materials (`flatShading: true`).
 */
export function createView(canvas: HTMLCanvasElement, stage: HTMLElement): View {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 80, 320);

  scene.add(new THREE.HemisphereLight(0xdff4ff, 0x6b5a45, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(30, 60, -20);
  scene.add(sun);

  // Portrait: a tall, narrow frustum, so a wider vertical field of view.
  const camera = new THREE.PerspectiveCamera(65, 9 / 16, 0.1, 600);
  camera.position.set(6, 6, -8);
  camera.lookAt(0, 0, 4);

  const resize = (): void => {
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  return { renderer, scene, camera, render: () => renderer.render(scene, camera) };
}
