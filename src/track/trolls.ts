/**
 * Troll kids with a trip line. Two little pranksters crouch at either end of
 * a rope lying across one lane, giggling. When a vehicle comes they yank it
 * up to shin height. Anything that hits it on its wheels is tripped: the
 * rope catches it low, so it loses some speed, is thrown up a little and
 * pitches over its nose (and twists, if only one side caught). A vehicle in
 * the air sails over it. Either way the rope is spent: it is dropped (or the
 * kids are yanked off their feet), so the same line can never trip twice.
 *
 * Nothing here is a collider. A rope across the road as a real body would
 * read as a wall to the wheels' sweep (see log.ts), and the kids are never
 * hit: a kid a vehicle is heading straight at dives clear (still holding on).
 *
 * The kids are code-drawn; name a model in `TROLL_MODEL` to replace the
 * body (the arms and legs then stop moving, the hops and falls still work).
 */
import * as THREE from 'three';
import type { Vehicle } from '../core/contracts';
import { kick, spin, type Base, type Builder } from './gadgets';

/** A model from `public/models` for a troll kid (for example `'characters/troll-kid'`), or null to draw it in code. */
export const TROLL_MODEL: string | null = null;

export const TROLL_TUNING = {
  /** Length of rope between the kids' hands, metres. */
  rope: [3.2, 5] as const,
  /** How high they hold it, metres above the road. */
  height: [0.32, 0.48] as const,
  /** They pull it up this many seconds before a vehicle arrives (and never later than `lateDistance` metres away). */
  raiseAhead: 0.9,
  lateDistance: 5,
  raiseTime: 0.2,
  /** The rope catches anything whose middle is less than this above it (metres); higher sails over. */
  clearance: 0.75,
  /** How far past the rope's end a vehicle still catches it (about half a vehicle's width). */
  reach: 0.7,
  /** A kid dives out of the way of a vehicle heading within this many metres of it. */
  diveWithin: 1.1,
  trip: {
    /** Share of the speed along the track that the rope takes, and at most (m/s). */
    brake: 0.3,
    maxBrake: 7,
    /** Thrown up at this speed, m/s. */
    up: [2.2, 3.4] as const,
    /** Pitch over the nose: `flip` rad/s plus `flipPerSpeed` per m/s, at most `maxFlip`. */
    flip: 2,
    flipPerSpeed: 0.25,
    maxFlip: 7.5,
    /** A twist when only one side caught it, and a random roll, rad/s. */
    twist: 2.2,
    roll: 1.6,
  },
  points: { tripped: 25, cleared: 50 },
};

const SKINS = [0x7bc96f, 0x6fb7c9, 0xa58bd6, 0x9fc95a];
const HAIRS = [0xff4fa3, 0xff8a1f, 0x3ddc84, 0x2fa8ff, 0xffe14d, 0xb06cff];
const SHIRTS = [0xd62828, 0x2a6fdb, 0xffb703, 0x3ddc84, 0xf7f3e8];

type KidMood = 'giggle' | 'pull' | 'yanked' | 'flat' | 'cheer' | 'dive' | 'sit' | 'sulk';

interface Kid {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  arms: THREE.Object3D[];
  legs: THREE.Object3D[];
  hand: THREE.Object3D;
  /** Which end of the rope: -1 the low-x end, +1 the high-x end. */
  end: number;
  home: THREE.Vector3;
  mood: KidMood;
  timer: number;
  phase: number;
  /** Where a dive or a drag takes it. */
  slide: THREE.Vector3;
}

