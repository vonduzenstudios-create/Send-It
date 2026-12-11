import type * as THREE from 'three';
import { disposeObject } from '../core/assets';
import type { GameContext, LeaderboardEntry, LeaderboardService, RunResult, VehicleBuild } from '../core/contracts';
import { cleanName, MAX_NAME_LENGTH } from './backend';
import { isCleanName } from './names';
import { createPreviewPainter } from './preview';
import type { PreviewPainter } from './preview';
import { shareQuery } from './share';
import type { SharedVehicle } from './share';
import type { BoardSource } from './supabase';
import './leaderboard.css';

const BOARD_SIZE = 50;
/** Models arrive a moment after their stand-in shapes, so thumbnails are painted again at these delays (ms). */
const REPAINT_AT = [0, 300, 1000, 2500];

type Child = Node | string | null | false | undefined;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) if (child) node.append(child);
  return node;
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', className, label);
  node.type = 'button';
  node.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  return node;
}

export const formatDistance = (metres: number): string => `${metres.toFixed(1)} m`;

/**
 * Everything the leaderboard shows: the board itself, a vehicle's detail
 * card, the save-your-score dialog after a run, and the banner and result
 * card of a test drive. It lives in its own layer above the rest of the UI
 * and is opened with the `leaderboard:open` event.
 */
