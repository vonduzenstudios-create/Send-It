/**
 * VEHICLE AREA: parts catalogue and assembling a physics vehicle from a build.
 *
 * PLACEHOLDER implementation: a box on four wheels held by plain hinge
 * joints, with no suspension. The axle only sets how far out the wheels sit
 * and how freely they spin. It exists to prove the loop and to show how the
 * contract is met. Looks come from `ctx.assets.visual`, so each part is either
 * a model from public/models or code-drawn, without the physics caring.
 * Replace the insides freely; keep `createVehicleModule` and
 * the `Vehicle` / `VehicleModule` contracts.
 *
 * Breakable vehicles (for the later durability minigame) are not built, but
 * the shape allows it: a vehicle is a set of bodies held by joints, and
 * `Vehicle.bodies` already exposes all of them.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { disposeObject } from '../core/assets';
import { wheelAt } from '../core/build';
import type { Assets } from '../core/assets';
import type { Attachment, BodyTag, GameContext, PartId, SpawnPoint, Vec3, Vehicle, VehicleBuild, VehicleModule } from '../core/contracts';
import type { Unsubscribe } from '../core/events';
import { axleStats, catalogue, frameStats, junkStats, seatStats, wheelStats } from './catalogue';
import type { AxleStats, FrameStats, PartModel, SeatStats, WheelStats } from './catalogue';

const WHEEL_AXIS = { x: 1, y: 0, z: 0 };
/** Rapier cylinders stand along Y; wheels spin around X. */
const CYLINDER_TO_X = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
/** Quadratic air drag, so nothing accelerates forever. */
const AIR_DRAG = 0.02;

const flat = (color: number): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });

/**
 * A box-shaped part: the model if the catalogue names one, otherwise (or
 * until it loads) a flat-coloured box of the same size.
 */
function boxVisual(assets: Assets, half: readonly [number, number, number], color: number, model?: PartModel): THREE.Group {
  const size: [number, number, number] = [half[0] * 2, half[1] * 2, half[2] * 2];
  return assets.visual(model?.name ?? null, () => new THREE.Mesh(new THREE.BoxGeometry(...size), flat(color)), {
    size,
    rotation: model?.rotation,
  });
}

function wheelVisual(assets: Assets, wheel: WheelStats): THREE.Group {
  return assets.visual(wheel.model?.name ?? null, () => new THREE.Mesh(wheelGeometryFor(wheel), flat(wheel.color)), {
    size: [wheel.width, wheel.radius * 2, wheel.radius * 2],
    rotation: wheel.model?.rotation,
  });
}

/** Frame box, seat and glued junk, in frame-local space. Shared by the live vehicle and the preview. */
function buildChassisVisual(assets: Assets, frame: FrameStats, seat: SeatStats | undefined, attachments: readonly Attachment[]): THREE.Group {
  const [, hy, hz] = frame.half;
  const group = new THREE.Group();
  const frameVisual = boxVisual(assets, frame.half, frame.color, frame.model);
  frameVisual.name = 'frame';
  group.add(frameVisual);
  if (seat) {
    const seatMesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), flat(seat.color));
    seatMesh.position.set(0, hy + 0.2, -hz * 0.3);
    group.add(seatMesh);
  }
  for (const attachment of attachments) {
    const junk = junkStats(attachment.part);
    if (!junk) continue;
    const mesh = boxVisual(assets, junk.half, junk.color, junk.model);
    mesh.position.fromArray(attachment.position);
    mesh.quaternion.fromArray(attachment.rotation).normalize();
    group.add(mesh);
  }
  return group;
}

/** Wheel positions in WheelSet order: front -X, front +X, rear -X, rear +X. `wheels` holds one entry per corner. */
const wheelOffsets = (frame: FrameStats, axle: AxleStats, wheels: readonly WheelStats[]): THREE.Vector3[] =>
  [1, -1].flatMap((sz, row) =>
    [-1, 1].map((sx, column) => {
      const wheel = wheels[row * 2 + column] as WheelStats;
      return new THREE.Vector3(sx * (frame.half[0] + wheel.width / 2 + axle.reach), -frame.half[1], sz * frame.half[2] * 0.75);
    }),
  );

/** The two axles as bars across the underside of the frame, in frame-local space. */
function axleVisuals(assets: Assets, frame: FrameStats, axle: AxleStats, wheel: WheelStats): THREE.Object3D[] {
  const length = (frame.half[0] + wheel.width + axle.reach) * 2;
  return [-1, 1].map((sz) => {
    const bar = assets.visual(
      axle.model?.name ?? null,
      () => new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, length, 6).applyQuaternion(CYLINDER_TO_X), flat(axle.color)),
      { size: [length, 0.08, 0.08], rotation: axle.model?.rotation },
    );
    bar.position.set(0, -frame.half[1], sz * frame.half[2] * 0.75);
    return bar;
  });
}

