/**
 * UI AREA (with src/camera and src/nudge): menu, settings, the build screen,
 * the start gate, the run HUD and the results screen.
 *
 * Screens are plain DOM layers over the 3D view (see ui.css); the build
 * screen's 3D half lives in build/yard.ts. Everything the UI knows comes from
 * `GameApi` and the event bus. The leaderboard screen and the save-score
 * dialog belong to src/leaderboard: this only asks for them with the
 * `leaderboard:open` event.
 */
import type { CameraMode, GameContext, GraphicsQuality, PartKind, UiModule } from '../core/contracts';
import { createYard } from './build/yard';
import type { BuildProgress } from './build/yard';
import { $, createActions, createScreen, escapeHtml, ICONS, show } from './dom';
import { createStartPins } from './gate';
import './ui.css';

const QUALITY_NAMES: Record<GraphicsQuality, string> = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' };
const CAMERA_NAMES: Record<CameraMode, string> = { follow: 'Follow', directed: 'Director' };
const GADGET_SHOUTS: Record<string, string> = { booster: 'BOOST!', ramp: 'RAMP!', dynamite: 'KABOOM!', conveyor: 'CONVEYOR!' };
const BEST_KEY = 'send-it:ui:best';
const COUNTDOWN_STEP = 0.28;
/** Set once the player has flicked: after that the "tap to flick" hint stays away. */
const FLICKED_KEY = 'send-it:ui:flicked';
/** How long the first-time flick hint stays up after launch, in seconds. */
const FLICK_HINT_SECONDS = 7;

const hasFlicked = (): boolean => {
  try {
    return localStorage.getItem(FLICKED_KEY) === '1';
  } catch {
    return false;
  }
};
const rememberFlicked = (): void => {
  try {
    localStorage.setItem(FLICKED_KEY, '1');
  } catch {
    // Private browsing: the hint just shows again next time.
  }
};

const readBest = (): number => {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};
const writeBest = (metres: number): void => {
  try {
    localStorage.setItem(BEST_KEY, String(metres));
  } catch {
    // Private browsing: the best just will not be remembered.
  }
};