export function mountLeaderboardUi(
  ctx: GameContext,
  service: LeaderboardService,
  shared: SharedVehicle | null,
  source: () => BoardSource = () => 'device',
): void {
  const { bus, game } = ctx;

  const layer = el('div', 'lb-layer');
  const banner = el('div', 'lb-banner');
  const board = el('div', 'lb-board');
  const modal = el('div', 'lb-modal');
  banner.hidden = board.hidden = modal.hidden = true;
  layer.append(banner, board, modal);
  ctx.uiRoot.append(layer);
  layer.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('button')) bus.emit('ui:click', {});
  });

  // ------------------------------------------------------------ vehicle pictures

  let painter: PreviewPainter | null | undefined;
  const models = new Map<string, THREE.Object3D>();
  let timers: number[] = [];
  let spin = 0;

  const getPainter = (): PreviewPainter | null => (painter === undefined ? (painter = createPreviewPainter()) : painter);

  function modelFor(key: string, build: VehicleBuild): THREE.Object3D {
    let model = models.get(key);
    if (!model) {
      model = game.vehicles.createBuildPreview(build);
      models.set(key, model);
    }
    return model;
  }

  function picture(key: string, build: VehicleBuild, width: number, height: number, className: string): HTMLCanvasElement {
    const canvas = el('canvas', className);
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.dataset.key = key;
    modelFor(key, build);
    return canvas;
  }

  function paintStill(root: HTMLElement): void {
    for (const delay of REPAINT_AT) {
      timers.push(
        window.setTimeout(() => {
          for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas[data-key]')) {
            const model = models.get(canvas.dataset.key ?? '');
            if (model && canvas.isConnected) getPainter()?.paint(model, canvas);
          }
        }, delay),
      );
    }
  }

  function paintSpinning(canvas: HTMLCanvasElement): void {
    cancelAnimationFrame(spin);
    const started = performance.now();
    const frame = (now: number): void => {
      const model = models.get(canvas.dataset.key ?? '');
      if (!canvas.isConnected || modal.hidden || !model) return;
      getPainter()?.paint(model, canvas, -0.7 + ((now - started) / 1000) * 0.6);
      spin = requestAnimationFrame(frame);
    };
    spin = requestAnimationFrame(frame);
  }

  function freePictures(): void {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    cancelAnimationFrame(spin);
    for (const model of models.values()) disposeObject(model);
    models.clear();
    painter?.dispose();
    painter = undefined;
  }

  // ------------------------------------------------------------ helpers

  const partName = (id: string | null): string => (id ? (game.catalogue.get(id)?.name ?? id) : 'None');
  const describe = (build: VehicleBuild): string => `${partName(build.frame)} · ${partName(build.wheels)} wheels`;

  /** The vehicle currently out on a test drive, if it was started from here. */
  let driving: SharedVehicle | null = null;

  function closeModal(): void {
    modal.hidden = true;
    modal.replaceChildren();
    cancelAnimationFrame(spin);
  }

  function closeAll(): void {
    const wasOpen = !board.hidden;
    closeModal();
    board.hidden = true;
    board.replaceChildren();
    freePictures();
    if (wasOpen) bus.emit('leaderboard:close', {});
  }

  function showCard(...children: Child[]): HTMLElement {
    const card = el('div', 'lb-card', ...children);
    card.addEventListener('click', (event) => event.stopPropagation());
    modal.replaceChildren(card);
    modal.hidden = false;
    return card;
  }

  function drive(vehicle: SharedVehicle, note?: HTMLElement): void {
    if (!game.catalogue.isValid(vehicle.build)) {
      if (note) note.textContent = 'This vehicle uses parts that are not in the game any more.';
      return;
    }
    closeAll();
    driving = vehicle;
    game.startRun(vehicle.build, { trackSeed: vehicle.trackSeed, testRun: true });
  }

  // ------------------------------------------------------------ the board

  async function openBoard(focusId?: string): Promise<void> {
    closeModal();
    const list = el('ol', 'lb-list', el('li', 'lb-empty', 'Loading…'));
    const note = el('p', 'lb-note', 'Tap a vehicle to look closer or take it for a spin.');
    board.replaceChildren(el('header', 'lb-head', el('h2', '', 'LEADERBOARD'), button('✕', 'lb-close', closeAll)), note, list);
    board.querySelector<HTMLElement>('.lb-close')?.setAttribute('aria-label', 'Close leaderboard');
    board.hidden = false;

    let entries: LeaderboardEntry[];
    try {
      entries = await service.top(BOARD_SIZE);
    } catch {
      list.replaceChildren(el('li', 'lb-empty', 'The leaderboard could not be loaded. Try again in a moment.'));
      return;
    }
    if (board.hidden || !list.isConnected) return;
    note.textContent =
      source() === 'online'
        ? 'Everyone’s best runs. Tap a vehicle to look closer or take it for a spin.'
        : 'Offline: showing runs from this device. Tap a vehicle to look closer or take it for a spin.';
    if (!entries.length) {
      list.replaceChildren(el('li', 'lb-empty', 'No runs yet. Build something and send it!'));
      return;
    }
    list.replaceChildren(
      ...entries.map((entry, index) => {
        const row = el(
          'li',
          `lb-row${index < 3 ? ' lb-podium' : ''}`,
          el('span', 'lb-rank', String(index + 1)),
          picture(entry.id, entry.build, 72, 54, 'lb-thumb'),
          el('span', 'lb-who', el('b', '', entry.name), el('small', '', describe(entry.build))),
          el('span', 'lb-distance', formatDistance(entry.distance)),
          button('Drive', 'lb-drive', () => drive(entry, row.querySelector<HTMLElement>('small') ?? undefined)),
        );
        row.addEventListener('click', () => openDetail(entry, index + 1));
        return row;
      }),
    );
    paintStill(list);
    const focus = focusId ? entries.findIndex((entry) => entry.id === focusId) : -1;
    if (focus >= 0) openDetail(entries[focus]!, focus + 1);
  }

  function openDetail(entry: LeaderboardEntry, rank: number): void {
    const { build } = entry;
    const canvas = picture(entry.id, build, 280, 200, 'lb-big');
    const note = el('p', 'lb-status');
    const parts: [string, string][] = [
      ['Frame', partName(build.frame)],
      // Only vehicles built before axles were removed have one.
      ...(build.axle ? [['Axles', partName(build.axle)] as [string, string]] : []),
      ['Wheels', partName(build.wheels)],
      ['Junk', build.attachments.length ? `${build.attachments.length} glued on` : 'None'],
    ];
    const share = button('Share', '', () => void shareVehicle(entry, note));
    showCard(
      el('h3', '', `#${rank} · ${entry.name}`),
      canvas,
      el('p', 'lb-score', formatDistance(entry.distance)),
      el('dl', 'lb-parts', ...parts.flatMap(([label, value]) => [el('dt', '', label), el('dd', '', value)])),
      el('p', 'lb-dim', `Sent on ${new Date(entry.createdAt).toLocaleDateString()}`),
      note,
      button('Test drive', 'lb-primary', () => drive(entry, note)),
      el('div', 'lb-buttons', share, button('Back', '', closeModal)),
    );
    paintSpinning(canvas);
  }

  async function shareVehicle(entry: SharedVehicle, note: HTMLElement): Promise<void> {
    const url = `${location.origin}${location.pathname}${shareQuery(entry)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Send-It', text: `Can you beat ${formatDistance(entry.distance)} in ${entry.name}'s vehicle?`, url });
      } else {
        await navigator.clipboard.writeText(url);
        note.textContent = 'Link copied. Anyone who opens it can test drive this vehicle.';
      }
    } catch (error) {
      if ((error as Error | undefined)?.name !== 'AbortError') note.textContent = 'Could not share from this browser.';
    }
  }

  // ------------------------------------------------------------ after a run

  function askToSave(result: RunResult): void {
    const input = el('input', 'lb-name');
    input.maxLength = MAX_NAME_LENGTH;
    input.value = game.settings.playerName;
    input.setAttribute('autocomplete', 'nickname');
    input.enterKeyHint = 'done';
    input.setAttribute('aria-label', 'Your name');
    const note = el('p', 'lb-status');
    let busy = false;

    const save = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      saveButton.disabled = true;
      const name = cleanName(input.value);
      if (!isCleanName(name)) {
        busy = false;
        saveButton.disabled = false;
        note.textContent = 'Please pick a different name.';
        input.focus();
        return;
      }
      try {
        const { entry, rank } = await service.submit({ name, build: result.build, distance: result.distance, trackSeed: result.trackSeed, duration: result.duration });
        if (name !== game.settings.playerName) game.updateSettings({ playerName: name });
        if (game.run?.result !== result) return; // the player has already moved on
        showCard(
          el('h3', '', rank === 1 ? 'New record!' : 'Saved!'),
          el('p', 'lb-score', `#${rank}`),
          el('p', 'lb-dim', `${entry.name} · ${formatDistance(entry.distance)}`),
          ...(source() === 'online' ? [] : [el('p', 'lb-dim', 'Saved on this device. It goes on the online board next time there is a connection.')]),
          button('See the leaderboard', 'lb-primary', () => void openBoard(entry.id)),
          button('Done', '', closeModal),
        );
      } catch {
        busy = false;
        saveButton.disabled = false;
        note.textContent = 'That did not save. Try again.';
      }
    };
    const saveButton = button('Save score', 'lb-primary', () => void save());
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') void save();
    });

    showCard(
      el('h3', '', 'Put it on the leaderboard?'),
      el('p', 'lb-score', formatDistance(result.distance)),
      el('label', 'lb-field', 'Name', input),
      note,
      saveButton,
      button('Not now', '', closeModal),
    );
  }

  function showTestResult(result: RunResult, owner: SharedVehicle): void {
    const beaten = result.distance > owner.distance;
    showCard(
      el('h3', '', beaten ? `You out-sent ${owner.name}!` : `${owner.name} still has it`),
      el('p', 'lb-score', formatDistance(result.distance)),
      el('p', 'lb-dim', `${owner.name} sent this vehicle ${formatDistance(owner.distance)} on the same hill. Test drives are not saved.`),
      button('Go again', 'lb-primary', () => {
        closeModal();
        game.retry();
      }),
      el('div', 'lb-buttons', button('Leaderboard', '', () => void openBoard()), button('Close', '', closeModal)),
    );
  }

  let pending = 0;
  bus.on('run:end', (result) => {
    clearTimeout(pending);
    // Let the results screen land first, then ask.
    pending = window.setTimeout(() => {
      if (game.state !== 'results' || game.run?.result !== result) return;
      if (result.testRun) {
        if (driving) showTestResult(result, driving);
      } else if (result.distance >= 1) {
        askToSave(result);
      }
    }, 700);
  });

  bus.on('run:ready', ({ testRun }) => {
    if (!testRun) driving = null;
    banner.hidden = !driving;
    if (driving) banner.textContent = `Test drive · ${driving.name} sent it ${formatDistance(driving.distance)}`;
  });

  bus.on('state:change', ({ to }) => {
    // `run:end` arrives just before the move to results, so its timer must survive that move.
    if (to !== 'results') {
      clearTimeout(pending);
      closeAll();
    }
    if (to !== 'run') banner.hidden = true;
    if (to === 'menu' || to === 'build') driving = null;
  });

  bus.on('leaderboard:open', ({ entryId }) => void openBoard(entryId));
  modal.addEventListener('click', closeModal);

  // ------------------------------------------------------------ a shared link

  if (shared) {
    // The other areas exist only once start-up has finished.
    window.setTimeout(() => {
      history.replaceState(null, '', location.pathname);
      if (game.state !== 'menu') return;
      const key = 'shared';
      const canvas = picture(key, shared.build, 280, 200, 'lb-big');
      const note = el('p', 'lb-status');
      showCard(
        el('h3', '', `${shared.name} sent you a vehicle`),
        canvas,
        el('p', 'lb-dim', `${describe(shared.build)}. It went ${formatDistance(shared.distance)}. Can you send it further on the same hill?`),
        note,
        button('Test drive', 'lb-primary', () => drive(shared, note)),
        button('Not now', '', () => {
          closeModal();
          freePictures();
        }),
      );
      paintSpinning(canvas);
    }, 0);
  }
}