function drawKid(b: Base, end: number, x: number, z: number): Kid {
  const r = b.rng;
  const skin = r.pick(SKINS);
  const hair = r.pick(HAIRS);
  const shirt = r.pick(SHIRTS);
  const stripe = r.pick(SHIRTS.filter((c) => c !== shirt));
  const P = b.env.props;
  const mat = (color: number): THREE.Material => P.material(`troll-${color}`, () => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85 }));
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, color: number, px = 0, py = 0, pz = 0): THREE.Mesh => {
    const mesh = P.mesh(P.geometry(`troll-box-${w}-${h}-${d}`, () => new THREE.BoxGeometry(w, h, d)), mat(color), px, py, pz);
    parent.add(mesh);
    return mesh;
  };
  const shape = (parent: THREE.Object3D, key: string, make: () => THREE.BufferGeometry, color: number, px = 0, py = 0, pz = 0): THREE.Mesh => {
    const mesh = P.mesh(P.geometry(`troll-${key}`, make), mat(color), px, py, pz);
    parent.add(mesh);
    return mesh;
  };
  const pivot = (parent: THREE.Object3D, px: number, py: number, pz: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(px, py, pz);
    parent.add(g);
    return g;
  };

  const body = new THREE.Group();
  const legs = [-1, 1].map((side) => {
    const hip = pivot(body, side * 0.08, 0.36, 0);
    box(hip, 0.1, 0.34, 0.1, skin, 0, -0.17, 0);
    box(hip, 0.13, 0.07, 0.18, 0x3a2a1e, 0, -0.33, 0.03);
    return hip;
  });
  box(body, 0.3, 0.14, 0.2, 0x3b4a6b, 0, 0.4, 0);
  const torso = pivot(body, 0, 0.44, 0);
  box(torso, 0.32, 0.3, 0.22, shirt, 0, 0.15, 0);
  box(torso, 0.33, 0.06, 0.23, stripe, 0, 0.12, 0);
  const head = pivot(torso, 0, 0.32, 0);
  box(head, 0.34, 0.28, 0.28, skin, 0, 0.14, 0);
  shape(head, 'nose', () => new THREE.IcosahedronGeometry(0.075, 0), skin, 0, 0.11, 0.16);
  box(head, 0.16, 0.035, 0.02, 0x3a1a1a, 0, 0.04, 0.142);
  for (const side of [-1, 1]) {
    const ear = shape(head, 'ear', () => new THREE.ConeGeometry(0.06, 0.2, 4), skin, side * 0.2, 0.17, 0);
    ear.rotation.z = -side * 1.25;
    box(head, 0.06, 0.06, 0.02, 0xffffff, side * 0.075, 0.19, 0.142);
    box(head, 0.03, 0.03, 0.02, 0x111111, side * 0.075, 0.185, 0.15);
  }
  // Troll-doll hair: a wild tuft straight up.
  const tuft = shape(head, 'hair', () => new THREE.ConeGeometry(0.15, 0.42, 5), hair, 0, 0.46, -0.02);
  tuft.rotation.z = r.range(-0.2, 0.2);
  const arms = [-1, 1].map((side) => {
    const shoulder = pivot(torso, side * 0.2, 0.27, 0);
    box(shoulder, 0.08, 0.28, 0.08, skin, 0, -0.14, 0);
    return shoulder;
  });
  // The hand nearest the rope's middle holds it.
  const holdingArm = arms[end < 0 ? 1 : 0]!;
  const hand = pivot(holdingArm, 0, -0.3, 0);

  const root = b.env.ctx.assets.visual(TROLL_MODEL, () => body, { size: [0.5, 1.2, 0.35], anchor: 'bottom' });
  root.position.set(x, 0, z);
  b.group.add(root);
  return { root, body, torso, head, arms, legs, hand, end, home: new THREE.Vector3(x, 0, z), mood: 'giggle', timer: r.range(0, 2), phase: r.range(0, 6), slide: new THREE.Vector3() };
}

