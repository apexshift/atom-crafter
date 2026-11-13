// Column guides live in the design iframe, not on the host. The page's own
// custom properties (`var(--site-margin)`, `var(--site-gutter)`,
// `var(--max-width-main)`) only resolve there. The host posts the settings;
// this paints them when `<html>` carries `atomcrafter-designer` — the class
// frameMode adds to a canvas frame and withholds from the full-site preview.
import { DOM_ID, EVENT } from '../../shared/canvasProtocol.js';
import { columnGuidesFromUnknown, type ColumnGuidesSettings } from '../../shared/columnGuides.js';

const DESIGNER_CLASS = 'atomcrafter-designer';

const remembered = new WeakMap<Document, ColumnGuidesSettings>();
const watching = new WeakSet<Document>();

function ensureStyle(doc: Document): void {
  if (doc.getElementById(DOM_ID.columnGuidesStyle)) return;
  const style = doc.createElement('style');
  style.id = DOM_ID.columnGuidesStyle;
  style.textContent = `
    #${DOM_ID.columnGuides} {
      position: fixed;
      top: 0;
      bottom: 0;
      left: 50%;
      right: auto;
      transform: translateX(-50%);
      z-index: 2147483000;
      display: grid;
      box-sizing: border-box;
      margin: 0;
      pointer-events: none;
    }
    #${DOM_ID.columnGuides} > div { min-width: 0; position: relative; }
    #${DOM_ID.columnGuides} .column-guides_num {
      position: absolute;
      top: 0.25rem;
      left: 0;
      right: 0;
      text-align: center;
      font-size: 0.65rem;
      line-height: 1.2;
      color: white;
      mix-blend-mode: difference;
      pointer-events: none;
    }
  `;
  (doc.head || doc.documentElement).appendChild(style);
}

function draw(doc: Document, settings: ColumnGuidesSettings): void {
  const root = doc.documentElement;
  const existing = doc.getElementById(DOM_ID.columnGuides);
  if (!root.classList.contains(DESIGNER_CLASS) || !settings.visible) {
    existing?.remove();
    return;
  }
  ensureStyle(doc);
  const grid = existing ?? doc.createElement('div');
  if (!existing) {
    grid.id = DOM_ID.columnGuides;
    grid.setAttribute('role', 'img');
    grid.setAttribute('aria-label', 'Column guides');
    grid.style.pointerEvents = 'none';
  }
  // On <body>, so a token defined there is inherited. A fixed box with both
  // left and right pinned takes its width from the frame and ignores
  // max-width; centering a 100% width lets max-width and the side margin apply.
  (doc.body ?? root).appendChild(grid);
  grid.style.setProperty('grid-template-columns', `repeat(${settings.columns}, minmax(0, 1fr))`);
  grid.style.setProperty('gap', settings.gutter);
  grid.style.setProperty('width', '100%');
  grid.style.setProperty('padding-inline', settings.margin);
  grid.style.setProperty('max-width', settings.maxWidth);
  while (grid.childElementCount > settings.columns) grid.lastElementChild?.remove();
  while (grid.childElementCount < settings.columns) grid.appendChild(doc.createElement('div'));
  for (let i = 0; i < grid.childElementCount; i++) {
    const band = grid.children[i];
    if (!band) continue;
    setBand(band, settings.colour, String(settings.opacity));
    let num = band.querySelector('.column-guides_num');
    if (!settings.numbers) {
      num?.remove();
      continue;
    }
    if (!num) {
      num = doc.createElement('span');
      num.className = 'column-guides_num';
      band.appendChild(num);
    }
    num.textContent = String(i + 1);
  }
}

function setBand(band: Element, colour: string, opacity: string): void {
  const style: unknown = Reflect.get(band, 'style');
  if (style == null || typeof style !== 'object' || !('setProperty' in style)) return;
  const set = Reflect.get(style, 'setProperty');
  if (typeof set !== 'function') return;
  set.call(style, 'background', colour);
  set.call(style, 'opacity', opacity);
}

/** Paint `value` into `doc`, or take the grid down. A morph can drop the node; the last settings are put back. */
export function paintColumnGuides(doc: Document, value: unknown): void {
  const settings = columnGuidesFromUnknown(value);
  if (!settings) return;
  remembered.set(doc, settings);
  if (!watching.has(doc)) {
    watching.add(doc);
    doc.addEventListener(EVENT.morphed, () => {
      const current = remembered.get(doc);
      if (current) draw(doc, current);
    });
  }
  draw(doc, settings);
}
