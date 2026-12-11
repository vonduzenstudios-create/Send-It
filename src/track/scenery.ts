/**
 * Scenery: the hillside under the raised toy track, its supports, trees,
 * rocks and clouds. Looks only, no physics. Built chunk by chunk and seeded,
 * so the same track always has the same view.
 */
import * as THREE from 'three';
import type { GameContext } from '../core/contracts';
import { createRng } from '../core/rng';
import type { Profile } from './profile';
import type { RoadsideProp, TrackTheme } from './themes';

export interface SceneryEnv {
  ctx: GameContext;
  profile: Profile;
  seed: number;
  halfWidth: number;
  theme: TrackTheme;
  mat(color: number, emissive?: number): THREE.MeshStandardMaterial;
}

/** How far below the track the hillside lies, at its nearest. */
const CLEARANCE = 2.6;
const COLUMNS = [-110, -70, -44, -26, -14, -6, 6, 14, 26, 44, 70, 110];
const ROW = 11;
/**
 * Road themes lie on the ground instead of standing on supports. The
 * hillside comes up to the road: a flat verge each side (where the barriers
 * stand), then a short bank down to the rolling ground, which starts at
 * ROAD_EDGE and is left open under the road itself.
 */
const ROAD_EDGE = 7.6;
const ROAD_COLUMNS = COLUMNS.map((x) => (Math.abs(x) === 6 ? Math.sign(x) * ROAD_EDGE : x));
const VERGE_WIDTH = 1.4;
const VERGE_STEP = 1.375;
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createScenery(env: SceneryEnv) {
  const { profile, halfWidth, theme } = env;
  const columns = theme.raised ? COLUMNS : ROAD_COLUMNS;
  const phase = createRng(env.seed).fork('hills');
  const p1 = phase.range(0, 6);
  const p2 = phase.range(0, 6);
  const grass = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });

  /** Height of the hillside. Rolls gently, and rises into banks away from the track. */
  const groundAt = (x: number, z: number): number => {
    const roll = Math.sin(x * 0.11 + p1) * Math.cos(z * 0.043 + p2) + Math.sin(z * 0.021 + x * 0.05 + p2);
    const bank = Math.max(0, Math.abs(x) - 20) * 0.16;
    if (!theme.raised) {
      const below = 0.85 + (0.55 + roll * 1.2) * smoothstep(ROAD_EDGE, 30, Math.abs(x));
      return profile.heightAt(z) - below + bank * (1 + 0.5 * Math.sin(z * 0.03 + p1));
    }
    return profile.heightAt(z) - CLEARANCE - 1.4 - roll * 1.2 + bank * (1 + 0.5 * Math.sin(z * 0.03 + p1));
  };

  const shades = theme.ground.map((color) => new THREE.Color(color));

  function ground(z0: number, z1: number): THREE.Mesh {
    const rows = Math.round((z1 - z0) / ROW);
    const positions: number[] = [];
    const colors: number[] = [];
    const corner = (c: number, r: number): [number, number, number] => {
      const x = columns[c]!;
      const z = z0 + r * ROW;
      return [x, groundAt(x, z), z];
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns.length - 1; c++) {
        if (!theme.raised && columns[c]! < 0 && columns[c + 1]! > 0) continue; // the road covers this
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

  /** The flat strip along each side of a road, and the short bank from it down to the hillside. */
  function verge(z0: number, z1: number): THREE.Mesh {
    const inner = halfWidth / 0.9 - 0.06;
    const across: [number, number][] = [
      [inner, -0.03],
      [inner + VERGE_WIDTH, -0.03],
      [inner + VERGE_WIDTH + 1.7, -1.6],
    ];
    const rows = Math.round((z1 - z0) / VERGE_STEP);
    const positions: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    const base = new THREE.Color(theme.verge);
    const far = shades[0]!;
    const tint = new THREE.Color();
    for (const side of [-1, 1]) {
      const first = positions.length / 3;
      for (let r = 0; r <= rows; r++) {
        const z = z0 + ((z1 - z0) * r) / rows;
        const h = profile.heightAt(z);
        across.forEach(([x, y], c) => {
          positions.push(side * x, h + y, z);
          tint.copy(c === 2 ? far : base).multiplyScalar(1 + 0.07 * Math.sin(z * 1.7 + c * 2.1 + side));
          colors.push(tint.r, tint.g, tint.b);
        });
        if (r === rows) continue;
        for (let c = 0; c < 2; c++) {
          const i = first + r * 3 + c;
          if (side > 0) index.push(i, i + 3, i + 1, i + 1, i + 3, i + 4);
          else index.push(i, i + 1, i + 3, i + 1, i + 4, i + 3);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, grass);
    mesh.receiveShadow = true;
    return mesh;
  }

  const mesh = (geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, emissive = 0): THREE.Mesh => {
    const made = new THREE.Mesh(geometry, env.mat(color, emissive));
    made.position.set(x, y, z);
    return made;
  };

  /** Things dotted about beside a road. Each stands on y = 0 and faces +x; the caller places and turns it. */
  const ROADSIDE: Record<RoadsideProp, (rng: ReturnType<typeof createRng>) => { object: THREE.Group; reach: readonly [number, number]; faceRoad?: boolean }> = {
    lamp(rng) {
      const g = new THREE.Group();
      const height = rng.range(6.5, 7.5);
      g.add(mesh(new THREE.CylinderGeometry(0.09, 0.14, height, 6), 0x4a4f5a, 0, height / 2, 0));
      g.add(mesh(new THREE.BoxGeometry(2.2, 0.1, 0.12), 0x4a4f5a, 1, height, 0));
      g.add(mesh(new THREE.BoxGeometry(0.7, 0.14, 0.32), 0x2f3542, 1.9, height - 0.05, 0));
      g.add(mesh(new THREE.BoxGeometry(0.56, 0.05, 0.24), 0xfff1c4, 1.9, height - 0.14, 0, 0xffd98a));
      return { object: g, reach: [3.6, 4.2], faceRoad: true };
    },
    sign(rng) {
      const g = new THREE.Group();
      const [board, mark] = rng.pick([
        [0xf6c343, 0x26272c],
        [0x2f6fbf, 0xf4f4f0],
        [0x3f9a5a, 0xf4f4f0],
        [0xd9342b, 0xf4f4f0],
      ] as const);
      for (const z of [-0.8, 0.8]) g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), 0x8d99ae, 0, 1.3, z));
      g.add(mesh(new THREE.BoxGeometry(0.08, 1.2, 2.2), board, 0, 2.5, 0));
      // Chevrons pointing down the hill.
      for (const z of [-0.55, 0.1, 0.75]) {
        for (const half of [-1, 1]) {
          const stroke = mesh(new THREE.BoxGeometry(0.1, 0.62, 0.16), mark, 0, 2.5 + half * 0.22, z);
          stroke.rotation.x = half * 0.6;
          g.add(stroke);
        }
      }
      return { object: g, reach: [3.4, 6] };
    },
    hayRoll(rng) {
      const g = new THREE.Group();
      const r = rng.range(0.8, 1.05);
      const roll = mesh(new THREE.CylinderGeometry(r, r, 1.5, 10), 0xe3bd55, 0, r - 0.08, 0);
      roll.rotation.z = Math.PI / 2;
      g.add(roll);
      for (const x of [-0.76, 0.76]) {
        const end = mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.02, 8), 0xc79f3f, x, r - 0.08, 0);
        end.rotation.z = Math.PI / 2;
        g.add(end);
      }
      return { object: g, reach: [5, 45] };
    },
    scarecrow() {
      const g = new THREE.Group();
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), 0x8d5524, 0, 1.2, 0));
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.1, 1.9), 0x8d5524, 0, 1.75, 0));
      g.add(mesh(new THREE.BoxGeometry(0.34, 0.8, 0.72), 0xc0392b, 0, 1.55, 0));
      g.add(mesh(new THREE.IcosahedronGeometry(0.27, 1), 0xe8cf9a, 0, 2.25, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 8), 0x6b4a2b, 0, 2.45, 0));
      g.add(mesh(new THREE.ConeGeometry(0.24, 0.4, 7), 0x6b4a2b, 0, 2.66, 0));
      return { object: g, reach: [5, 30], faceRoad: true };
    },
    stump(rng) {
      const g = new THREE.Group();
      const r = rng.range(0.3, 0.55);
      g.add(mesh(new THREE.CylinderGeometry(r * 0.85, r, 0.5, 7), 0x7a5230, 0, 0.2, 0));
      g.add(mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.7, 0.02, 7), 0xcfa873, 0, 0.46, 0));
      return { object: g, reach: [3.5, 35] };
    },
    cactus(rng) {
      const g = new THREE.Group();
      const height = rng.range(2.2, 4.8);
      const green = rng.pick([0x4f9a5a, 0x5aa864, 0x468a52]);
      g.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, height, 7), green, 0, height / 2, 0));
      g.add(mesh(new THREE.IcosahedronGeometry(0.3, 0), green, 0, height, 0));
      for (const side of rng.chance(0.7) ? [-1, 1] : [1]) {
        if (rng.chance(0.15)) continue;
        const at = height * rng.range(0.35, 0.6);
        const up = height * rng.range(0.2, 0.35);
        g.add(mesh(new THREE.BoxGeometry(0.34, 0.34, 0.7), green, 0, at, side * 0.5));
        g.add(mesh(new THREE.CylinderGeometry(0.19, 0.2, up, 6), green, 0, at + up / 2, side * 0.8));
        g.add(mesh(new THREE.IcosahedronGeometry(0.19, 0), green, 0, at + up, side * 0.8));
      }
      return { object: g, reach: [3.4, 60] };
    },
    mesa(rng) {
      const g = new THREE.Group();
      const r = rng.range(9, 20);
      const height = rng.range(9, 22);
      g.add(mesh(new THREE.CylinderGeometry(r * 0.8, r, height * 0.6, 7), 0xc0683c, 0, height * 0.3 - 2, 0));
      g.add(mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.78, height * 0.25, 7), 0xd07a48, 0, height * 0.725 - 2, 0));
      g.add(mesh(new THREE.CylinderGeometry(r * 0.66, r * 0.7, height * 0.15, 7), 0xb05a34, 0, height * 0.925 - 2, 0));
      return { object: g, reach: [52, 100] };
    },
    bones() {
      const g = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const rib = mesh(new THREE.TorusGeometry(0.5 - i * 0.04, 0.05, 4, 7, Math.PI), 0xf3ead7, 0, 0, i * 0.34);
        g.add(rib);
      }
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.1, 1.5), 0xf3ead7, 0, 0.06, 0.5));
      g.add(mesh(new THREE.IcosahedronGeometry(0.24, 0), 0xf3ead7, 0, 0.2, -0.5));
      return { object: g, reach: [3.4, 25] };
    },
    snowman() {
      const g = new THREE.Group();
      g.add(mesh(new THREE.IcosahedronGeometry(0.75, 1), 0xffffff, 0, 0.6, 0));
      g.add(mesh(new THREE.IcosahedronGeometry(0.55, 1), 0xffffff, 0, 1.6, 0));
      g.add(mesh(new THREE.IcosahedronGeometry(0.38, 1), 0xffffff, 0, 2.35, 0));
      const nose = mesh(new THREE.ConeGeometry(0.07, 0.4, 5), 0xff7a1a, 0.5, 2.35, 0);
      nose.rotation.z = -Math.PI / 2;
      g.add(nose);
      g.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 8), 0x26272c, 0, 2.68, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.4, 8), 0x26272c, 0, 2.9, 0));
      for (const z of [-1, 1]) {
        const arm = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 4), 0x6b4a2b, 0, 1.85, z * 0.85);
        arm.rotation.x = z * 1.1;
        g.add(arm);
      }
      return { object: g, reach: [3.6, 14], faceRoad: true };
    },
    iceSpike(rng) {
      const g = new THREE.Group();
      for (let i = rng.int(2, 4); i > 0; i--) {
        const height = rng.range(1, 3.4);
        const spike = mesh(new THREE.ConeGeometry(height * 0.2, height, 5), rng.pick([0xbfe3f5, 0xa9d4ee, 0xd6eefa]), rng.range(-0.7, 0.7), height / 2 - 0.1, rng.range(-0.7, 0.7));
        spike.rotation.set(rng.range(-0.2, 0.2), rng.range(0, 6), rng.range(-0.2, 0.2));
        g.add(spike);
      }
      return { object: g, reach: [4, 45] };
    },
  };

  return {
    groundAt,
    /** Everything between z0 and z1. The caller adds it to the scene and disposes it. */
    build(z0: number, z1: number): THREE.Group {
      const rng = createRng(env.seed).fork(`scenery-${Math.round(z0)}`);
      const group = new THREE.Group();
      group.add(ground(z0, z1));
      if (!theme.raised) group.add(verge(z0, z1));

      // Supports holding the toy track up. A road lies on the ground.
      for (let z = Math.ceil(z0 / 22) * 22; theme.raised && z < z1; z += 22) {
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
      const trees = rng.int(...theme.trees.count);
      for (let i = 0; i < trees; i++) {
        const x = (rng.chance() ? 1 : -1) * (halfWidth + 4 + rng.next() ** 1.6 * 70);
        const z = rng.range(z0, z1);
        const height = rng.range(4.5, 9);
        const pine = rng.chance(theme.trees.pines);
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
        if (theme.trees.snowy) {
          // Snow lying on the boughs: a white cap, and a skirt lower down.
          tree.add(mesh(new THREE.ConeGeometry(height * 0.15, height * 0.3, 6), 0xffffff, 0, height * 0.87, 0));
          tree.add(mesh(new THREE.ConeGeometry(height * 0.27, height * 0.16, 6), 0xf2f6fa, 0, height * 0.56, 0));
        }
        group.add(tree);
      }

      // Rocks.
      for (let i = rng.int(...theme.rocks.count); i > 0; i--) {
        const x = (rng.chance() ? 1 : -1) * (halfWidth + 4 + rng.next() * 40);
        const z = rng.range(z0, z1);
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(rng.range(0.6, 2.2), 0), env.mat(rng.pick(theme.rocks.colors)));
        rock.position.set(x, groundAt(x, z), z);
        rock.rotation.set(rng.range(0, 6), rng.range(0, 6), 0);
        rock.scale.y = rng.range(0.5, 0.9);
        group.add(rock);
      }

      // Whatever else belongs beside this kind of road.
      const props = createRng(env.seed).fork(`roadside-${Math.round(z0)}`);
      for (const { prop, perChunk } of theme.roadside) {
        const count = Math.floor(perChunk) + (props.chance(perChunk % 1) ? 1 : 0);
        for (let i = 0; i < count; i++) {
          const made = ROADSIDE[prop](props);
          const side = props.chance() ? 1 : -1;
          const x = side * (halfWidth + made.reach[0] + props.next() ** 1.5 * (made.reach[1] - made.reach[0]));
          const z = props.range(z0, z1);
          made.object.position.set(x, groundAt(x, z) - 0.05, z);
          made.object.rotation.y = made.faceRoad ? (side > 0 ? Math.PI : 0) : props.range(0, 6);
          group.add(made.object);
        }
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