export function createUi(ctx: GameContext): UiModule {
  const { game, bus, uiRoot } = ctx;
  const root = document.createElement('div');
  root.className = 'ui';
  uiRoot.append(root);
  const actions = createActions(root, () => bus.emit('ui:click', {}));

  // ================================================================ menu
  const menu = createScreen(
    root,
    'menu',
    `<div class="logo" aria-label="Send-It"><span>SEND</span><i>-</i><span>IT</span></div>
     <p class="tagline">Build it out of junk. Roll it down a hill.</p>
     <div class="menu-buttons">
       <button class="btn btn-go btn-huge" data-action="play">PLAY</button>
       <div class="btn-row">
         <button class="btn" data-action="leaderboard">${ICONS.trophy} Leaderboard</button>
         <button class="btn" data-action="settings">${ICONS.gear} Settings</button>
       </div>
       <p class="best-line" data-best></p>
     </div>`,
  );
  // From the menu, PLAY goes through the character select (src/riders), which starts the build.
  actions.on('play', () => (game.state === 'menu' ? bus.emit('rider:select', {}) : game.startBuild()));
  actions.on('leaderboard', () => bus.emit('leaderboard:open', {}));

  // ================================================================ settings
  const settings = createScreen(
    root,
    'modal settings',
    `<div class="sheet">
       <h2>Settings</h2>
       <label class="field"><span>Name</span><input type="text" data-setting="playerName" maxlength="16" autocomplete="off" spellcheck="false"></label>
       <div class="field"><span>Flicks per run</span>
         <div class="stepper"><button data-action="step" data-key="nudgeCount" data-delta="-1">−</button><b data-value="nudgeCount"></b><button data-action="step" data-key="nudgeCount" data-delta="1">+</button></div></div>
       <div class="field"><span>Build timer</span>
         <div class="stepper"><button data-action="step" data-key="buildSeconds" data-delta="-15">−</button><b data-value="buildSeconds"></b><button data-action="step" data-key="buildSeconds" data-delta="15">+</button></div></div>
       <label class="field"><span>Music</span><input type="range" min="0" max="1" step="0.05" data-setting="musicVolume"></label>
       <label class="field"><span>Sound effects</span><input type="range" min="0" max="1" step="0.05" data-setting="sfxVolume"></label>
       <div class="field"><span>Tilt to lean</span>
         <div class="segmented"><button data-action="set-tilt" data-tilt="on">On</button><button data-action="set-tilt" data-tilt="off">Off</button></div></div>
       <label class="field" data-tilt-only><span>Tilt sensitivity</span><input type="range" min="0.25" max="3" step="0.25" data-setting="tiltSensitivity"></label>
       <div class="field"><span>Starting camera</span>
         <div class="segmented">${(Object.keys(CAMERA_NAMES) as CameraMode[])
           .map((mode) => `<button data-action="set-camera" data-mode="${mode}">${CAMERA_NAMES[mode]}</button>`)
           .join('')}</div></div>
       <div class="field"><span>Graphics</span>
         <div class="segmented">${(Object.keys(QUALITY_NAMES) as GraphicsQuality[])
           .map((quality) => `<button data-action="set-quality" data-quality="${quality}">${QUALITY_NAMES[quality]}</button>`)
           .join('')}</div></div>
       <button class="btn btn-go" data-action="close-settings">Done</button>
     </div>`,
  );
  function fillSettings(): void {
    const s = game.settings;
    const name = $<HTMLInputElement>(settings, '[data-setting="playerName"]');
    if (document.activeElement !== name) name.value = s.playerName;
    $(settings, '[data-value="nudgeCount"]').textContent = String(s.nudgeCount);
    $(settings, '[data-value="buildSeconds"]').textContent = `${s.buildSeconds}s`;
    $<HTMLInputElement>(settings, '[data-setting="musicVolume"]').value = String(s.musicVolume);
    $<HTMLInputElement>(settings, '[data-setting="sfxVolume"]').value = String(s.sfxVolume);
    for (const button of settings.querySelectorAll<HTMLElement>('[data-mode]')) button.classList.toggle('on', button.dataset.mode === s.cameraMode);
    for (const button of settings.querySelectorAll<HTMLElement>('[data-tilt]')) button.classList.toggle('on', (button.dataset.tilt === 'on') === s.tiltSteer);
    $<HTMLInputElement>(settings, '[data-setting="tiltSensitivity"]').value = String(s.tiltSensitivity);
    $(settings, '[data-tilt-only]').style.opacity = s.tiltSteer ? '' : '0.4';
    for (const button of settings.querySelectorAll<HTMLElement>('[data-quality]')) button.classList.toggle('on', button.dataset.quality === s.quality);
  }
  actions.on('settings', () => {
    fillSettings();
    show(settings, true);
  });
  actions.on('close-settings', () => show(settings, false));
  actions.on('step', (button) => {
    const key = button.dataset.key as 'nudgeCount' | 'buildSeconds';
    game.updateSettings({ [key]: game.settings[key] + Number(button.dataset.delta) });
  });
  actions.on('set-camera', (button) => {
    const mode = button.dataset.mode as CameraMode;
    game.camera.setMode(mode);
    game.updateSettings({ cameraMode: mode });
  });
  // A tap, so turning it on here is also when iOS gets asked for the phone's tilt.
  actions.on('set-tilt', (button) => game.updateSettings({ tiltSteer: button.dataset.tilt === 'on' }));
  actions.on('set-quality', (button) => game.updateSettings({ quality: button.dataset.quality as GraphicsQuality }));
  const onSettingInput = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const key = input.dataset.setting;
    if (key === 'playerName') {
      if (event.type === 'change') game.updateSettings({ playerName: input.value });
    } else if (key === 'musicVolume' || key === 'sfxVolume' || key === 'tiltSensitivity') {
      game.updateSettings({ [key]: Number(input.value) });
    }
  };
  settings.addEventListener('input', onSettingInput);
  settings.addEventListener('change', onSettingInput);
  bus.on('settings:change', fillSettings);

  // ================================================================ build
  // Kept tight so the yard gets the screen: one row at the top (the countdown,
  // the category chips, the extra truckload) and a hint that comes and goes.
  // The build goes when the time is up; once the junk is in, a big SEND IT
  // button comes up in the bottom right so nobody waits out the clock.
  const CHIPS: { kind: PartKind; label: string }[] = [
    { kind: 'frame', label: 'Frame' },
    { kind: 'wheel', label: 'Wheels' },
    { kind: 'wing', label: 'Planks' },
    { kind: 'junk', label: 'Junk' },
  ];
  const build = createScreen(
    root,
    'build',
    `<div class="build-top">
       <button class="timer" data-action="send" aria-label="Send it now"><div class="timer-track"><i data-timer-fill></i></div><b data-timer>90</b><small>Send it</small></button>
       <div class="chips">${CHIPS.map(
         ({ kind, label }) =>
           `<button class="chip chip-${kind}" data-action="chip" data-kind="${kind}" aria-pressed="false" aria-label="Light up the ${label.toLowerCase()}"><small>${label}</small><b data-slot="${kind}">0</b></button>`,
       ).join('')}</div>
       <button class="chip chip-truck" data-action="truckload" aria-label="Call in another truckload">${ICONS.truck}<b>+1</b></button>
     </div>
     <div class="hint" data-hint></div>
     <div class="tag" data-tag></div>
     <button class="undo-btn" data-action="undo" aria-label="Undo the last thing you put on" disabled>${ICONS.undo}</button>
     <button class="send-btn" data-action="send" aria-label="Send it now" tabindex="-1"><b>SEND IT!</b><i aria-hidden="true">▶</i></button>`,
  );
  const hintBox = $(build, '[data-hint]');
  const tag = $(build, '[data-tag]');
  const timerText = $(build, '[data-timer]');
  const timerFill = $(build, '[data-timer-fill]');
  const timerBox = $(build, '.timer');
  const truckButton = $(build, '[data-action="truckload"]');
  let hintTimer = 0;
  let lit: PartKind | null = null;
  let progress: BuildProgress = { step: 'frame', wheelsOn: 0, junkCount: 0, wingCount: 0, canUndo: false };
  const undoButton = $(build, '[data-action="undo"]');
  const sendButton = $(build, '.send-btn');

  const yard = createYard(ctx, {
    hint(text, tone) {
      window.clearTimeout(hintTimer);
      hintBox.textContent = text;
      hintBox.dataset.tone = tone;
      // Restart the pop animation.
      hintBox.classList.remove('pop', 'fade');
      void hintBox.offsetWidth;
      hintBox.classList.add('pop');
      // It says its piece and gets out of the way.
      hintTimer = window.setTimeout(() => hintBox.classList.add('fade'), tone === 'info' ? 3800 : 1800);
    },
    label(text, x, y, kind) {
      if (text === null) {
        tag.classList.remove('is-on');
        return;
      }
      const bounds = root.getBoundingClientRect();
      tag.textContent = text;
      tag.dataset.kind = kind ?? '';
      tag.style.left = `${Math.min(bounds.width - 70, Math.max(70, x - bounds.left))}px`;
      tag.style.top = `${Math.max(90, y - bounds.top)}px`;
      tag.classList.add('is-on');
    },
    progress(next) {
      progress = next;
      renderSlots();
    },
    insets() {
      // The top row and the small undo button in the bottom left cover the yard.
      const view = ctx.canvas.getBoundingClientRect();
      const top = $(build, '.build-top').getBoundingClientRect();
      const undo = undoButton.getBoundingClientRect();
      if (!top.height) return { top: 64, bottom: 64 };
      return { top: Math.max(0, top.bottom - view.top), bottom: Math.max(0, view.bottom - undo.top) };
    },
  });

  function renderSlots(): void {
    const selection = game.build?.selection;
    if (!selection) return;
    const current: PartKind = progress.step === 'wheels' ? 'wheel' : progress.step === 'wings' ? 'wing' : progress.step;
    const values: Record<PartKind, { text: string; done: boolean }> = {
      frame: { text: selection.frame ? '✓' : '–', done: !!selection.frame },
      wheel: {
        text: progress.wheelsOn > 4 ? `×${progress.wheelsOn}` : `${progress.wheelsOn}/4`,
        done: progress.wheelsOn >= 4,
      },
      junk: { text: `×${progress.junkCount}`, done: progress.junkCount > 0 },
      wing: { text: `×${progress.wingCount}`, done: progress.wingCount > 0 },
    };
    for (const { kind } of CHIPS) {
      const value = $(build, `[data-slot="${kind}"]`);
      const chip = value.parentElement as HTMLElement;
      if (value.textContent !== values[kind].text) {
        value.textContent = values[kind].text;
        chip.classList.remove('bump');
        void chip.offsetWidth;
        chip.classList.add('bump');
      }
      chip.classList.toggle('done', values[kind].done);
      chip.classList.toggle('current', kind === current && progress.step !== 'junk');
      chip.classList.toggle('lit', kind === lit);
      chip.setAttribute('aria-pressed', String(kind === lit));
    }
    undoButton.toggleAttribute('disabled', !progress.canUndo);
    // The last phase: junk for weight. Ready whenever they are, so say so loudly.
    const ready = progress.step === 'junk';
    sendButton.classList.toggle('is-on', ready);
    sendButton.classList.toggle('hot', ready && progress.junkCount > 0);
    sendButton.tabIndex = ready ? 0 : -1;
    const left = game.build?.truckloadsLeft ?? 0;
    truckButton.toggleAttribute('disabled', left <= 0);
    truckButton.classList.toggle('used', left <= 0);
  }

  // One tap lights that kind up in the pile; a second tap (or another chip) puts it out.
  // Three quick taps blast every one of that kind out of the pile (a secret: no hint anywhere).
  let taps = { kind: null as PartKind | null, count: 0, at: 0 };
  actions.on('chip', (button) => {
    const kind = button.dataset.kind as PartKind;
    const now = performance.now();
    taps = taps.kind === kind && now - taps.at < 500 ? { kind, count: taps.count + 1, at: now } : { kind, count: 1, at: now };
    if (taps.count >= 3) {
      taps = { kind: null, count: 0, at: 0 };
      lit = null;
      yard.highlight(null);
      yard.blast(kind);
    } else {
      lit = lit === kind ? null : kind;
      yard.highlight(lit);
    }
    renderSlots();
  });
  actions.on('undo', () => yard.undo());
  // Tapping the countdown skips ahead: the build goes now.
  actions.on('send', () => game.skipTimer());
  actions.on('truckload', () => {
    if (!game.extraTruckload()) return;
    renderSlots();
  });
  bus.on('build:start', ({ seconds }) => {
    timerBox.dataset.total = String(seconds);
    timerBox.classList.remove('low');
    lit = null;
    renderSlots();
  });
  bus.on('build:tick', ({ remaining }) => {
    timerBox.classList.toggle('low', remaining <= 10);
    if (remaining <= 10 && remaining > 0) {
      timerBox.classList.remove('tick');
      void timerBox.offsetWidth;
      timerBox.classList.add('tick');
    }
  });

  // ================================================================ run HUD
  const hud = createScreen(
    root,
    'hud',
    `<div class="hud-top">
       <button class="cam-btn" data-action="camera" aria-label="Switch camera">
         <span class="cam-face" data-camera-icon></span>
         <span class="cam-name" data-camera-name></span>
       </button>
       <div class="readout">
         <div class="distance"><b data-distance>0</b><small>m</small></div>
         <div class="speed"><b data-speed>0</b> km/h</div>
         <div class="smash" data-smash-box><b data-smash>0</b> smash<span data-combo></span></div>
       </div>
       <div class="hud-buttons">
         <button class="icon-btn" data-action="pause" aria-label="Run menu">${ICONS.menu}</button>
       </div>
     </div>
     <div class="banner" data-banner></div>
     <div class="toasts" data-toasts></div>
     <button class="intro-skip" data-action="skip-intro" aria-label="Skip the intro">
       <span class="intro-caption" data-intro-caption></span>
       <span class="intro-hint">Tap to skip ▸▸</span>
     </button>
     <div class="gate" data-gate>
       <p class="gate-note" data-gate-note></p>
       <div class="lights"><i></i><i></i><i></i></div>
       <button class="btn btn-go btn-huge" data-action="launch">PULL THE PIN!</button>
     </div>
     <div class="hud-bottom" data-live>
       <p class="stall" data-stall></p>
       <p class="swipe-tip" data-flick-hint><b>Tap the screen to flick!</b> Swipe to aim it · hold the car and drag to look around</p>
     </div>
     <div class="flicks-left" data-finger-row role="img" aria-label="Flicks left"></div>`,
  );
  const pause = createScreen(
    root,
    'modal pause',
    `<div class="sheet">
       <h2>Run menu</h2>
       <button class="btn btn-go" data-action="resume">Keep going</button>
       <button class="btn" data-action="restart">Start this run again</button>
       <button class="btn" data-action="quit-run">Quit to menu</button>
     </div>`,
  );
  const distanceText = $(hud, '[data-distance]');
  const speedText = $(hud, '[data-speed]');
  const smashBox = $(hud, '[data-smash-box]');
  const smashText = $(hud, '[data-smash]');
  const comboText = $(hud, '[data-combo]');
  const toasts = $(hud, '[data-toasts]');
  const fingerRow = $(hud, '[data-finger-row]');
  const flickHint = $(hud, '[data-flick-hint]');
  /** Seconds the first-time hint has left; 0 when hidden. */
  let hintFor = 0;
  const gate = $(hud, '[data-gate]');
  const live = $(hud, '[data-live]');
  const stall = $(hud, '[data-stall]');
  const lights = [...hud.querySelectorAll<HTMLElement>('.lights i')];
  let countdown = -1;
  /** The rider is showing the vehicle off; the gate waits. */
  let introPlaying = false;
  let lastHundred = 0;
  let slowFor = 0;

  function toast(text: string, tone = ''): void {
    const element = document.createElement('div');
    element.className = `toast ${tone}`;
    element.textContent = text;
    toasts.append(element);
    element.addEventListener('animationend', () => element.remove());
    while (toasts.children.length > 3) toasts.firstElementChild?.remove();
  }

  /** Shown on the camera button: the mode, or "Reset" once the player has turned the camera. */
  let cameraFace = '';
  function renderCamera(): void {
    const mode = game.camera.mode;
    const turned = !!game.camera.orbited;
    const face = turned ? 'reset' : mode;
    if (face === cameraFace) return;
    cameraFace = face;
    const button = $(hud, '[data-action="camera"]');
    button.classList.toggle('is-reset', turned);
    button.setAttribute('aria-label', turned ? 'Reset the camera' : `Camera: ${CAMERA_NAMES[mode]}. Tap to switch`);
    $(hud, '[data-camera-icon]').innerHTML = ICONS[mode];
    $(hud, '[data-camera-name]').textContent = turned ? 'Reset' : CAMERA_NAMES[mode];
  }
  /** Tap: put a turned camera back; otherwise switch to the next mode. */
  function cameraButton(): void {
    if (game.camera.orbited) {
      game.camera.resetView?.();
      renderCamera();
      return;
    }
    // Only for this run: every run starts in the Settings "Starting camera" (Follow by default).
    game.camera.cycleMode();
  }
  /** One tiny finger per flick; spent ones stay as faded outlines. */
  function renderFingers(): void {
    const total = game.settings.nudgeCount;
    const left = game.nudges.remaining;
    if (fingerRow.children.length !== total) {
      fingerRow.innerHTML = Array.from({ length: total }, () => `<i>${ICONS.finger}</i>`).join('');
    }
    // Fingers are spent from the left, so the ones still there stay put on the right.
    [...fingerRow.children].forEach((finger, index) => finger.classList.toggle('on', index >= total - left));
    fingerRow.setAttribute('aria-label', `${left} of ${total} flicks left`);
    fingerRow.classList.toggle('empty', left <= 0);
    hud.classList.toggle('no-flicks', total === 0);
  }
  function showFlickHint(on: boolean): void {
    hintFor = on ? FLICK_HINT_SECONDS : 0;
    flickHint.classList.toggle('is-on', on);
  }
  function renderRunPhase(): void {
    const run = game.run;
    const launched = !!run?.launched;
    show(gate, !!run && !launched && !introPlaying);
    hud.classList.toggle('intro', !!run && !launched && introPlaying);
    show(live, launched);
    hud.classList.toggle('waiting', !launched);
  }

  actions.on('camera', cameraButton);
  actions.on('launch', (button) => {
    if (countdown >= 0 || !game.run || game.run.launched) return;
    countdown = 0;
    button.setAttribute('disabled', '');
    button.textContent = 'READY…';
  });
  actions.on('skip-intro', () => bus.emit('intro:skip', {}));
  actions.on('pause', () => show(pause, true));
  actions.on('resume', () => show(pause, false));
  actions.on('restart', () => {
    show(pause, false);
    game.retry();
  });
  actions.on('quit-run', () => {
    show(pause, false);
    game.toMenu();
  });

  bus.on('camera:mode', renderCamera);
  const introCaption = $(hud, '[data-intro-caption]');
  bus.on('intro:start', () => {
    introPlaying = true;
    introCaption.textContent = '';
    renderRunPhase();
  });
  bus.on('intro:shot', ({ caption }) => {
    // Restart the pop-in for every new line.
    introCaption.textContent = caption;
    introCaption.classList.remove('pop');
    void introCaption.offsetWidth;
    introCaption.classList.add('pop');
  });
  bus.on('intro:end', () => {
    introPlaying = false;
    renderRunPhase();
  });
  bus.on('run:ready', ({ testRun }) => {
    countdown = -1;
    introPlaying = false;
    lastHundred = 0;
    slowFor = 0;
    toasts.innerHTML = '';
    distanceText.textContent = '0';
    speedText.textContent = '0';
    smashText.textContent = '0';
    comboText.textContent = '';
    smashBox.classList.remove('is-on', 'pop');
    for (const light of lights) light.className = '';
    const launchButton = $(hud, '[data-action="launch"]');
    launchButton.removeAttribute('disabled');
    launchButton.textContent = 'PULL THE PIN!';
    $(hud, '[data-gate-note]').textContent = testRun ? 'Test drive: this one does not count' : '';
    hud.classList.remove('stalling');
    show(pause, false);
    renderCamera();
    renderFingers();
    showFlickHint(false);
    renderRunPhase();
  });
  bus.on('run:launch', () => {
    renderRunPhase();
    // First runs only: say how flicking works, since there is no button to find.
    if (!hasFlicked() && game.settings.nudgeCount > 0) showFlickHint(true);
    toast('SEND IT!', 'huge');
  });
  bus.on('run:progress', ({ distance, speed }) => {
    distanceText.textContent = distance < 1000 ? distance.toFixed(distance < 100 ? 1 : 0) : Math.round(distance).toLocaleString('en');
    speedText.textContent = (speed * 3.6).toFixed(0);
    const hundred = Math.floor(distance / 100);
    if (hundred > lastHundred) {
      lastHundred = hundred;
      toast(`${hundred * 100} m!`, 'gold');
    }
  });
  bus.on('nudge:used', ({ remaining }) => {
    renderFingers();
    toast('FLICK!', 'gold');
    rememberFlicked();
    showFlickHint(false);
    // The finger just spent pops away.
    const spent = fingerRow.children[game.settings.nudgeCount - remaining - 1];
    spent?.classList.remove('spent');
    void (spent as HTMLElement | undefined)?.offsetWidth;
    spent?.classList.add('spent');
  });
  bus.on('nudge:denied', () => {
    fingerRow.classList.remove('denied');
    void fingerRow.offsetWidth;
    fingerRow.classList.add('denied');
  });
  bus.on('gadget:trigger', ({ kind }) => toast(GADGET_SHOUTS[kind] ?? `${kind.replace(/-/g, ' ').toUpperCase()}!`));
  // Smash points: the counter by the speed ticks up and bumps; only the big moments get a banner.
  bus.on('smash:score', ({ multiplier, shout, points }) => {
    const run = game.run;
    if (!run?.launched || run.result) return;
    smashText.textContent = run.smash.toLocaleString('en');
    comboText.textContent = multiplier > 1 ? ` x${multiplier}` : '';
    smashBox.classList.add('is-on');
    smashBox.classList.remove('pop');
    void smashBox.offsetWidth;
    smashBox.classList.add('pop');
    if (shout) toast(`${shout} +${points}`, 'gold');
  });
  bus.on('vehicle:landed', ({ airTime }) => {
    if (game.run?.launched && airTime >= 0.7) toast(`AIR ${airTime.toFixed(1)}s`, 'blue');
  });

  // ================================================================ results
  const results = createScreen(
    root,
    'results',
    `<div class="sheet">
       <h2 data-results-title>STOPPED!</h2>
       <div class="final"><b data-final>0</b><small>m</small></div>
       <p class="new-best" data-new-best>NEW BEST!</p>
       <div class="stats">
         <div><b data-top-speed>0</b><small>km/h top speed</small></div>
         <div><b data-duration>0</b><small>seconds rolling</small></div>
         <div><b data-flicks>0</b><small>flicks used</small></div>
         <div><b data-smashed>0</b><small>smash points</small></div>
       </div>
       <div class="btn-row">
         <button class="btn" data-action="retry">Run it again</button>
         <button class="btn btn-go" data-action="play">New build</button>
       </div>
       <div class="btn-row">
         <button class="btn btn-small" data-action="leaderboard">${ICONS.trophy} Leaderboard</button>
         <button class="btn btn-small" data-action="menu">Menu</button>
       </div>
     </div>`,
  );
  const finalText = $(results, '[data-final]');
  let countUp: { from: number; to: number; time: number } | null = null;
  actions.on('retry', () => game.retry());
  actions.on('menu', () => game.toMenu());
  bus.on('run:end', (result) => {
    const best = readBest();
    const isBest = !result.testRun && result.distance > best && result.distance > 1;
    if (isBest) writeBest(result.distance);
    $(results, '[data-results-title]').textContent = result.testRun ? 'TEST DRIVE OVER' : 'STOPPED!';
    $(results, '[data-new-best]').classList.toggle('is-on', isBest);
    $(results, '[data-top-speed]').textContent = (result.topSpeed * 3.6).toFixed(0);
    $(results, '[data-duration]').textContent = result.duration.toFixed(1);
    $(results, '[data-smashed]').textContent = result.smash.toLocaleString('en');
    $(results, '[data-flicks]').textContent = `${game.settings.nudgeCount - game.nudges.remaining}/${game.settings.nudgeCount}`;
    countUp = { from: 0, to: result.distance, time: 0 };
  });

  // ================================================================ flow
  const pins = createStartPins(ctx);

  function showState(): void {
    const { state } = game;
    show(menu, state === 'menu');
    show(build, state === 'build');
    // The speaker button would sit on the build row; volume stays in Settings.
    const speaker = document.getElementById('audio-controls');
    if (speaker) speaker.style.display = state === 'build' ? 'none' : '';
    show(hud, state === 'run');
    show(results, state === 'results');
    if (state !== 'run') show(pause, false);
    if (state !== 'menu') show(settings, false);
    yard.setScene(state === 'menu' ? 'menu' : state === 'build' ? 'build' : 'hidden');
    if (state === 'menu') {
      const best = readBest();
      $(menu, '[data-best]').innerHTML = best > 0 ? `Your best: <b>${escapeHtml(best.toFixed(1))} m</b>` : '';
    }
  }
  bus.on('state:change', showState);

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.repeat) return;
    // No quit button on the build screen any more; Escape still leaves on a keyboard.
    if (game.state === 'build' && event.key === 'Escape') game.toMenu();
    if (game.state !== 'run' || !game.run) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (game.run.launched) void game.nudges.flick();
      else if (introPlaying) bus.emit('intro:skip', {});
      else $(hud, '[data-action="launch"]').click();
    } else if (event.key.toLowerCase() === 'c') {
      game.camera.cycleMode();
    } else if (event.key.toLowerCase() === 'r') {
      game.camera.resetView?.();
      renderCamera();
    }
  });

  return {
    start() {
      showState();
      renderCamera();
    },
    update(dt) {
      yard.update(dt);
      pins.update(dt);
      if (game.state === 'run') renderCamera();

      const session = game.build;
      if (game.state === 'build' && session) {
        const total = Number(timerBox.dataset.total) || game.settings.buildSeconds;
        const seconds = Math.ceil(session.remaining);
        const text = seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : String(seconds);
        if (timerText.textContent !== text) timerText.textContent = text;
        timerFill.style.transform = `scaleX(${Math.max(0, Math.min(1, session.remaining / total))})`;
      }

      const run = game.run;
      if (game.state === 'run' && run) {
        // Three lights, then the pins drop.
        if (countdown >= 0 && !run.launched) {
          countdown += dt;
          const lit = Math.floor(countdown / COUNTDOWN_STEP);
          lights.forEach((light, index) => light.classList.toggle('on', index < lit));
          if (lit > lights.length) {
            for (const light of lights) light.className = 'go';
            countdown = -1;
            game.launch();
          }
        }
        if (run.launched && !run.result) {
          slowFor = run.speed < 2 ? slowFor + dt : 0;
          const stalling = slowFor > 0.35;
          if (stalling !== hud.classList.contains('stalling')) {
            hud.classList.toggle('stalling', stalling);
            stall.textContent = game.nudges.remaining > 0 ? 'ALMOST STOPPED. TAP TO FLICK IT!' : 'Rolling to a stop…';
          }
        }
        if (hintFor > 0) {
          hintFor -= dt;
          if (hintFor <= 0) showFlickHint(false);
        }
      }

      if (countUp) {
        countUp.time += dt;
        const k = Math.min(1, countUp.time / 1.1);
        const eased = 1 - (1 - k) ** 3;
        finalText.textContent = (countUp.from + (countUp.to - countUp.from) * eased).toFixed(1);
        if (k >= 1) countUp = null;
      }
    },
  };
}
