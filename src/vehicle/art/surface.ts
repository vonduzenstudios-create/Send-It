/**
 * The one material every code-drawn vehicle part shares. It is a standard
 * three.js material with three extras, all fed by vertex attributes so a whole
 * part, whatever it is made of, stays a single mesh and a single draw call:
 *
 *  - `finish` (roughness, gloss, metal, grain): glossy things mirror the sky
 *    and ground colours of the scene's hemisphere light, so chrome, enamel and
 *    varnish read as such in every weather without an environment map.
 *  - `grainAt`: a point in the grain's own space, long along the fibres. Drives
 *    streaks for wood, straw, cloth and brushed metal. It fades out before it
 *    gets fine enough to shimmer.
 */
import * as THREE from 'three';

const VERTEX_HEAD = /* glsl */ `
attribute vec4 finish;
attribute vec3 grainAt;
varying vec4 vFinish;
varying vec3 vGrainAt;
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec4 vFinish;
varying vec3 vGrainAt;
float grainHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float grainNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(grainHash(i), grainHash(i + vec3(1, 0, 0)), f.x), mix(grainHash(i + vec3(0, 1, 0)), grainHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(grainHash(i + vec3(0, 0, 1)), grainHash(i + vec3(1, 0, 1)), f.x), mix(grainHash(i + vec3(0, 1, 1)), grainHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`;

const GRAIN = /* glsl */ `
#include <color_fragment>
if (vFinish.w > 0.0) {
  vec3 wide = fwidth(vGrainAt);
  float blur = max(wide.x, max(wide.y, wide.z));
  float broad = (grainNoise(vGrainAt * 0.35) - 0.5) * (1.0 - smoothstep(0.8, 2.4, blur));
  float fine = (grainNoise(vGrainAt) - 0.5) * (1.0 - smoothstep(0.35, 0.9, blur));
  diffuseColor.rgb *= 1.0 + vFinish.w * (1.3 * broad + 0.9 * fine);
}
vec3 partColor = diffuseColor.rgb;
// Bright metal is mostly reflection: less of its own colour shows.
diffuseColor.rgb *= 1.0 - 0.6 * vFinish.y * vFinish.z;
`;

const REFLECTION = /* glsl */ `
#include <lights_fragment_end>
#if NUM_HEMI_LIGHTS > 0
{
  vec3 mirrored = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
  // A soft horizon, brightest just above it, the way a real sky is.
  float up = smoothstep(-0.12, 0.2, mirrored.y);
  float glow = 1.0 + 0.5 * exp(-8.0 * abs(mirrored.y - 0.22));
  vec3 surroundings = mix(hemisphereLights[0].groundColor * 0.45, hemisphereLights[0].skyColor * glow, up);
  float rim = pow(1.0 - saturate(dot(normal, geometryViewDir)), 4.0);
  float strength = vFinish.y * mix(0.22 + 0.78 * rim, 1.0, vFinish.z);
  reflectedLight.indirectSpecular += surroundings * strength * mix(vec3(1.0), partColor, vFinish.z) * 0.5;
}
#endif
`;

function createSurface(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  material.name = 'vehicle-art';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;\nvGrainAt = grainAt;');
    shader.fragmentShader =
      FRAGMENT_HEAD +
      shader.fragmentShader
        .replace('#include <color_fragment>', GRAIN)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;')
        .replace('#include <lights_fragment_end>', REFLECTION);
  };
  material.customProgramCacheKey = () => 'vehicle-art';
  return material;
}

/** Shared by every part, so the renderer never switches material between them. Never dispose it. */
export const SURFACE = createSurface();