const wheelGeometryFor = (wheel: WheelStats): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(wheel.radius, wheel.radius, wheel.width, 10).applyQuaternion(CYLINDER_TO_X);

function spawnVehicle(ctx: GameContext, build: VehicleBuild, at: SpawnPoint): Vehicle {
  const frame = frameStats(build.frame);
  const axle = axleStats(build.axle);
  const corners = ([0, 1, 2, 3] as const).map((corner) => wheelStats(wheelAt(build, corner)));
  if (corners.includes(undefined)) throw new Error(`Unknown wheels in build: ${build.wheelSet?.join(', ') ?? build.wheels}`);
  const cornerWheels = corners as WheelStats[];
  // The biggest wheel sets the ride height and the axle length.
  const wheel = cornerWheels.reduce((a, b) => (b.radius > a.radius ? b : a));
  if (!frame || !axle || !wheel) throw new Error(`Unknown parts in build: ${build.frame}, ${build.axle}, ${build.wheels}`);
  const seat = build.seat ? seatStats(build.seat) : undefined;
  const { world } = ctx.physics;
  const [hx, hy, hz] = frame.half;

  // Sit on the slope: tilt by the pitch, lift along the surface normal.
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), at.pitch);
  const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt);
  const centre = new THREE.Vector3(at.position.x, at.position.y, at.position.z).addScaledVector(normal, wheel.radius + hy + 0.03);

  const root = new THREE.Group();
  root.name = 'vehicle';
  const bodies: RAPIER.RigidBody[] = [];
  const visuals: Array<{ body: RAPIER.RigidBody; mesh: THREE.Object3D }> = [];
  const colliders: RAPIER.Collider[] = [];
  const unsubscribes: Unsubscribe[] = [];

  // --- chassis
  const chassis = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(centre.x, centre.y, centre.z).setRotation(tilt).setCcdEnabled(true),
  );
  const chassisCollider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setMass(frame.mass + axle.mass * 2 + (seat?.mass ?? 0))
      .setFriction(0.6)
      .setRestitution(0.2)
      .setContactForceEventThreshold(frame.mass * 30),
    chassis,
  );
  colliders.push(chassisCollider);
  // Glued junk: extra colliders on the chassis body, so their mass shifts the balance.
  for (const attachment of build.attachments) {
    const junk = junkStats(attachment.part);
    if (!junk) continue;
    const [px, py, pz] = attachment.position;
    const q = new THREE.Quaternion().fromArray(attachment.rotation).normalize();
    colliders.push(
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(junk.half[0], junk.half[1], junk.half[2])
          .setTranslation(px, py, pz)
          .setRotation(q)
          .setMass(junk.mass)
          .setFriction(0.6)
          .setRestitution(0.2),
        chassis,
      ),
    );
  }
  const chassisMesh = buildChassisVisual(ctx.assets, frame, seat, build.attachments);
  chassisMesh.add(...axleVisuals(ctx.assets, frame, axle, wheel));
  root.add(chassisMesh);
  bodies.push(chassis);
  visuals.push({ body: chassis, mesh: chassisMesh });

  // --- four wheels on hinges
  {
    for (const [corner, local] of wheelOffsets(frame, axle, cornerWheels).entries()) {
      const wheel = cornerWheels[corner] as WheelStats;
      const worldPos = local.clone().applyQuaternion(tilt).add(centre);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(worldPos.x, worldPos.y, worldPos.z)
          .setRotation(tilt)
          .setAngularDamping(axle.drag)
          .setCcdEnabled(true),
      );
      colliders.push(
        world.createCollider(
          RAPIER.ColliderDesc.cylinder(wheel.width / 2, wheel.radius)
            .setRotation(CYLINDER_TO_X)
            .setMass(wheel.mass)
            .setFriction(wheel.friction)
            .setRestitution(wheel.bounce),
          body,
        ),
      );
      const joint = world.createImpulseJoint(
        RAPIER.JointData.revolute({ x: local.x, y: local.y, z: local.z }, { x: 0, y: 0, z: 0 }, WHEEL_AXIS),
        chassis,
        body,
        true,
      );
      joint.setContactsEnabled(false);
      const mesh = wheelVisual(ctx.assets, wheel);
      root.add(mesh);
      bodies.push(body);
      visuals.push({ body, mesh });
    }
  }
  ctx.scene.add(root);

  const own = new Set(colliders.map((c) => c.handle));
  let airborne = false;
  let airTime = 0;
  let held = false;

  const touchingSomething = (): boolean => {
    let touching = false;
    for (const collider of colliders) {
      world.contactPairsWith(collider, (other) => {
        if (touching || own.has(other.handle)) return;
        world.contactPair(collider, other, (manifold) => {
          if (manifold.numContacts() > 0) touching = true;
        });
      });
      if (touching) break;
    }
    return touching;
  };

  const vehicle: Vehicle = {
    build,
    object: root,
    chassis,
    bodies,
    position: () => {
      const t = chassis.translation();
      return { x: t.x, y: t.y, z: t.z };
    },
    velocity: () => {
      const v = chassis.linvel();
      return { x: v.x, y: v.y, z: v.z };
    },
    speed: () => {
      const v = chassis.linvel();
      return Math.hypot(v.x, v.y, v.z);
    },
    isAirborne: () => airborne,
    setHeld(value) {
      held = value;
      chassis.setBodyType(value ? RAPIER.RigidBodyType.Fixed : RAPIER.RigidBodyType.Dynamic, true);
    },
    applyImpulse(impulse: Vec3) {
      if (!held) chassis.applyImpulse(impulse, true);
    },
    applyTorqueImpulse(impulse: Vec3) {
      if (!held) chassis.applyTorqueImpulse(impulse, true);
    },
    fixedUpdate(dt) {
      if (held) return;
      const v = chassis.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      if (speed > 0.01) {
        const k = -AIR_DRAG * speed * chassis.mass() * dt;
        chassis.applyImpulse({ x: v.x * k, y: v.y * k, z: v.z * k }, false);
      }
      const nowAirborne = !touchingSomething();
      if (nowAirborne) airTime += dt;
      if (nowAirborne !== airborne) {
        airborne = nowAirborne;
        if (airborne) ctx.bus.emit('vehicle:airborne', { position: vehicle.position() });
        else ctx.bus.emit('vehicle:landed', { position: vehicle.position(), airTime });
        if (!airborne) airTime = 0;
      }
    },
    update() {
      for (const { body, mesh } of visuals) {
        const t = body.translation();
        const r = body.rotation();
        mesh.position.set(t.x, t.y, t.z);
        mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }
    },
    dispose() {
      for (const off of unsubscribes) off();
      for (const body of bodies) world.removeRigidBody(body); // also removes its colliders and joints
      ctx.scene.remove(root);
      disposeObject(root);
    },
  };

  const tag: BodyTag = { kind: 'vehicle', vehicle };
  for (const body of bodies) body.userData = tag;

  unsubscribes.push(
    ctx.physics.onContactForce(chassisCollider, (_other, force) => {
      const strength = Math.min(1, force / (chassis.mass() * 400));
      ctx.bus.emit('vehicle:impact', { strength, position: vehicle.position() });
    }),
  );

  vehicle.update(0);
  return vehicle;
}

