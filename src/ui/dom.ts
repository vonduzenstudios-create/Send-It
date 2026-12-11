/** Small DOM helpers shared by the screens. */

export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A screen: a full-size layer that is shown or hidden as a whole. */
export function createScreen(parent: HTMLElement, className: string, html: string): HTMLElement {
  const element = document.createElement('div');
  element.className = `screen ${className}`;
  element.innerHTML = html;
  parent.append(element);
  return element;
}

export const show = (element: HTMLElement, on: boolean): void => void element.classList.toggle('is-on', on);

/** The one element matching `selector`, or a loud error while developing. */
export function $<T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string): T {
  const found = parent.querySelector<T>(selector);
  if (!found) throw new Error(`UI element not found: ${selector}`);
  return found;
}

export type ActionHandler = (element: HTMLElement) => void;

/** Buttons carry `data-action="name"`; one listener on the root dispatches them. */
export function createActions(root: HTMLElement, onAny: () => void): { on(name: string, handler: ActionHandler): void } {
  const handlers = new Map<string, ActionHandler>();
  root.addEventListener('click', (event) => {
    const element = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
    const name = element?.dataset.action;
    if (!element || !name || element.hasAttribute('disabled')) return;
    onAny();
    handlers.get(name)?.(element);
  });
  return { on: (name, handler) => void handlers.set(name, handler) };
}

const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  follow: svg('<path d="M3 17h18"/><rect x="6" y="9" width="12" height="5" rx="1.5"/><circle cx="9" cy="17" r="1.6"/><circle cx="15" cy="17" r="1.6"/>'),
  directed: svg('<rect x="3" y="8" width="12" height="10" rx="2"/><path d="M15 12l6-3v8l-6-3"/><path d="M5 8l2-4M10 8l2-4"/>'),
  free: svg('<path d="M12 3v18M3 12h18"/><path d="M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>'),
  recenter: svg('<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/><circle cx="12" cy="12" r="2.4"/>'),
  menu: svg('<path d="M5 7h14M5 12h14M5 17h14"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  undo: svg('<path d="M4 9h10a6 6 0 010 12H9"/><path d="M8 5L4 9l4 4"/>'),
  view: svg('<circle cx="12" cy="12" r="3"/><path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>'),
  finger: svg('<path d="M9 13V4.5a1.75 1.75 0 013.5 0V11"/><path d="M12.5 11V9.5a1.6 1.6 0 013.2 0V12"/><path d="M15.7 12v-1a1.6 1.6 0 013.2 0v4.5c0 3.5-2.4 6-5.9 6-2.7 0-4.3-1.2-5.6-3.4L5 14.6c-.6-1.1.9-2.300 2-1.200L9 15"/>'),
  truck: svg('<path d="M2 16V8h11v8"/><path d="M13 11h4l3 3v2h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>'),
  trophy: svg('<path d="M8 4h8v5a4 4 0 01-8 0V4z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 20h8"/>'),
  gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>'),
} as const;
