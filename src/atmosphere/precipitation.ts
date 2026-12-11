/**
 * Rain and snow: one draw call of little camera-facing quads that live in a
 * box round the camera. All the motion is in the vertex shader (fall, wind,
 * wrap-around), so it costs the CPU nothing however fast the vehicle goes.
 */
import * as THREE from 'three';
import { createRng } from '../core/rng';

const BOX = new THREE.Vector3(36, 26, 36);
export const MAX_DROPS = 2600;

const VERTEX = /* glsl */ `
attribute vec3 aSeed;
uniform vec3 uBox;
uniform vec3 uCentre;
uniform vec3 uFall;     // m/s
uniform float uTime;
uniform float uStreak;  // seconds of motion a drop is smeared over (rain)
uniform float uWidth;   // metres
uniform float uRound;   // metres; above 0 the quad is a round flake (snow)
uniform float uSway;
varying vec2 vUv;
varying float vFade;

void main() {
  vUv = uv;
  vec3 speed = uFall * (0.8 + 0.4 * aSeed.y);
  vec3 p = aSeed * uBox + speed * uTime;
  p.x += sin(uTime * (0.7 + aSeed.z) + aSeed.x * 40.0) * uSway;
  p.z += cos(uTime * (0.5 + aSeed.x) + aSeed.z * 40.0) * uSway;
  p = mod(p - uCentre, uBox) - 0.5 * uBox;
  // Thin out towards the sides of the box so it has no visible wall.
  vFade = smoothstep(0.5, 0.36, max(abs(p.x) / uBox.x, abs(p.z) / uBox.z)) * smoothstep(0.5, 0.42, abs(p.y) / uBox.y);
  p += uCentre;

  vec4 a = viewMatrix * vec4(p, 1.0);
  vec4 b = viewMatrix * vec4(p - speed * uStreak, 1.0);
  vec2 along = b.xy - a.xy;
  float len = length(along);
  vec2 dir = len > 1e-4 ? along / len : vec2(0.0, 1.0);
  vec2 side = vec2(-dir.y, dir.x);
  vec4 pos = mix(a, b, uv.y);
  pos.xy += dir * (uv.y - 0.5) * uRound + side * (uv.x - 0.5) * max(uWidth, uRound);
  gl_Position = projectionMatrix * pos;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uRound;
varying vec2 vUv;
varying float vFade;
void main() {
  float shape = uRound > 0.0
    ? smoothstep(0.5, 0.25, length(vUv - 0.5))
    : (1.0 - abs(vUv.x - 0.5) * 2.0) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
  gl_FragColor = vec4(uColor, shape * vFade * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Precipitation {
  readonly object: THREE.Mesh;
  /** `rain` and `snow` are 0..1; `budget` scales the number of drops for the quality level. */
  update(dt: number, camera: THREE.Camera, rain: number, snow: number, wind: number, tint: THREE.Color, budget: number): void;
  dispose(): void;
}

export function createPrecipitation(): Precipitation {
  const rng = createRng('precipitation');
  const quad = new THREE.PlaneGeometry(1, 1);
  quad.translate(0.5, 0.5, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('uv', quad.getAttribute('uv'));
  const seeds = new Float32Array(MAX_DROPS * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng.next();
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
  geometry.instanceCount = 0;

  const uniforms = {
    uBox: { value: BOX.clone() },
    uCentre: { value: new THREE.Vector3() },
    uFall: { value: new THREE.Vector3(0, -20, 0) },
    uTime: { value: 0 },
    uStreak: { value: 0.03 },
    uWidth: { value: 0.02 },
    uRound: { value: 0 },
    uSway: { value: 0 },
    uColor: { value: new THREE.Color(0xffffff) },
    uOpacity: { value: 0.5 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const object = new THREE.Mesh(geometry, material);
  object.name = 'precipitation';
  object.frustumCulled = false;
  object.renderOrder = 900;
  object.userData.noShadow = true;
  object.visible = false;

  const forward = new THREE.Vector3();
  const white = new THREE.Color(0xffffff);

  return {
    object,
    update(dt, camera, rain, snow, wind, tint, budget) {
      const amount = Math.max(rain, snow);
      object.visible = amount > 0.02;
      if (!object.visible) return;
      const snowing = snow > rain;
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 3600;
      // Keep the box ahead of the camera, where the drops can be seen.
      camera.getWorldDirection(forward);
      uniforms.uCentre.value.copy(camera.position).addScaledVector(forward, BOX.z * 0.36);
      if (snowing) {
        uniforms.uFall.value.set(wind * 0.9, -1.7, 0.3);
        uniforms.uStreak.value = 0;
        uniforms.uWidth.value = 0;
        uniforms.uRound.value = 0.06;
        uniforms.uSway.value = 0.35;
        uniforms.uColor.value.copy(white).lerp(tint, 0.15);
        uniforms.uOpacity.value = 0.9;
      } else {
        uniforms.uFall.value.set(wind * 1.1, -19, 0.5);
        uniforms.uStreak.value = 0.045;
        uniforms.uWidth.value = 0.022;
        uniforms.uRound.value = 0;
        uniforms.uSway.value = 0;
        uniforms.uColor.value.copy(white).lerp(tint, 0.35);
        uniforms.uOpacity.value = 0.42;
      }
      geometry.instanceCount = Math.round(MAX_DROPS * amount * budget * (snowing ? 0.9 : 1));
    },
    dispose() {
      geometry.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}