/** The pose for this moment, made with simple sines: it only has to read from a distance. */
function animate(kid: Kid, dt: number, toward: number): void {
  kid.timer += dt;
  const t = kid.timer;
  const k = kid;
  const [la, ra] = k.arms as [THREE.Object3D, THREE.Object3D];
  const [ll, rl] = k.legs as [THREE.Object3D, THREE.Object3D];
  k.root.rotation.set(0, Math.PI, 0);
  k.body.position.set(0, 0, 0);
  k.body.rotation.set(0, 0, 0);
  k.torso.rotation.set(0, 0, 0);
  k.head.rotation.set(0, 0, 0);
  // The arm holding the rope reaches out towards the rope's middle (in the kid's own space +x is world -x, it faces uphill).
  const reach = -toward;
  switch (k.mood) {
    case 'giggle': {
      // Crouched low, shoulders shaking.
      const shake = Math.sin(t * 18 + k.phase) * 0.04;
      k.body.position.y = -0.12 + Math.abs(Math.sin(t * 9 + k.phase)) * 0.03;
      ll.rotation.x = rl.rotation.x = -0.9;
      k.torso.rotation.x = 0.5 + shake;
      k.head.rotation.x = -0.4;
      k.head.rotation.z = shake * 2;
      la.rotation.set(0.6, 0, reach * 0.5);
      ra.rotation.set(0.6, 0, reach * 0.5);
      break;
    }
    case 'pull': {
      // Standing, leaning back away from the rope, arms out holding it up.
      const strain = Math.sin(t * 30) * 0.03;
      ll.rotation.x = 0.25;
      rl.rotation.x = -0.15;
      k.torso.rotation.z = -toward * 0.35 + strain;
      k.head.rotation.x = -0.2;
      la.rotation.set(-0.3, 0, reach * 1.2);
      ra.rotation.set(-0.3, 0, reach * 1.2);
      break;
    }
    case 'yanked': {
      // Pulled off its feet after the rope, down the track behind it, flat on its back.
      const f = Math.min(1, t / 0.35);
      k.body.position.copy(k.slide).multiplyScalar(f);
      k.body.rotation.x = -f * 1.45;
      k.body.position.y += Math.sin(f * Math.PI) * 0.3;
      la.rotation.set(-2.6, 0, 0);
      ra.rotation.set(-2.6, 0, 0);
      ll.rotation.x = rl.rotation.x = 0.4 * f;
      if (t > 1.1) {
        k.mood = 'cheer';
        k.timer = 0;
      }
      break;
    }
    case 'flat':
      k.body.position.copy(k.slide);
      k.body.rotation.x = -1.45;
      break;
    case 'cheer': {
      // Jumping up and down, arms in the air.
      k.body.position.copy(k.slide);
      const hop = Math.abs(Math.sin(t * 7 + k.phase));
      k.body.position.y += hop * 0.3;
      la.rotation.set(0, 0, -2.6 - Math.sin(t * 14) * 0.3);
      ra.rotation.set(0, 0, 2.6 + Math.sin(t * 14) * 0.3);
      ll.rotation.x = -hop * 0.4;
      rl.rotation.x = hop * 0.2;
      k.head.rotation.z = Math.sin(t * 7) * 0.2;
      break;
    }
    case 'dive': {
      // A flying leap to the side, landing flat.
      const f = Math.min(1, t / 0.45);
      k.body.position.copy(k.slide).multiplyScalar(f);
      k.body.position.y += Math.sin(f * Math.PI) * 0.7;
      k.body.rotation.z = -Math.sign(k.slide.x) * f * 1.4;
      la.rotation.set(0, 0, -2.8);
      ra.rotation.set(0, 0, 2.8);
      if (t > 1.6) {
        k.mood = 'sulk';
        k.timer = 0;
      }
      break;
    }
    case 'sit': {
      // Fell on its backside watching the vehicle sail over.
      k.body.position.copy(k.slide);
      k.body.position.y -= 0.3;
      ll.rotation.x = rl.rotation.x = -1.5;
      k.torso.rotation.x = -0.3;
      k.head.rotation.x = -0.5;
      la.rotation.set(-0.4, 0, -0.6);
      ra.rotation.set(-0.4, 0, 0.6);
      if (t > 1.4) {
        k.mood = 'sulk';
        k.timer = 0;
      }
      break;
    }
    case 'sulk': {
      // Stamping and shaking a fist.
      k.body.position.copy(k.slide);
      const stamp = Math.max(0, Math.sin(t * 9 + k.phase));
      ll.rotation.x = -stamp * 0.6;
      la.rotation.set(-2.4 + Math.sin(t * 16) * 0.3, 0, 0);
      ra.rotation.set(0, 0, 0);
      k.torso.rotation.x = 0.15;
      break;
    }
  }
}

