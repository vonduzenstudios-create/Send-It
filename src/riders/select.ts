/**
 * The character select screen, between the menu and the build: the
 * characters stand on a turntable one at a time, posing, with a punny name
 * and a tagline. Swipe, the arrows or the name chips change who is up; LET'S
 * ROLL saves the pick (`settings.rider`) and starts the build.
 *
 * The chips are little portraits, photographed on the turntable's own renderer
 * a frame at a time once the screen is up. Poke the rider and they scream.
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
/** How long a new rider faces front before the table starts turning, and how long a poke scares them, in seconds. */
const FACE_FRONT = 2.2;
const YELP = 0.9;
const TABLE_TOP = 0.2;
/** Portrait size in canvas pixels. */
const PORTRAIT = 128;

interface Performer {
  rider: Rider;
  actor: Actor | null;
}

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cssHex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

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
        const label = character ? (character.name.split(' ')[0] ?? character.name) : '?';
        return `<button class="pick-chip${character ? '' : ' pick-chip-random'}" data-pick="chip" data-index="${i}" aria-label="${escapeHtml(character?.name ?? RANDOM_CARD.name)}">${
          character ? `<canvas width="${PORTRAIT}" height="${PORTRAIT}" style="background:${cssHex(character.theme)}"></canvas>` : ''
        }<span>${escapeHtml(label)}</span></button>`;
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
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    table.add(mesh);
    return mesh;
  };
  // A show podium: a dark drum with a ring of bulbs, a rim in the rider's colour, a striped top.
  add(new THREE.CylinderGeometry(0.66, 0.72, 0.13, 28), flat(0x1b2030), 0.065);
  const rim3d = flat(0xffffff);
  add(new THREE.CylinderGeometry(0.62, 0.65, 0.06, 28), rim3d, 0.155);
  for (let i = 0; i < 12; i++) {
    add(new THREE.CylinderGeometry(0.58, 0.58, 0.02, 3, 1, false, (i / 12) * Math.PI * 2, Math.PI / 6), flat(i % 2 ? 0xff8a2a : 0xffd23f), TABLE_TOP - 0.008);
  }
  const bulbs = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0xffffff }));
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const bulb = add(new THREE.IcosahedronGeometry(0.028, 1), bulbs[i % 2]!, 0.065);
    bulb.position.x = Math.sin(angle) * 0.7;
    bulb.position.z = Math.cos(angle) * 0.7;
  }
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = TABLE_TOP + 0.006;
  table.add(shadow);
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
  /** Seconds since the rider on the table changed, and of scream left after a poke. */
  let since = 0;
  let yelp = 0;

  const stand = (id: string, wave: boolean): void => {
    showingId = id;
    void performer(id).then((next) => {
      if (showingId !== id || !next) return;
      if (showing) scene.remove(showing.rider.group);
      showing = next;
      since = 0;
      yelp = 0;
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
    const theme = character?.theme ?? RANDOM_CARD.theme;
    root.style.setProperty('--theme', cssHex(theme));
    rim3d.color.setHex(theme);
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
    // Fit a tall hat and the podium, whichever is tighter.
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(2.65 / 2 / tan, 1.68 / 2 / (tan * camera.aspect));
    camera.position.set(0, 0.95 + distance * 0.12, distance);
    camera.lookAt(0, 0.73, 0);
    camera.updateProjectionMatrix();
  };

  // ------------------------------------------------------------ portraits for the chips
  const waiting = [...cast];
  let posing = false;
  const lens = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
  /** Photographs one rider's face in a corner of the canvas; the frame proper is drawn over it straight after. */
  const takePortrait = (): void => {
    const character = waiting[0];
    if (!character || posing || !renderer) return;
    posing = true;
    void performer(character.id).then((sitter) => {
      posing = false;
      if (!renderer || waiting[0] !== character) return;
      waiting.shift();
      const chip = chips[choices.indexOf(character.id)]?.querySelector('canvas')?.getContext('2d');
      if (!sitter || !chip) return;
      const { rider, actor } = sitter;
      actor?.reset();
      rider.rig.reset();
      rider.rig.face.update(0, { panic: 0 });
      rider.group.matrix.identity();
      rider.body.position.set(0, 0, 0);
      rider.body.rotation.set(0, 0.35, 0);
      rider.group.updateMatrixWorld(true);
      const others = scene.children.filter((child) => child !== rider.group && child.visible && !(child as THREE.Light).isLight);
      for (const other of others) other.visible = false;
      scene.add(rider.group);
      const { height } = rider.size;
      lens.position.set(0, height * 0.9, 2.05);
      lens.lookAt(0, height * 0.87, 0);
      const side = PORTRAIT / renderer.getPixelRatio();
      renderer.setViewport(0, 0, side, side);
      renderer.setScissor(0, 0, side, side);
      renderer.setScissorTest(true);
      renderer.render(scene, lens);
      chip.drawImage(canvas, 0, canvas.height - PORTRAIT, PORTRAIT, PORTRAIT, 0, 0, PORTRAIT, PORTRAIT);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
      for (const other of others) other.visible = true;
      if (showing !== sitter) scene.remove(rider.group);
      else actor?.play('Idle', { fade: 0 });
      draw();
    });
  };

  const _feet = new THREE.Vector3(0, TABLE_TOP + 0.01, 0);
  const tick = (now: number): void => {
    if (!open || !renderer) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    clock += dt;
    since += dt;
    yelp = Math.max(0, yelp - dt);
    // Face front to say hello, then start turning.
    if (since < FACE_FRONT) yaw += Math.atan2(Math.sin(0.3 - yaw), Math.cos(0.3 - yaw)) * (1 - Math.exp(-dt * 12));
    else yaw += SPIN * dt;
    bulbs.forEach((bulb, i) => bulb.color.setHex(Math.floor(clock * 2.5) % 2 === i ? 0xfff3b0 : 0xc07a20));
    takePortrait();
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
        actor.pose(dt, _feet, yaw, { pride: waveFor > 0 || yelp > 0 ? 0 : 1, look: camera.position, panic: yelp > 0 ? 1 : 0 }, clock);
      } else {
        rider.group.matrix.identity();
        rider.body.position.copy(_feet);
        rider.body.rotation.y = yaw;
        rider.group.updateMatrixWorld(true);
      }
    }
    draw();
  };

  const draw = (): void => {
    if (!renderer) return;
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
    } else if (choices[index] !== RANDOM_RIDER) yelp = YELP;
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
