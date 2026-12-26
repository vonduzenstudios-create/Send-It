/**
 * ATMOSPHERE AREA: everything between the models and the screen.
 *
 *   weather.ts        the weathers, as numbers; which one a track seed gets
 *   sky.ts            the sky dome: gradient, sun or moon, clouds, stars
 *   precipitation.ts  rain and snow
 *
 * This file owns the lights, the sun's shadow, the fog, tone mapping, the
 * bloom pass and the quality levels, and it draws the frame. No other area
 * needs to know: lights and shadows reach every mesh in the scene by
 * themselves. To keep a mesh from casting a shadow (a glow, a decal), set
 * `mesh.userData.noShadow = true`.
 *
 * Looks only. Nothing here touches physics or a run's result.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { GameContext, GraphicsQuality, WeatherKind } from '../core/contracts';
import { createRng } from '../core/rng';
import { createPrecipitation } from './precipitation';
import { createSky } from './sky';
import { WEATHERS, weatherFor } from './weather';
import type { Weather } from './weather';

export type Tier = Exclude<GraphicsQuality, 'auto'>;

interface TierSpec {
  /** The most device pixels drawn per CSS pixel. */
  pixelRatio: number;
  /** Shadow map size; 0 turns shadows off. */
  shadowMap: number;
  /** The sun's shadow reaches this far round the camera's subject (metres). */
  shadowReach: number;
  /** Bloom and multisampled HDR. */
  post: boolean;
  /** Share of the rain and snow drawn. */
  drops: number;
  /** Fine cloud detail. */
  cloudDetail: boolean;
}

export const TIERS: Record<Tier, TierSpec> = {
  low: { pixelRatio: 1.25, shadowMap: 0, shadowReach: 0, post: false, drops: 0.35, cloudDetail: false },
  medium: { pixelRatio: 1.75, shadowMap: 1024, shadowReach: 30, post: false, drops: 0.65, cloudDetail: true },
  high: { pixelRatio: 2, shadowMap: 2048, shadowReach: 46, post: true, drops: 1, cloudDetail: true },
};
const ORDER: Tier[] = ['low', 'medium', 'high'];

/** Auto quality: below this many frames a second for two checks running, step down a level. */
const AUTO_MIN_FPS = 42;
/** Far below this, one check is enough: the phone is clearly struggling. */
const AUTO_CRAWL_FPS = 28;
const AUTO_WINDOW = 1.5;
/** Leave new shaders and a freshly built track time to settle before judging. */
const AUTO_GRACE = 2.5;
/** The level auto quality settled on, kept per device so a slow phone starts there next time. */
const AUTO_KEY = 'send-it:auto-tier';

const DEG = Math.PI / 180;
const SKY_RADIUS = 480;
const SHADOW_DEPTH = 120;

export interface Atmosphere {
  update(dt: number): void;
  /** Draws the frame. */
  render(): void;
  readonly weather: Weather;
  readonly tier: Tier;
}

function rememberedTier(): Tier | null {
  try {
    const saved = localStorage.getItem(AUTO_KEY);
    return saved === 'low' || saved === 'medium' || saved === 'high' ? saved : null;
  } catch {
    return null;
  }
}

function rememberTier(tier: Tier | null): void {
  try {
    if (tier) localStorage.setItem(AUTO_KEY, tier);
    else localStorage.removeItem(AUTO_KEY);
  } catch {
    // Private mode: auto just finds its level again next visit.
  }
}

/**
 * A phone that is likely to struggle, where the browser says how much memory
 * it has (Android Chrome). Safari doesn't say, and its core count is rounded
 * for privacy, so iPhones rely on the frame-rate check instead.
 */
function weakPhone(): boolean {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return memory !== undefined && memory <= 3;
}

function startingTier(): Tier {
  const remembered = rememberedTier();
  if (remembered) return remembered;
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (!phone) return 'high';
  return weakPhone() ? 'low' : 'medium';
}

/** `?weather=storm` in the address forces a weather everywhere, for looking at one. */
function forcedWeather(): WeatherKind | null {
  if (typeof location === 'undefined') return null;
  const wanted = new URLSearchParams(location.search).get('weather');
  return wanted && wanted in WEATHERS ? (wanted as WeatherKind) : null;
}

