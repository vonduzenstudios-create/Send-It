import * as THREE from 'three';
import { createRng } from '../core/rng';

/**
 * Tiny low-poly particle puffs for blasts, steam and sparks. Looks only:
 * nothing here touches physics, and it draws from its own random stream.
 */
export interface Fx {
  /** Throw `count` chunks outward from `position`. */
  burst(position: THREE.Vector3, options: { color: number; count?: number; speed?: number; size?: number; life?: number; up?: number }): void;
  update(dt: number): void;
  dispose(): void;
}

interface Puff {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  total: number;
  size: number;
}

const MAX_PUFFS = 90;

export function createFx(parent: THREE.Object3D, seed: number): Fx {
  const rng = createRng(seed).fork('fx');
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const materials = new Map<number, THREE.MeshStandardMaterial>();
  const live: Puff[] = [];
  const spare: THREE.Mesh[] = [];

  const materialFor = (color: number): THREE.MeshStandardMaterial => {
    let material = materials.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, flatShading: true, emissive: color, emissiveIntensity: 0.35 });
      materials.set(color, material);
    }
    return material;
  };

  return {
    burst(position, { color, count = 8, speed = 8, size = 0.6, life = 0.7, up = 0.5 }) {
      for (let i = 0; i < count; i++) {
        if (live.length >= MAX_PUFFS) {
          const oldest = live.shift()!;
          parent.remove(oldest.mesh);
          spare.push(oldest.mesh);
        }
        const mesh = spare.pop() ?? new THREE.Mesh(geometry, materialFor(color));
        mesh.material = materialFor(color);
        mesh.position.copy(position);
        mesh.rotation.set(rng.range(0, 6), rng.range(0, 6), 0);
        const velocity = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.3, 1) + up, rng.range(-1, 1)).normalize().multiplyScalar(speed * rng.range(0.5, 1));
        const puff: Puff = { mesh, velocity, life: life * rng.range(0.7, 1.2), total: 0, size: size * rng.range(0.6, 1.3) };
        puff.total = puff.life;
        mesh.scale.setScalar(puff.size);
        parent.add(mesh);
        live.push(puff);
      }
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const puff = live[i]!;
        puff.life -= dt;
        if (puff.life <= 0) {
          parent.remove(puff.mesh);
          spare.push(puff.mesh);
          live.splice(i, 1);
          continue;
        }
        puff.velocity.y -= 6 * dt;
        puff.velocity.multiplyScalar(1 - 1.5 * dt);
        puff.mesh.position.addScaledVector(puff.velocity, dt);
        const t = puff.life / puff.total;
        // Pop out fast, then shrink away.
        puff.mesh.scale.setScalar(puff.size * Math.min(1, (1 - t) * 6 + 0.4) * Math.min(1, t * 2.2));
      }
    },
    dispose() {
      for (const puff of live) parent.remove(puff.mesh);
      live.length = 0;
      geometry.dispose();
      for (const material of materials.values()) material.dispose();
    },
  };
}