function createPartPreview(assets: Assets, id: PartId): THREE.Object3D {
  const frame = frameStats(id);
  if (frame) return boxVisual(assets, frame.half, frame.color, frame.model);
  const wheel = wheelStats(id);
  if (wheel) return wheelVisual(assets, wheel);
  const junk = junkStats(id);
  if (junk) return boxVisual(assets, junk.half, junk.color, junk.model);
  return new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), flat(seatStats(id)?.color ?? 0xff00ff));
}

function createBuildPreview(assets: Assets, parts: Parameters<VehicleModule['createBuildPreview']>[0]): THREE.Object3D {
  const frame = frameStats(parts.frame);
  if (!frame) return new THREE.Group();
  const group = buildChassisVisual(assets, frame, parts.seat ? seatStats(parts.seat) : undefined, parts.attachments);
  const axle = parts.axle ? axleStats(parts.axle) : undefined;
  const corners = ([0, 1, 2, 3] as const).map((corner) => {
    const id = parts.wheelSet?.[corner] ?? parts.wheels;
    return id ? wheelStats(id) : undefined;
  });
  if (axle && !corners.includes(undefined)) {
    const cornerWheels = corners as WheelStats[];
    group.add(...axleVisuals(assets, frame, axle, cornerWheels.reduce((a, b) => (b.radius > a.radius ? b : a))));
    for (const [corner, offset] of wheelOffsets(frame, axle, cornerWheels).entries()) {
      const mesh = wheelVisual(assets, cornerWheels[corner] as WheelStats);
      mesh.position.copy(offset);
      group.add(mesh);
    }
  }
  return group;
}

export function createVehicleModule(ctx: GameContext): VehicleModule {
  return {
    catalogue,
    spawn: (build, at) => spawnVehicle(ctx, build, at),
    createPartPreview: (id) => createPartPreview(ctx.assets, id),
    createBuildPreview: (parts) => createBuildPreview(ctx.assets, parts),
  };
}
