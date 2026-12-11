/**
 * The pinewood-derby start: two striped pins stand in front of the vehicle's
 * nose and drop into the track when the gate is released. Looks only; the
 * vehicle is really held by `Vehicle.setHeld`.
 */
import * as THREE from 'three';
import { disposeObject } from '../core/assets';
import type { GameContext } from '../core/contracts';
import { Tweens, easeInQuad, easeOutBack } from './tween';

const PIN_HEIGHT = 1.1;

export function createStartPins(ctx: GameContext): { update(dt: number): void } {
  const tweens = new Tweens();
  let pins: THREE.Group | null = null;

  function clear(): void {
    tweens.clear();
    if (!pins) return;
    ctx.scene.remove(pins);
    disposeObject(pins);
    pins = null;
  }

  function drawPin(): THREE.Object3D {
    const pin = new THREE.Group();
    const yellow = new THREE.MeshStandardMaterial({ color: 0xffd23f, flatShading: true });
    const black = new THREE.MeshStandardMaterial({ color: 0x23262e, flatShading: true });
    const bands = 5;
    for (let i = 0; i < bands; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, PIN_HEIGHT / bands, 8), i % 2 ? black : yellow);
      band.position.y = (i + 0.5) * (PIN_HEIGHT / bands);
      pin.add(band);
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 5), new THREE.MeshStandardMaterial({ color: 0xe4572e, flatShading: true }));
    cap.position.y = PIN_HEIGHT;
    pin.add(cap);
    return pin;
  }

  ctx.bus.on('run:ready', () => {
    clear();
    const run = ctx.game.run;
    if (!run) return;
    run.vehicle.object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(run.vehicle.object);
    if (box.isEmpty()) return;
    const z = box.max.z + 0.16;
    const spread = Math.min(run.track.halfWidth - 0.4, Math.max(0.35, (box.max.x - box.min.x) * 0.28));
    pins = new THREE.Group();
    pins.name = 'start-pins';
    pins.position.set((box.min.x + box.max.x) / 2, run.track.heightAt(z), z);
    pins.rotation.x = run.track.slopeAt(z);
    for (const side of [-1, 1]) {
      // A model named here would replace the code-drawn pin.
      const pin = ctx.assets.visual(null, drawPin);
      pin.position.x = side * spread;
      pins.add(pin);
    }
    ctx.scene.add(pins);
  });
  // The rider's showcase wants nothing in front of the vehicle: the pins sink away, and rise again when it ends.
  ctx.bus.on('intro:start', () => {
    if (pins) pins.visible = false;
  });
  ctx.bus.on('intro:end', () => {
    const group = pins;
    if (!group) return;
    group.visible = true;
    tweens.add(0.35, (k) => group.children.forEach((pin) => (pin.position.y = -(PIN_HEIGHT + 0.3) * (1 - k))), { ease: easeOutBack });
  });
  ctx.bus.on('run:launch', () => {
    const group = pins;
    if (!group) return;
    tweens.add(0.16, (k) => group.children.forEach((pin) => (pin.position.y = -(PIN_HEIGHT + 0.3) * k)), { ease: easeInQuad });
  });
  ctx.bus.on('state:change', ({ to }) => {
    if (to === 'menu' || to === 'build') clear();
  });

  return { update: (dt) => tweens.update(dt) };
}
