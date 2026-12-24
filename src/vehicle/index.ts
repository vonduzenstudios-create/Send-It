/**
 * VEHICLE AREA: the parts catalogue and the physics vehicle built from it.
 *
 *   catalogue.ts  every part and its hidden stats
 *   layout.ts     where the parts sit on a vehicle
 *   vehicle.ts    the physics: suspension, tyres, air drag, tumbling
 *   visuals.ts    models or code-drawn shapes for parts and whole vehicles
 *   art/          code-drawn frames, wheels, side planks and running gear
 *   draw.ts       code-drawn junk and sticks
 */
import * as THREE from 'three';
import type { GameContext, VehicleModule } from '../core/contracts';
import { catalogue } from './catalogue';
import { layoutFor } from './layout';
import { spawnVehicle } from './vehicle';
import { addRunningGear, bodyVisual, partVisual } from './visuals';

export function createVehicleModule(ctx: GameContext): VehicleModule {
  return {
    catalogue,
    spawn: (build, at) => spawnVehicle(ctx, build, at),
    createPartPreview: (id) => partVisual(ctx.assets, id),
    createBuildPreview(parts) {
      const layout = layoutFor(parts);
      if (!layout) return new THREE.Group();
      const group = bodyVisual(ctx.assets, layout, parts.attachments);
      addRunningGear(ctx.assets, group, layout);
      return group;
    },
  };
}
