// One property preview on the canvas element the style panel is editing.
// The slot remembers the inline value from before the preview, so a later
// arrow replaces the shown value and a clear puts that inline value back.
// Nothing here writes a stylesheet.

import { firstElementFor } from './nodeMeasures.js';

type PreviewSlot = {
  el: HTMLElement;
  prop: string;
  committed: string | null;
  priority: string;
};

let slot: PreviewSlot | null = null;

function restore(): void {
  const current = slot;
  slot = null;
  if (!current?.el.isConnected) return;
  if (current.committed == null) current.el.style.removeProperty(current.prop);
  else current.el.style.setProperty(current.prop, current.committed, current.priority);
}

/** Show `value` for `prop` on the element at `path`. An empty field clears the one slot. */
export function applyCanvasStylePreview(path: string, prop: string, value: string): void {
  if (path === '' || prop === '' || value === '') {
    restore();
    return;
  }
  const el = firstElementFor(path);
  if (!(el instanceof HTMLElement)) {
    restore();
    return;
  }
  if (slot && (slot.el !== el || slot.prop !== prop)) restore();
  if (!slot) {
    const committed = el.style.getPropertyValue(prop);
    const priority = el.style.getPropertyPriority(prop);
    const had = committed !== '' || priority !== '';
    slot = { el, prop, committed: had ? committed : null, priority };
  }
  el.style.setProperty(prop, value, 'important');
}
