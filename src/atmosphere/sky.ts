/**
 * The sky: one big dome that travels with the camera. A gradient from
 * horizon to zenith, the sun (or moon) with its glow, a drifting cloud layer
 * and stars. The horizon colour is also the fog colour, so far hills melt
 * into the sky.
 */
import * as THREE from 'three';

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 view = modelViewMatrix * vec4(position, 0.0);
  view.w = 1.0;
  gl_Position = projectionMatrix * view;
  gl_Position.z = gl_Position.w; // always at the far plane
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uBelow;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSunDisc;
uniform float uSunGlow;
uniform vec3 uCloudLight;
uniform vec3 uCloudDark;
uniform float uCover;
uniform float uStars;
uniform float uFlash;
uniform float uDetail;
uniform vec2 uDrift;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.5 * noise(p);
  v += 0.25 * noise(p * 2.03 + 17.0);
  if (uDetail > 0.5) {
    v += 0.125 * noise(p * 4.01 + 31.0);
    v += 0.0625 * noise(p * 8.07 + 5.0);
    return v / 0.9375;
  }
  return v / 0.75;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.45));
  col = mix(col, uBelow, smoothstep(0.0, -0.3, h));

  float toSun = max(dot(dir, uSunDir), 0.0);
  // A wide warm wash round the sun, and a tight glow.
  col += uSunColor * uSunGlow * (0.22 * pow(toSun, 6.0) + 0.5 * pow(toSun, 48.0)) * smoothstep(-0.12, 0.05, h);

  if (uStars > 0.01 && h > 0.0) {
    vec2 grid = dir.xz / (0.35 + h) * 70.0;
    vec2 cell = floor(grid);
    float star = hash(cell);
    vec2 at = fract(grid) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6;
    float spark = smoothstep(0.09, 0.0, length(at)) * step(0.9, star);
    col += vec3(0.9, 0.95, 1.0) * spark * uStars * smoothstep(0.0, 0.25, h) * (0.5 + star);
  }

  float disc = smoothstep(0.9993 - 0.0006 * uSunDisc, 0.9996, toSun) * step(0.01, uSunDisc);
  vec3 sun = uSunColor * disc * 6.0;

  float cloud = 0.0;
  if (h > 0.0) {
    vec2 uv = dir.xz / (h + 0.16) * 1.15 + uDrift;
    float n = fbm(uv);
    float edge = 1.0 - uCover * 0.92;
    cloud = smoothstep(edge, edge + 0.3, n + uCover * 0.22) * smoothstep(0.0, 0.14, h);
    // Lit where thin and towards the sun, dark underneath where thick.
    float lit = clamp(1.25 - n * 1.1 + 0.35 * pow(toSun, 3.0), 0.0, 1.0);
    vec3 cloudCol = mix(uCloudDark, uCloudLight, lit) + uSunColor * uSunGlow * 0.18 * pow(toSun, 10.0);
    cloudCol += vec3(0.75, 0.8, 1.0) * uFlash * (0.35 + 0.65 * n);
    col = mix(col + sun * (1.0 - cloud), cloudCol, cloud * 0.94);
  } else {
    col += sun;
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Sky {
  readonly mesh: THREE.Mesh;
  readonly uniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uBelow: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunDisc: { value: number };
    uSunGlow: { value: number };
    uCloudLight: { value: THREE.Color };
    uCloudDark: { value: THREE.Color };
    uCover: { value: number };
    uStars: { value: number };
    uFlash: { value: number };
    uDetail: { value: number };
    uDrift: { value: THREE.Vector2 };
  };
  dispose(): void;
}

export function createSky(): Sky {
  const uniforms: Sky['uniforms'] = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uBelow: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunDisc: { value: 1 },
    uSunGlow: { value: 1 },
    uCloudLight: { value: new THREE.Color() },
    uCloudDark: { value: new THREE.Color() },
    uCover: { value: 0.3 },
    uStars: { value: 0 },
    uFlash: { value: 0 },
    uDetail: { value: 1 },
    uDrift: { value: new THREE.Vector2() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000; // after everything solid, so hidden sky pixels cost nothing
  mesh.userData.noShadow = true;
  return {
    mesh,
    uniforms,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