export function createAtmosphere(ctx: GameContext): Atmosphere {
  const { scene, camera, renderer, bus } = ctx;
  const forced = forcedWeather();

  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // ---------------------------------------------------------------- lights
  const ambient = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.12;
  scene.add(ambient, sun, sun.target);

  const fog = new THREE.Fog(0xffffff, 80, 320);
  scene.fog = fog;
  const background = new THREE.Color();
  scene.background = background;

  const sky = createSky();
  sky.mesh.scale.setScalar(SKY_RADIUS);
  scene.add(sky.mesh);

  const precipitation = createPrecipitation();
  scene.add(precipitation.object);

  // A soft darkening of the corners, between the 3D view and the UI. Free: the browser composites it.
  const vignette = document.createElement('div');
  vignette.id = 'atmosphere-vignette';
  vignette.style.cssText =
    'position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 85% 75% at 50% 46%,transparent 58%,rgba(8,10,22,0.55) 140%);';
  ctx.uiRoot.parentElement?.insertBefore(vignette, ctx.uiRoot);

  // ---------------------------------------------------------------- weather
  let weather: Weather = WEATHERS[forced ?? 'clear'];
  const sunDir = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  let drift = 0;

  let flash = 0;
  let nextStrike = Infinity;
  let flickers: number[] = [];
  let strikeRng = createRng(1);

  function setWeather(next: Weather): void {
    weather = forced ? { ...next, ...WEATHERS[forced], sunAzimuth: next.kind === forced ? next.sunAzimuth : WEATHERS[forced].sunAzimuth } : next;
    const w = weather;
    const el = w.sunElevation * DEG;
    const az = w.sunAzimuth * DEG;
    sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();

    sun.color.setHex(w.sunColor);
    sun.intensity = w.sunIntensity;
    ambient.color.setHex(w.ambientSky);
    ambient.groundColor.setHex(w.ambientGround);
    ambient.intensity = w.ambientIntensity;
    fog.color.setHex(w.horizon);
    fog.near = w.fogNear;
    fog.far = w.fogFar;
    background.setHex(w.horizon);
    renderer.toneMappingExposure = w.exposure;

    const u = sky.uniforms;
    u.uZenith.value.setHex(w.zenith);
    u.uHorizon.value.setHex(w.horizon);
    u.uBelow.value.setHex(w.below);
    u.uSunColor.value.setHex(w.sunColor);
    u.uSunDir.value.copy(sunDir);
    u.uSunDisc.value = w.sunDisc;
    u.uSunGlow.value = w.sunGlow;
    u.uCloudLight.value.setHex(w.cloudLight);
    u.uCloudDark.value.setHex(w.cloudDark);
    u.uCover.value = w.cloudCover;
    u.uStars.value = w.stars;
    tint.setHex(w.horizon);
    vignette.style.opacity = String(w.vignette / 0.5);

    flash = 0;
    flickers = [];
    nextStrike = w.lightning > 0 ? strikeRng.range(2, 6) : Infinity;
    applyShadows();
    bus.emit('weather:change', { kind: w.kind, name: w.name, rain: w.rain, snow: w.snow, wind: w.wind });
  }

  bus.on('run:ready', ({ trackSeed }) => {
    strikeRng = createRng(trackSeed).fork('lightning');
    // The track may say what kind of country it runs through (optional: `track.theme.id`).
    const theme = (ctx.game.run?.track as { theme?: { id?: string } } | undefined)?.theme?.id;
    setWeather(weatherFor(trackSeed, theme));
  });
  bus.on('state:change', ({ to }) => {
    // Fair weather for the menu and the build yard.
    if ((to === 'menu' || to === 'build') && weather.kind !== 'clear') setWeather(WEATHERS.clear);
  });

  // ---------------------------------------------------------------- quality
  let tier: Tier = ctx.game.settings.quality === 'auto' ? startingTier() : ctx.game.settings.quality;
  let auto = ctx.game.settings.quality === 'auto';
  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  const size = new THREE.Vector2();
  const lastSize = new THREE.Vector2(-1, -1);
  let lastRatio = -1;

  function applyShadows(): void {
    const spec = TIERS[tier];
    // No point paying for shadows nobody can see: thick cloud gives none.
    const on = spec.shadowMap > 0 && weather.sunIntensity >= 0.3;
    if (sun.castShadow !== on) sun.castShadow = on;
    if (!on) return;
    if (sun.shadow.mapSize.x !== spec.shadowMap) {
      sun.shadow.mapSize.set(spec.shadowMap, spec.shadowMap);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -spec.shadowReach;
    cam.right = cam.top = spec.shadowReach;
    cam.near = 1;
    cam.far = SHADOW_DEPTH * 2;
    cam.updateProjectionMatrix();
    sun.shadow.radius = tier === 'high' ? 2.5 : 1.5;
  }

  function applyTier(): void {
    const spec = TIERS[tier];
    const ratio = Math.min(window.devicePixelRatio || 1, spec.pixelRatio);
    if (ratio !== renderer.getPixelRatio()) {
      renderer.getSize(size);
      renderer.setPixelRatio(ratio);
      renderer.setSize(size.x, size.y, false);
    }
    sky.uniforms.uDetail.value = spec.cloudDetail ? 1 : 0;
    applyShadows();
    if (spec.post && !composer) {
      renderer.getSize(size);
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.6, 1.0);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      lastSize.set(-1, -1);
    } else if (!spec.post && composer) {
      composer.dispose();
      bloom?.dispose();
      composer = null;
      bloom = null;
    }
    grace = AUTO_GRACE;
    slowWindows = 0;
    windowTime = 0;
    windowFrames = 0;
  }

  let grace = AUTO_GRACE;
  let windowTime = 0;
  let windowFrames = 0;
  let slowWindows = 0;

  function watchFrameRate(dt: number): void {
    if (!auto || tier === 'low' || document.hidden) return;
    if (grace > 0) {
      grace -= dt;
      return;
    }
    // A long gap is a tab switch or a hitch, not the frame rate.
    if (dt > 0.25) return;
    windowTime += dt;
    windowFrames++;
    if (windowTime < AUTO_WINDOW) return;
    const fps = windowFrames / windowTime;
    windowTime = 0;
    windowFrames = 0;
    slowWindows = fps < AUTO_CRAWL_FPS ? 2 : fps < AUTO_MIN_FPS ? slowWindows + 1 : 0;
    if (slowWindows >= 2) {
      tier = ORDER[ORDER.indexOf(tier) - 1]!;
      rememberTier(tier);
      applyTier();
    }
  }

  bus.on('settings:change', ({ settings }) => {
    const wanted = settings.quality;
    if (wanted === 'auto' ? auto : !auto && wanted === tier) return;
    auto = wanted === 'auto';
    // Choosing Auto again means "try again": forget what it settled on before.
    if (auto) rememberTier(null);
    tier = wanted === 'auto' ? startingTier() : wanted;
    applyTier();
  });
  bus.on('state:change', () => {
    // Screens differ a lot in cost; don't let the build yard's frame rate judge the run, or the other way round.
    grace = Math.max(grace, 2);
    slowWindows = 0;
  });

  // ---------------------------------------------------------------- shadows on everything
  let sweep = 0;
  const seen = new WeakSet<THREE.Object3D>();
  function markShadows(): void {
    scene.traverse((object) => {
      if (seen.has(object) || !(object as THREE.Mesh).isMesh) return;
      seen.add(object);
      const mesh = object as THREE.Mesh;
      if (mesh.userData.noShadow) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const solid = materials.every((m) => m && !m.transparent && !(m as THREE.MeshBasicMaterial).isMeshBasicMaterial && !(m as THREE.ShaderMaterial).isShaderMaterial);
      if (!solid) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
  }

  // ---------------------------------------------------------------- shader warm-up
  // A phone compiles each new shader the first time it is drawn, which can
  // freeze a frame for a good part of a second. Compile everything now, while
  // the intro or the build yard is on screen, so the run itself never waits.
  let warmTimer = 0;
  function warmUp(): void {
    window.clearTimeout(warmTimer);
    // Let the other modules add their meshes (riders, the dump) first.
    warmTimer = window.setTimeout(() => {
      markShadows();
      applyShadows();
      scene.updateMatrixWorld();
      const done = (): void => {
        // Precompiling with shadows on also needs the shadow map's own programs: draw one frame now.
        renderer.render(scene, camera);
        grace = Math.max(grace, 1);
      };
      try {
        void renderer.compileAsync(scene, camera).then(done, done);
      } catch {
        done();
      }
    }, 60);
  }
  bus.on('run:ready', warmUp);
  bus.on('state:change', ({ to }) => {
    if (to === 'build' || to === 'menu') warmUp();
  });

  // ---------------------------------------------------------------- per frame
  const forward = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const WORLD_UP = new THREE.Vector3(0, 1, 0);

  function followWithShadow(): void {
    if (!sun.castShadow) {
      sun.target.position.copy(camera.position);
      sun.position.copy(camera.position).addScaledVector(sunDir, 100);
      return;
    }
    const spec = TIERS[tier];
    // Centre the shadow on what the camera is looking at: a run's vehicle, else a point in front of it.
    const subject = ctx.game.run?.vehicle.position();
    camera.getWorldDirection(forward);
    focus.copy(camera.position).addScaledVector(forward, spec.shadowReach * 0.55);
    if (subject && Math.hypot(subject.x - camera.position.x, subject.y - camera.position.y, subject.z - camera.position.z) < spec.shadowReach * 1.2) {
      focus.set(subject.x, subject.y, subject.z).addScaledVector(forward, spec.shadowReach * 0.25);
    }
    // Move in whole shadow-map texels, or shadow edges crawl as the camera travels.
    right.crossVectors(WORLD_UP, sunDir).normalize();
    up.crossVectors(sunDir, right);
    const texel = (spec.shadowReach * 2) / spec.shadowMap;
    const x = focus.dot(right);
    const y = focus.dot(up);
    focus.addScaledVector(right, Math.round(x / texel) * texel - x).addScaledVector(up, Math.round(y / texel) * texel - y);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(sunDir, SHADOW_DEPTH);
  }

  function lightning(dt: number): void {
    if (weather.lightning <= 0) return;
    nextStrike -= dt;
    if (nextStrike <= 0) {
      nextStrike = (60 / weather.lightning) * strikeRng.range(0.4, 1.7);
      // A strike is two or three quick flickers.
      flickers = [0, strikeRng.range(0.07, 0.14), strikeRng.range(0.2, 0.34)].slice(0, strikeRng.int(2, 3));
      bus.emit('weather:lightning', {});
    }
    for (let i = flickers.length - 1; i >= 0; i--) {
      flickers[i]! -= dt;
      if (flickers[i]! <= 0) {
        flash = 1;
        flickers.splice(i, 1);
      }
    }
    flash = Math.max(0, flash - dt * 7);
    ambient.intensity = weather.ambientIntensity + flash * 4;
    sky.uniforms.uFlash.value = flash;
  }

  setWeather(weather);
  applyTier();

  return {
    get weather() {
      return weather;
    },
    get tier() {
      return tier;
    },
    update(dt) {
      watchFrameRate(dt);
      sweep -= dt;
      if (sweep <= 0) {
        sweep = 0.25;
        markShadows();
      }
      drift = (drift + dt * (0.004 + Math.abs(weather.wind) * 0.003)) % 1000;
      sky.uniforms.uDrift.value.set(drift * Math.sign(weather.wind || 1), drift * 0.6);
      sky.mesh.position.copy(camera.position);
      lightning(dt);
      followWithShadow();
      precipitation.update(dt, camera, weather.rain, weather.snow, weather.wind, tint, TIERS[tier].drops);
    },
    render() {
      if (!composer) {
        renderer.render(scene, camera);
        return;
      }
      renderer.getSize(size);
      const ratio = renderer.getPixelRatio();
      if (!size.equals(lastSize) || ratio !== lastRatio) {
        lastSize.copy(size);
        lastRatio = ratio;
        composer.setPixelRatio(ratio);
        composer.setSize(size.x, size.y);
      }
      composer.render();
    },
  };
}