/** Two troll kids and a rope across one lane. */
export const trolls: Builder = (b) => {
  const T = TROLL_TUNING;
  const { halfWidth } = b.env;
  const ropeZ = b.placement.length / 2;
  const length = b.rng.range(...T.rope);
  const height = b.rng.range(...T.height);
  // Mostly from one wall out into the road; sometimes both kids in the road.
  const side = b.rng.chance() ? 1 : -1;
  const outer = b.rng.chance(0.7) ? side * (halfWidth - 0.45) : side * b.rng.range(halfWidth * 0.3, halfWidth - 0.45);
  const ends = [outer, outer - side * length].sort((p, q) => p - q) as [number, number];
  const kids = ends.map((x, i) => drawKid(b, i === 0 ? -1 : 1, x + (i === 0 ? -0.25 : 0.25), ropeZ));
  const middle = (ends[0] + ends[1]) / 2;

  // The rope: thin segments strung between the two hands.
  const SEGMENTS = 14;
  const ropeMat = b.env.props.material('troll-rope', () => new THREE.MeshStandardMaterial({ color: 0xffc93c, flatShading: true, roughness: 0.7 }));
  const unit = b.env.props.geometry('troll-rope', () => new THREE.CylinderGeometry(0.03, 0.03, 1, 5));
  const segments = Array.from({ length: SEGMENTS }, () => {
    const mesh = b.env.props.mesh(unit, ropeMat);
    b.group.add(mesh);
    return mesh;
  });
  const points = Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3());
  const handA = new THREE.Vector3();
  const handB = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const inverse = new THREE.Matrix4();

  type RopeState = 'slack' | 'taut' | 'tripped' | 'dropped';
  let rope: RopeState = 'slack';
  let raise = 0;
  let ropeTime = 0;
  /** Where the rope bulges to when a vehicle hits it (local x, and how far forward). */
  let hitX = middle;
  let bulge = 0;
  const last = new Map<Vehicle, number>();
  const scratch = new THREE.Vector3();

  const finish = (state: RopeState): void => {
    rope = state;
    ropeTime = 0;
  };

  return {
    fixedUpdate(dt, vehicles) {
      ropeTime += dt;
      if (rope === 'taut') raise = Math.min(1, raise + dt / T.raiseTime);
      for (const vehicle of vehicles) {
        const p = b.local(vehicle.position(), scratch);
        const before = last.get(vehicle) ?? p.z;
        last.set(vehicle, p.z);
        if (rope === 'tripped' || rope === 'dropped') continue;
        const along = Math.max(0.1, b.along(vehicle));
        const nose = p.z + 0.6;
        const eta = (ropeZ - nose) / along;
        const ahead = ropeZ - nose;
        // The vehicle is coming: up with the rope.
        if (rope === 'slack' && ahead > -1 && (eta < T.raiseAhead || ahead < T.lateDistance) && Math.abs(p.y) < 6) {
          rope = 'taut';
          for (const kid of kids) if (kid.mood === 'giggle') ((kid.mood = 'pull'), (kid.timer = 0));
        }
        // A kid in its path lets go and dives out of the way.
        if (ahead > -0.5 && eta < 0.35) {
          for (const kid of kids) {
            if (kid.mood === 'dive' || Math.abs(kid.home.x - p.x) > T.diveWithin) continue;
            kid.mood = 'dive';
            kid.timer = 0;
            const away = Math.sign(kid.home.x - p.x) || kid.end;
            const room = halfWidth - 0.2 - Math.abs(kid.home.x);
            const dx = away === Math.sign(kid.home.x) ? Math.max(0.3, Math.min(1.6, room)) * away : 1.6 * away;
            // In the kid's own space x is flipped (it faces uphill).
            kid.slide.set(-dx, 0, 0);
            // It hangs on to the rope as it goes, so the line still catches.
          }
        }
        // Did its nose cross the rope this step?
        if (!(before + 0.6 < ropeZ && nose >= ropeZ)) continue;
        const overlaps = p.x > ends[0] - T.reach && p.x < ends[1] + T.reach;
        if (!overlaps || raise < 0.4) {
          for (const kid of kids) ((kid.mood = 'sulk'), (kid.timer = 0));
          finish('dropped');
          continue;
        }
        const ropeY = height * raise;
        if (p.y > ropeY + T.clearance) {
          // Sailed right over it.
          for (const kid of kids) ((kid.mood = 'sit'), (kid.timer = 0));
          finish('dropped');
          b.env.props.score('tripline', T.points.cleared, vehicle.position(), 'rubber', 'CLEARED!');
          continue;
        }
        // Tripped.
        const R = T.trip;
        const brake = Math.min(R.maxBrake, along * R.brake);
        kick(vehicle, b.dir(0, b.rng.range(...R.up), -brake));
        const flip = Math.min(R.maxFlip, R.flip + along * R.flipPerSpeed);
        // Caught on one side only: that side is held back, so it slews round towards it.
        const caught = Math.max(0, Math.min(1, (Math.min(ends[1], p.x + T.reach) - Math.max(ends[0], p.x - T.reach)) / (2 * T.reach)));
        const lopsided = (1 - caught) * Math.sign(middle - p.x);
        spin(vehicle, b.dir(flip, lopsided * R.twist + b.rng.range(-0.3, 0.3), b.rng.range(-1, 1) * R.roll + lopsided * R.roll));
        hitX = Math.max(ends[0], Math.min(ends[1], p.x));
        finish('tripped');
        for (const kid of kids) {
          if (kid.mood === 'dive') continue;
          kid.mood = 'yanked';
          kid.timer = 0;
          // Dragged towards the middle and down the track after the rope (in the kid's own space).
          kid.slide.set(kid.end * 0.5, 0, -1.4);
        }
        b.emit(vehicle.position());
        b.env.fx.burst(b.point(hitX, 0.3, ropeZ), { color: 0xd9c9a3, count: 8, speed: 5, size: 0.35, life: 0.7, up: 0.8 });
        b.env.props.score('tripline', T.points.tripped, vehicle.position(), 'rubber', 'TRIPPED!');
      }
    },
    update(dt) {
      for (const kid of kids) animate(kid, dt, kid.end > 0 ? -1 : 1);
      // Hands, in the gadget's space.
      b.group.updateMatrixWorld(true);
      inverse.copy(b.group.matrixWorld).invert();
      const hold = (kid: Kid, out: THREE.Vector3): THREE.Vector3 => {
        return kid.hand.getWorldPosition(out).applyMatrix4(inverse);
      };
      hold(kids[0]!, handA);
      hold(kids[1]!, handB);
      if (rope === 'tripped') bulge = ropeTime < 0.3 ? Math.sin((ropeTime / 0.3) * Math.PI * 0.5) * 1.4 : Math.max(0, 1.4 - (ropeTime - 0.3) * 4);
      const sag = rope === 'taut' ? 0.04 + (1 - raise) * 0.3 : 1;
      const floor = 0.03;
      for (let i = 0; i <= SEGMENTS; i++) {
        const s = i / SEGMENTS;
        const point = points[i]!.lerpVectors(handA, handB, s);
        if (rope === 'taut') point.y = Math.max(floor, height * raise + (point.y - height) * 0.15 - sag * 4 * s * (1 - s));
        else point.y = Math.max(floor, point.y - sag * 4 * s * (1 - s) * point.y * 2);
        if (bulge > 0) {
          const near = Math.max(0, 1 - Math.abs(point.x - hitX) / Math.max(1, length * 0.6));
          point.z += bulge * near;
          point.y = Math.max(floor, point.y * (1 - near * 0.6));
        }
      }
      for (let i = 0; i < SEGMENTS; i++) {
        const a = points[i]!;
        const c = points[i + 1]!;
        const mesh = segments[i]!;
        const d = scratch.subVectors(c, a);
        const len = d.length();
        mesh.position.addVectors(a, c).multiplyScalar(0.5);
        mesh.scale.set(1, Math.max(0.001, len), 1);
        if (len > 1e-6) mesh.quaternion.setFromUnitVectors(up, d.divideScalar(len));
      }
    },
  };
};
