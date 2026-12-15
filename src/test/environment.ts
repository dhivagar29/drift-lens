/**
 * Browser APIs that jsdom lacks, implemented just far enough for component tests:
 * a `matchMedia` driven by a configurable viewport, and modal `<dialog>` methods.
 */

interface Viewport {
  widthPx: number;
  colorScheme: 'light' | 'dark';
  reducedMotion: boolean;
}

const DEFAULT_VIEWPORT: Viewport = { widthPx: 1440, colorScheme: 'light', reducedMotion: false };
const REM_PX = 16;

let viewport: Viewport = { ...DEFAULT_VIEWPORT };
const queries = new Set<FakeMediaQueryList>();

function evaluate(query: string): boolean {
  const width = /\((min|max)-width:\s*([\d.]+)(px|rem)\)/.exec(query);
  if (width) {
    const [, bound, amount, unit] = width;
    const px = Number(amount) * (unit === 'rem' ? REM_PX : 1);
    return bound === 'min' ? viewport.widthPx >= px : viewport.widthPx <= px;
  }
  if (query.includes('prefers-color-scheme: dark')) return viewport.colorScheme === 'dark';
  if (query.includes('prefers-color-scheme: light')) return viewport.colorScheme === 'light';
  if (query.includes('prefers-reduced-motion: reduce')) return viewport.reducedMotion;
  return false;
}

class FakeMediaQueryList extends EventTarget implements MediaQueryList {
  readonly media: string;
  matches: boolean;
  onchange: ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null = null;

  constructor(media: string) {
    super();
    this.media = media;
    this.matches = evaluate(media);
  }

  refresh(): void {
    const next = evaluate(this.media);
    if (next === this.matches) return;
    this.matches = next;
    this.dispatchEvent(Object.assign(new Event('change'), { matches: next, media: this.media }));
  }

  addListener(listener: (event: MediaQueryListEvent) => void): void {
    this.addEventListener('change', listener as EventListener);
  }

  removeListener(listener: (event: MediaQueryListEvent) => void): void {
    this.removeEventListener('change', listener as EventListener);
  }
}

export function installMatchMedia(): void {
  window.matchMedia = (media: string) => {
    const list = new FakeMediaQueryList(media);
    queries.add(list);
    return list;
  };
}

/** Changes the simulated viewport and notifies every media query whose result flips. */
export function setViewport(next: Partial<Viewport>): void {
  viewport = { ...viewport, ...next };
  queries.forEach((list) => {
    list.refresh();
  });
}

export function resetViewport(): void {
  viewport = { ...DEFAULT_VIEWPORT };
  queries.clear();
}

export function installDialogPolyfill(): void {
  const proto = HTMLDialogElement.prototype;
  if (typeof proto.showModal === 'function' && typeof proto.close === 'function') return;
  proto.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
