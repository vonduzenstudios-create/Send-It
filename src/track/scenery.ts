/**
 * Scenery: the hillside under the raised toy track, its supports, trees,
 * rocks and clouds. Looks only, no physics. Built chunk by chunk and seeded,
 * so the same track always has the same view.
 */
import * as THREE from 'three';
import type { GameContext } from '../core/contracts';
import { createRng } from '../core/rng';
import type { Profile } from './profile';

export interface SceneryEnv {
  ctx: GameContext;
  profile: Profile;
  seed: number;
  halfWidth: number;
  mat(color: number, emissive?: number): THREE.MeshStandardMaterial;
}

/** How far below the track the hillside lies, at its nearest. */
const CLEARANCE = 2.6;
const COLUMNS = [-110, -70, -44, -26, -14, -6, 6, 14, 26, 44, 70, 110];
const ROW = 11;

export function createScenery(env: SceneryEnv) {
  const { profile, halfWidth } = env;
  const phase = createRng(env.seed).fork('hills');
  const p1 = phase.range(0, 6);
  const p2 = phase.range(0, 6);
  const grass = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });

  /** Height of the hillside. Rolls gently, and rises into banks away from the track. */
  const groundAt = (x: number, z: number): number => {
    const roll = Math.sin(x * 0.11 + p1) * Math.cos(z * 0.043 + p2) + Math.sin(z * 0.021 + x * 0.05 + p2);
    const bank = Math.max(0, Math.abs(x) - 20) * 0.16;
    return profile.heightAt(z) - CLEARANCE - 1.4 - roll * 1.2 + bank * (1 + 0.5 * Math.sin(z * 0.03 + p1));
  };

  const shades = [new THREE.Color(0x7fc05c), new THREE.Color(0x8fcf6a), new THREE.Color(0x6fb04f), new THREE.Color(0x9ad673)];

  function ground(z0: number, z1: number): THREE.Mesh {
    const rows = Math.round((z1 - z0) / ROW);
    const positions: number[] = [];
    const colors: number[] = [];
    const corner = (c: number, r: number): [number, number, number] => {
      const x = COLUMNS[c]!;
      const z = z0 + r * ROW;
      return [x, groundAt(x, z), z];
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < COLUMNS.length - 1; c++) {
        const quad = [corner(c, r), corner(c, r + 1), corner(c + 1, r + 1), corner(c + 1, r)];
        const row = Math.round(z0 / ROW) + r;
        // Two triangles per square, each its own shade, for the faceted look.
        [[0, 1, 2], [0, 2, 3]].forEach((tri, t) => {
          const shade = shades[(((row * 7 + c * 13 + t * 5) % shades.length) + shades.length) % shades.length]!;
          for (const i of tri) {
            positions.push(...quad[i]!);
            colors.push(shade.r, shade.g, shade.b);
          }
        });
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, grass);
  }

  return {
    groundAt,
    /** Everything between z0 and z1. The caller adds it to the scene and disposes it. */
    build(z0: number, z1: number): THREE.Group {
      const rng = createRng(env.seed).fork(`scenery-${Math.round(z0)}`);
      const group = new THREE.Group();
      group.add(ground(z0, z1));

      // Supports holding the track up.
      for (let z = Math.ceil(z0 / 22) * 22; z < z1; z += 22) {
        const top = profile.heightAt(z) - 0.2;
        const height = top - groundAt(0, z) + 1.5;
        const support = env.ctx.assets.visual(
          'kenney-toy-car-kit/supports-wide',
          () => {
            const posts = new THREE.Group();
            for (const side of [-1, 1]) posts.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, height, 0.6), env.mat(0x5a6bd8)).translateX(side * (halfWidth - 0.8)));
            posts.add(new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2, 0.4, 0.5), env.mat(0x5a6bd8)));
            return posts;
          },
          { size: [halfWidth * 2 + 0.6, height, 2.4] },
        );
        support.position.set(0, top - height / 2, z);
        group.add(support);
      }

      // Trees on both sides, thicker away from the track.
      const trees = rng.int(5, 9);
      for (let i = 0; i < trees; i++) {
        const x = (rng.chance() ? 1 : -1) * (halfWidth + 4 + rng.next() ** 1.6 * 70);
        const z = rng.range(z0, z1);
        const height = rng.range(4.5, 9);
        const pine = rng.chance(0.5);
        const tree = env.ctx.assets.visual(
          pine ? 'kenney-toy-car-kit/tree-pine' : 'kenney-toy-car-kit/tree',
          () => {
            const drawn = new THREE.Group();
            drawn.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.35, 5), env.mat(0x8d5524)).translateY(-0.32));
            drawn.add(new THREE.Mesh(pine ? new THREE.ConeGeometry(0.3, 0.75, 6) : new THREE.IcosahedronGeometry(0.33, 0), env.mat(pine ? 0x2f9e6e : 0x4cb963)).translateY(0.1));
            drawn.scale.setScalar(height);
            drawn.position.y = height / 2;
            return drawn;
          },
          { size: [height * 0.62, height, height * 0.62], anchor: 'bottom' },
        );
        tree.position.set(x, groundAt(x, z) - 0.3, z);
        tree.rotation.y = rng.range(0, 6);
        group.add(tree);
      }

      // Rocks.
      for (let i = rng.int(2, 5); i > 0; i--) {
        const x = (rng.chance() ? 1 : -1) * (halfWidth + 2 + rng.next() * 40);
        const z = rng.range(z0, z1);
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(rng.range(0.6, 2.2), 0), env.mat(rng.chance() ? 0x8d99ae : 0xa3acb9));
        rock.position.set(x, groundAt(x, z), z);
        rock.rotation.set(rng.range(0, 6), rng.range(0, 6), 0);
        rock.scale.y = rng.range(0.5, 0.9);
        group.add(rock);
      }

      // The odd cloud.
      if (rng.chance(0.7)) {
        const cloud = new THREE.Group();
        for (let i = rng.int(3, 5); i > 0; i--) {
          const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(rng.range(3, 6), 0), env.mat(0xffffff, 0x8f9aa3));
          puff.position.set(rng.range(-7, 7), rng.range(-1, 1.5), rng.range(-4, 4));
          cloud.add(puff);
        }
        const z = rng.range(z0, z1);
        cloud.position.set((rng.chance() ? 1 : -1) * rng.range(25, 90), profile.heightAt(z) + rng.range(22, 45), z);
        group.add(cloud);
      }
      return group;
    },
    dispose(): void {
      grass.dispose();
    },
  };
}
