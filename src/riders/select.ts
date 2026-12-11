/**
 * The character select screen, between the menu and the build: the
 * characters stand on a turntable one at a time, posing, with a punny name
 * and a tagline. Swipe, the arrows or the name chips change who is up; LET'S
 * ROLL saves the pick (`settings.rider`) and starts the build.
 *
 * It has its own little renderer, alive only while the screen is open, so it
 * never touches the game's scene or camera.
 */
import * as THREE from 'three';
import type { GameContext } from '../core/contracts';
import { loadClips, loadRider } from './cast';
import { Actor } from './intro';
import type { Rider } from './rider';
import { characterById, RANDOM_CARD, RANDOM_RIDER, ROSTER } from './roster';
import './select.css';

/** Turntable spin, radians a second. */
const SPIN = 0.55;
/** How long Pot Luck shows each face before shuffling to the next, in seconds. */
const SHUFFLE_EVERY = 0.7;
/** Pixels of sideways swipe that change the character. */
const SWIPE = 40;
const TABLE_TOP = 0.14;

interface Performer {
  rider: Rider;
  actor: Actor | null;
}

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

export function createCharacterSelect(ctx: GameContext, characters: readonly string[]): { dispose(): void } {
  const { bus, game } = ctx;
  // Pot Luck first, then everyone in roster order.
  const cast = ROSTER.filter((character) => characters.includes(character.id));
  const choices = [RANDOM_RIDER, ...cast.map((character) => character.id)];

  const root = document.createElement('div');
  root.className = 'ui pick';
  root.innerHTML = `
    <div class="pick-top">
      <button class="icon-btn pick-back" data-pick="back" aria-label="Back to the menu">‹</button>
      <h2>WHO'S RIDING?</h2>
      <span class="pick-count" data-count></span>
    </div>
    <div class="pick-stage">
      <canvas class="pick-view" data-view></canvas>
      <button class="pick-arrow pick-prev" data-pick="prev" aria-label="Previous rider">‹</button>
      <button class="pick-arrow pick-next" data-pick="next" aria-label="Next rider">›</button>
      <div class="pick-mystery" data-mystery>?</div>
      <div class="pick-plate">
        <b class="pick-name" data-name></b>
        <p class="pick-tagline" data-tagline></p>
      </div>
    </div>
    <div class="pick-chips" data-chips>${choices
      .map((id, i) => {
        const character = characterById(id);
        const swatch = character ? hex(character.paint.Suit ?? character.paint.Red ?? (character.model === 'punk' ? 0xb0202c : 0x1d2433)) : '';
        const label = character ? (character.name.split(' ')[0] ?? character.name) : '?';
        return `<button class="pick-chip${character ? '' : ' pick-chip-random'}" data-pick="chip" data-index="${i}" aria-label="${escapeHtml(character?.name ?? RANDOM_CARD.name)}">${
          character ? `<i style="background:${swatch}"></i>` : ''
        }${escapeHtml(label)}</button>`;
      })
      .join('')}</div>
    <button class="btn btn-go btn-huge pick-go" data-pick="go">LET'S ROLL!</button>`;
  ctx.uiRoot.append(root);

  const $ = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const canvas = $<HTMLCanvasElement>('[data-view]');
  const nameEl = $('[data-name]');
  const taglineEl = $('[data-tagline]');
  const mystery = $('[data-mystery]');
  const count = $('[data-count]');
  const chips = [...root.querySelectorAll<HTMLElement>('.pick-chip')];

  // ------------------------------------------------------------ the 3D turntable
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xfff6e0, 0x6a5a8c, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2.5, 4, 3.5);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 1.2);
  rim.position.set(-3, 2, -3);
  scene.add(rim);

  const table = new THREE.Group();
  const flat = (color: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.82, TABLE_TOP, 28), flat(0x1b2030));
  base.position.y = TABLE_TOP / 2;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.02, 28), flat(0xffd23f));
  top.position.y = TABLE_TOP;
  // Stripes on the top so it reads as turning.
  for (let i = 0; i < 4; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 1.4), flat(0xff7a1a));
    stripe.position.y = TABLE_TOP + 0.012;
    stripe.rotation.y = (i / 4) * Math.PI;
    table.add(stripe);
  }
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = TABLE_TOP + 0.02;
  table.add(base, top, shadow);
  scene.add(table);

  const silhouette = new THREE.MeshBasicMaterial({ color: 0x2a2140 });
  let renderer: THREE.WebGLRenderer | null = null;
  let frame = 0;
  let last = 0;
  let open = false;

  // ------------------------------------------------------------ the people
  const performers = new Map<string, Promise<Performer | null>>();
  const performer = (id: string): Promise<Performer | null> => {
    let pending = performers.get(id);
    if (!pending) {
      const character = characterById(id);
      pending = character
        ? Promise.all([loadRider(character), loadClips()]).then(([rider, clips]) => {
            if (!rider) return null;
            const actor = clips.length ? new Actor(rider, clips) : null;
            rider.group.visible = true;
            if (!actor?.complete) rider.rig.reset();
            return { rider, actor: actor?.complete ? actor : null };
          })
        : Promise.resolve(null);
      performers.set(id, pending);
    }
    return pending;
  };

  let index = 0;
  /** Who stands on the table now (for Pot Luck, whoever the shuffle is on). */
  let showing: Performer | null = null;
  let showingId = '';
  let shuffle = 0;
  let shuffleAt = 0;
  let yaw = 0.5;
  let clock = 0;
  let waveFor = 0;

  const stand = (id: string, wave: boolean): void => {
    showingId = id;
    void performer(id).then((next) => {
      if (showingId !== id || !next) return;
      if (showing) scene.remove(showing.rider.group);
      showing = next;
      scene.add(next.rider.group);
      if (next.actor) {
        next.actor.reset();
        next.actor.snap(wave ? 0 : 1);
        next.actor.play(wave ? 'Wave' : 'Idle', { fade: 0, once: wave });
        waveFor = wave ? 1.6 : 0;
      }
    });
  };

  const choose = (next: number, wave = true): void => {
    index = (next + choices.length) % choices.length;
    const id = choices[index]!;
    const character = characterById(id);
    nameEl.textContent = character?.name ?? RANDOM_CARD.name;
    taglineEl.textContent = character?.tagline ?? RANDOM_CARD.tagline;
    nameEl.classList.remove('is-new');
    void nameEl.offsetWidth; // restart the pop
    nameEl.classList.add('is-new');
    mystery.classList.toggle('is-on', !character);
    root.classList.toggle('is-random', !character);
    count.textContent = `${index + 1}/${choices.length}`;
    chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(i === index)));
    chips[index]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    if (character) stand(id, wave);
    else {
      shuffle = Math.floor(Math.random() * cast.length);
      shuffleAt = 0;
      stand(cast[shuffle]!.id, false);
    }
    // Warm up the neighbours so swiping on is instant.
    for (const near of [index - 1, index + 1]) {
      const nearId = choices[(near + choices.length) % choices.length]!;
      if (nearId !== RANDOM_RIDER) void performer(nearId);
    }
  };

  const fit = (): void => {
    if (!renderer) return;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Fit 2 m tall and 1.8 m wide (the table), whichever is tighter.
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(2 / 2 / tan, 1.8 / 2 / (tan * camera.aspect));
    camera.position.set(0, 1.05 + distance * 0.12, distance);
    camera.lookAt(0, 0.78, 0);
    camera.updateProjectionMatrix();
  };

  const _feet = new THREE.Vector3(0, TABLE_TOP + 0.01, 0);
  const tick = (now: number): void => {
    if (!open || !renderer) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    clock += dt;
    yaw += SPIN * dt;
    table.rotation.y = yaw;

    if (choices[index] === RANDOM_RIDER && cast.length > 1) {
      shuffleAt += dt;
      if (shuffleAt >= SHUFFLE_EVERY) {
        shuffleAt = 0;
        shuffle = (shuffle + 1 + Math.floor(Math.random() * (cast.length - 1))) % cast.length;
        stand(cast[shuffle]!.id, false);
      }
    }

    if (showing) {
      const { rider, actor } = showing;
      if (actor) {
        if (waveFor > 0) {
          waveFor -= dt;
          if (waveFor <= 0) actor.play('Idle', { fade: 0.4 });
        }
        actor.pose(dt, _feet, yaw, { pride: waveFor > 0 ? 0 : 1, look: camera.position }, clock);
      } else {
        rider.group.matrix.identity();
        rider.body.position.copy(_feet);
        rider.body.rotation.y = yaw;
        rider.group.updateMatrixWorld(true);
      }
    }
    if (choices[index] === RANDOM_RIDER && showing) {
      // Pot Luck shows only a shadowy shape, shuffling: the table as usual, then the rider in one flat colour.
      const body = showing.rider.group;
      body.visible = false;
      renderer.render(scene, camera);
      body.visible = true;
      table.visible = false;
      scene.overrideMaterial = silhouette;
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = true;
      scene.overrideMaterial = null;
      table.visible = true;
    } else renderer.render(scene, camera);
  };

  const resize = (): void => fit();

  const show = (): void => {
    if (open) return;
    open = true;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.setClearColor(0x000000, 0);
    root.classList.add('is-on');
    fit();
    const saved = choices.indexOf(game.settings.rider);
    choose(saved >= 0 ? saved : 0, true);
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKey);
    last = 0;
    frame = requestAnimationFrame(tick);
  };

  const hide = (): void => {
    if (!open) return;
    open = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKey);
    root.classList.remove('is-on');
    if (showing) scene.remove(showing.rider.group);
    showing = null;
    showingId = '';
    // Give the GPU context back: the game needs it more than a hidden screen does.
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = null;
  };

  const go = (): void => {
    game.updateSettings({ rider: choices[index]! });
    hide();
    game.startBuild();
  };

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowLeft') choose(index - 1);
    else if (event.key === 'ArrowRight') choose(index + 1);
    else if (event.key === 'Enter' || event.key === ' ') go();
    else if (event.key === 'Escape') hide();
    else return;
    event.preventDefault();
  };

  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-pick]');
    if (!button) return;
    bus.emit('ui:click', {});
    switch (button.dataset.pick) {
      case 'back':
        hide();
        break;
      case 'prev':
        choose(index - 1);
        break;
      case 'next':
        choose(index + 1);
        break;
      case 'chip':
        choose(Number(button.dataset.index));
        break;
      case 'go':
        go();
        break;
    }
  });

  // Swipe across the turntable for the next or previous rider.
  let downX: number | null = null;
  canvas.addEventListener('pointerdown', (event) => {
    downX = event.clientX;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (downX === null) return;
    const dx = event.clientX - downX;
    downX = null;
    if (Math.abs(dx) >= SWIPE) {
      bus.emit('ui:click', {});
      choose(index + (dx < 0 ? 1 : -1));
    }
  });
  canvas.addEventListener('pointercancel', () => {
    downX = null;
  });

  const offSelect = bus.on('rider:select', show);
  // Anything that moves the game on (a test drive from the leaderboard, say) closes it.
  const offState = bus.on('state:change', ({ to }) => {
    if (to !== 'menu') hide();
  });

  return {
    dispose() {
      hide();
      offSelect();
      offState();
      root.remove();
    },
  };
}
