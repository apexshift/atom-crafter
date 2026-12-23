import { ATTR, DOM_ID, EVENT } from '../shared/canvasProtocol.js';
import { PATH_ATTR, pathsOf } from './pageModel.js';

const DESIGNER_CLASS = 'atomcrafter-designer';

export type CanvasHideSettings = {
  hiddenPaths: readonly string[];
  showSiteHidden: boolean;
};

const remembered = new WeakMap<Document, CanvasHideSettings>();
const watching = new WeakSet<Document>();

function canvasHideFromUnknown(value: unknown): CanvasHideSettings | null {
  if (value == null || typeof value !== 'object') return null;
  if (!('hiddenPaths' in value)) return null;
  const paths = value.hiddenPaths;
  if (!Array.isArray(paths) || paths.some((path) => typeof path !== 'string')) return null;
  return {
    hiddenPaths: paths.filter((path): path is string => typeof path === 'string'),
    showSiteHidden: 'showSiteHidden' in value && value.showSiteHidden === true,
  };
}

function styleText(showSiteHidden: boolean): string {
  const hide = `html.${DESIGNER_CLASS} [${ATTR.canvasHidden}] { display: none !important; }`;
  if (!showSiteHidden) return hide;
  return [
    `html.${DESIGNER_CLASS} [hidden] {`,
    '  display: revert !important;',
    '  background-image: repeating-linear-gradient(-45deg, rgba(80, 80, 80, 0.22) 0, rgba(80, 80, 80, 0.22) 5px, rgba(255, 255, 255, 0.16) 5px, rgba(255, 255, 255, 0.16) 10px);',
    '  outline: 1px dashed rgba(40, 40, 40, 0.55);',
    '  outline-offset: -1px;',
    '}',
    hide,
  ].join('\n');
}

function draw(doc: Document, settings: CanvasHideSettings): void {
  const designer = doc.documentElement.classList.contains(DESIGNER_CLASS);
  const hidden = new Set(settings.hiddenPaths);
  for (const el of doc.querySelectorAll(`[${PATH_ATTR}]`)) {
    const match = designer && pathsOf(el).some((path) => hidden.has(path));
    el.toggleAttribute(ATTR.canvasHidden, match);
  }
  if (!designer) {
    doc.getElementById(DOM_ID.canvasHideStyle)?.remove();
    return;
  }
  let style = doc.getElementById(DOM_ID.canvasHideStyle);
  if (!style) {
    style = doc.createElement('style');
    style.id = DOM_ID.canvasHideStyle;
    (doc.head || doc.documentElement).appendChild(style);
  }
  style.textContent = styleText(settings.showSiteHidden);
}

export function paintCanvasHide(doc: Document, value: unknown): void {
  const settings = canvasHideFromUnknown(value);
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
