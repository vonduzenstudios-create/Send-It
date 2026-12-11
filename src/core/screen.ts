/**
 * Keeps the game full screen and upright on phones.
 *
 * Browsers only let a page go full screen, or lock the screen's rotation,
 * from a tap. So on a phone every tap that finds the page out of full screen
 * asks for it again, and then asks for the rotation to be locked to portrait.
 * Android Chrome does both. iPhone Safari does neither for an ordinary page
 * (it has no full screen for pages and no rotation lock at all); there the
 * page works best added to the Home Screen (see the manifest and the
 * apple-mobile-web-app tags in index.html), which hides the browser bars.
 *
 * Wherever the rotation cannot be locked and the phone is held sideways, a
 * "turn your phone" card covers the game and the game is paused until the
 * phone is upright again. Desktops are left alone: they get the portrait
 * column from style.css.
 */

export interface ScreenGuard {
  /** True while the phone is held sideways and the game should not move. */
  readonly paused: boolean;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
};
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type LockableOrientation = ScreenOrientation & { lock?: (orientation: string) => Promise<void> };

/** True on phones and tablets: a finger is the main pointer. */
function isTouchDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches;
}

/** Launched from the Home Screen (no browser bars to get rid of). */
function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function fullscreenElement(): Element | null {
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function canGoFullscreen(): boolean {
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

function requestFullscreen(): Promise<void> {
  const root = document.documentElement as FullscreenElement;
  try {
    if (root.requestFullscreen) return root.requestFullscreen({ navigationUI: 'hide' });
    if (root.webkitRequestFullscreen) return Promise.resolve(root.webkitRequestFullscreen());
  } catch {
    // Refused (not a tap the browser counts, or not allowed here): try again on the next tap.
  }
  return Promise.resolve();
}

function lockPortrait(): void {
  const orientation = screen.orientation as LockableOrientation | undefined;
  if (!orientation?.lock) return;
  orientation.lock('portrait').catch(() => {
    // Not supported (iPhone, desktops) or not full screen yet: the turn-your-phone card covers it.
  });
}

function buildRotateCard(): HTMLElement {
  const card = document.createElement('div');
  card.id = 'rotate-card';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-label', 'Turn your phone upright to keep playing');
  card.innerHTML = `
    <svg class="rotate-phone" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="20" y="6" width="24" height="44" rx="4" fill="none" stroke="currentColor" stroke-width="3.5"/>
      <circle cx="32" cy="43" r="2.2" fill="currentColor"/>
      <path d="M10 46 a22 22 0 0 0 16 12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
      <path d="M24 53 l3 5 -5 2" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <p class="rotate-title">Turn it upright!</p>
    <p class="rotate-sub">Send-It only plays tall. The game is paused.</p>`;
  return card;
}

export function createScreenGuard(): ScreenGuard {
  const touch = isTouchDevice();
  const landscape = window.matchMedia('(orientation: landscape)');
  const card = buildRotateCard();
  document.body.appendChild(card);

  let paused = false;
  const refresh = (): void => {
    paused = touch && landscape.matches;
    document.body.classList.toggle('sideways', paused);
  };
  refresh();
  landscape.addEventListener?.('change', refresh);
  window.addEventListener('resize', refresh);
  window.addEventListener('orientationchange', refresh);

  if (touch) {
    // Every tap that finds the page out of full screen asks again; once it is in, lock the rotation.
    const onGesture = (): void => {
      if (fullscreenElement()) {
        lockPortrait();
        return;
      }
      if (isInstalled() || !canGoFullscreen()) {
        lockPortrait();
        return;
      }
      void requestFullscreen().then(lockPortrait, () => undefined);
    };
    window.addEventListener('pointerup', onGesture, { passive: true });
    document.addEventListener('fullscreenchange', () => {
      if (fullscreenElement()) lockPortrait();
    });
  }

  return {
    get paused() {
      return paused;
    },
  };
}
