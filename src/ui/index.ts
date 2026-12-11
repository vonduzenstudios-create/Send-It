/**
 * UI AREA (with src/camera and src/nudge): menu, build screen, HUD, results,
 * settings.
 *
 * PLACEHOLDER implementation: plain DOM buttons, redrawn on state changes.
 * It walks the whole flow and calls every part of GameApi the real UI will
 * need. Junk is glued on at a random spot instead of being dragged.
 * Replace the insides freely; keep `createUi`.
 */
import type { GameContext, LeaderboardEntry, PartId, UiModule } from '../core/contracts';
import { createRng, randomSeed } from '../core/rng';
import './ui.css';

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createUi(ctx: GameContext): UiModule {
  const { game, bus, uiRoot } = ctx;
  const root = document.createElement('div');
  root.className = 'ui-screen';
  uiRoot.append(root);

  let scores: LeaderboardEntry[] = [];
  let saved = false;
  const scatter = createRng(randomSeed());
  const name = (id: PartId | null): string => (id ? escapeHtml(game.catalogue.get(id)?.name ?? id) : 'none');

  const refreshScores = (): void => {
    void game.leaderboard.top(5).then((top) => {
      scores = top;
      if (game.state === 'menu' || game.state === 'results') render();
    });
  };

  function partButtons(title: string, ids: readonly PartId[], chosen: PartId | null, action = 'pick'): string {
    const buttons = ids
      .map((id) => `<button data-action="${action}" data-id="${id}" class="${id === chosen ? 'on' : ''}">${name(id)}</button>`)
      .join('');
    return `<h3>${title}</h3><div class="row">${buttons}</div>`;
  }

  function scoreList(): string {
    if (!scores.length) return '<p class="dim">No runs yet.</p>';
    return `<ol class="scores">${scores
      .map(
        (e) =>
          `<li><span>${escapeHtml(e.name)} · ${name(e.build.frame)} on ${name(e.build.wheels)}</span>` +
          `<b>${e.distance.toFixed(1)} m</b><button data-action="test" data-id="${e.id}">Try it</button></li>`,
      )
      .join('')}</ol>`;
  }

  function render(): void {
    const { settings } = game;
    if (game.state === 'menu') {
      root.innerHTML = `
        <div class="panel">
          <h1>SEND-IT</h1>
          <label>Name <input data-setting="playerName" maxlength="16" value="${escapeHtml(settings.playerName)}"></label>
          <button class="big" data-action="build">Play</button>
          <h3>Leaderboard</h3>${scoreList()}
          <button data-action="board">Full leaderboard</button>
          <h3>Settings</h3>
          <label>Nudges <input type="number" data-setting="nudgeCount" min="0" max="9" value="${settings.nudgeCount}"></label>
          <label>Build timer (s) <input type="number" data-setting="buildSeconds" min="10" max="300" value="${settings.buildSeconds}"></label>
        </div>`;
    } else if (game.state === 'build' && game.build) {
      const { dump, selection, ready, remaining } = game.build;
      root.innerHTML = `
        <div class="panel">
          <h2>Build! <span id="timer">${Math.ceil(remaining)}</span>s</h2>
          ${partButtons('Frame', dump.frames, selection.frame)}
          ${partButtons('Axles', dump.axles, selection.axle)}
          ${partButtons('Wheels', dump.wheels, selection.wheels)}
          ${partButtons('Seat', dump.seats, selection.seat)}
          ${ready ? partButtons(`Glue on junk (${selection.attachments.length} stuck on)`, dump.junk, null, 'attach') : ''}
          ${selection.attachments.length ? '<button data-action="detach">Pull last one off</button>' : ''}
          <button class="big" data-action="finish" ${ready ? '' : 'disabled'}>Send it!</button>
        </div>`;
    } else if (game.state === 'run' && game.run) {
      root.innerHTML = `
        <div class="hud">
          <div class="readout"><b id="distance">0.0</b> m<br><span id="speed">0</span> km/h</div>
          <button data-action="camera">Cam: ${game.camera.mode}</button>
        </div>
        <div class="hud bottom">
          ${game.run.launched
            ? `<button class="big" data-action="nudge">Nudge ×<span id="nudges">${game.nudges.remaining}</span></button>`
            : '<button class="big" data-action="launch">GO!</button>'}
        </div>`;
    } else if (game.state === 'results' && game.run?.result) {
      const { result } = game.run;
      root.innerHTML = `
        <div class="panel">
          <h2>${result.testRun ? 'Test run' : 'Stopped!'}</h2>
          <p class="score">${result.distance.toFixed(1)} m</p>
          <p class="dim">Top speed ${(result.topSpeed * 3.6).toFixed(0)} km/h · ${result.duration.toFixed(1)} s</p>
          <button data-action="retry">Run it again</button>
          <button class="big" data-action="build">New build</button>
          <button data-action="menu">Menu</button>
          <h3>Leaderboard</h3>${scoreList()}
        </div>`;
    } else {
      root.innerHTML = '';
    }
  }

  const actions: Record<string, (id: string) => void> = {
    build: () => game.startBuild(),
    pick: (id) => game.pickPart(id),
    attach: (id) => {
      // Stand-in for drag and drop: somewhere on top of the frame.
      game.attachJunk(id, { x: scatter.range(-0.3, 0.3), y: 0.5, z: scatter.range(-0.6, 0.6) });
    },
    detach: () => game.removeAttachment(),
    finish: () => game.finishBuild(),
    launch: () => game.launch(),
    nudge: () => void game.nudges.flick(),
    camera: () => {
      game.updateSettings({ cameraMode: game.camera.cycleMode() });
      render();
    },
    retry: () => game.retry(),
    menu: () => game.toMenu(),
    // The leaderboard area owns its screen and the save-score dialog.
    board: () => bus.emit('leaderboard:open', {}),
    save: () => {
      const result = game.run?.result;
      if (!result || saved) return;
      saved = true;
      void game.leaderboard
        .submit({ name: game.settings.playerName, build: result.build, distance: result.distance, trackSeed: result.trackSeed })
        .then(refreshScores);
      render();
    },
    test: (id) => {
      void game.leaderboard.get(id).then((entry) => {
        if (entry) game.startRun(entry.build, { trackSeed: entry.trackSeed, testRun: true });
      });
    },
  };

  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
    const action = button?.dataset.action;
    if (!button || !action || button.hasAttribute('disabled')) return;
    bus.emit('ui:click', {});
    actions[action]?.(button.dataset.id ?? '');
  });
  root.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    const key = input.dataset.setting;
    if (key === 'playerName') game.updateSettings({ playerName: input.value });
    else if (key === 'nudgeCount' || key === 'buildSeconds') game.updateSettings({ [key]: Number(input.value) });
  });

  bus.on('leaderboard:submit', refreshScores);
  bus.on('state:change', ({ to }) => {
    if (to === 'run') saved = false;
    if (to === 'menu' || to === 'results') refreshScores();
    render();
  });
  for (const event of ['build:pick', 'build:attach', 'build:detach', 'run:ready', 'run:launch'] as const) bus.on(event, render);
  bus.on('build:tick', ({ remaining }) => {
    const timer = root.querySelector('#timer');
    if (timer) timer.textContent = String(remaining);
  });
  bus.on('run:progress', ({ distance, speed }) => {
    const d = root.querySelector('#distance');
    const s = root.querySelector('#speed');
    if (d) d.textContent = distance.toFixed(1);
    if (s) s.textContent = (speed * 3.6).toFixed(0);
  });
  bus.on('nudge:used', ({ remaining }) => {
    const n = root.querySelector('#nudges');
    if (n) n.textContent = String(remaining);
  });

  return {
    start() {
      refreshScores();
      render();
    },
  };
}
