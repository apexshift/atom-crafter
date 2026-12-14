import { DOM_ID, MSG } from '../shared/canvasProtocol.js';
import {
  diffStyleTree,
  layerRuleFor,
  layerStyleText,
  parseLayerPreviewPlan,
  type ChangedElement,
  type LayerPreviewMode,
  type LayerPreviewPlan,
} from '../shared/layerPreview.js';
import { isElement } from './nodeBoxes.js';
import { ownClasses } from './nodeMeasures.js';
import { pathsOf, regions } from './pageModel.js';

type SwappedTag = { before: string; after: string; shown: string };

type Preview = { key: string; tags: Map<HTMLStyleElement, SwappedTag>; changed: Element[] };

const FREEZE_CSS = '*,*::before,*::after{transition:none!important}';
const OUTLINE_CSS = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483646';
const BOX_CSS = 'position:absolute;box-sizing:border-box;outline:2px dashed #f59e0b;outline-offset:-1px';

let preview: Preview | null = null;
let generation = 0;
const designSystemTexts = new Map<string, Promise<string | null>>();

function designSystemText(path: string): Promise<string | null> {
  const known = designSystemTexts.get(path);
  if (known) return known;
  const loading = fetch(`/${path}?direct`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : null))
    .catch(() => null);
  designSystemTexts.set(path, loading);
  return loading;
}

function write(tag: HTMLStyleElement, swap: SwappedTag, text: string): void {
  swap.shown = text;
  if (tag.textContent !== text) tag.textContent = text;
}

function swapTags(plan: LayerPreviewPlan, designSystem: string | null): Map<HTMLStyleElement, SwappedTag> {
  const tags = new Map<HTMLStyleElement, SwappedTag>();
  for (const tag of document.querySelectorAll<HTMLStyleElement>('style[data-vite-dev-id]')) {
    const rule = layerRuleFor(tag.getAttribute('data-vite-dev-id') ?? '', plan, designSystem);
    const before = tag.textContent ?? '';
    const after = rule ? layerStyleText(before, rule) : before;
    if (after !== before) tags.set(tag, { before, after, shown: before });
  }
  return tags;
}

function showMode(tags: Map<HTMLStyleElement, SwappedTag>, mode: LayerPreviewMode): void {
  for (const [tag, swap] of tags) write(tag, swap, mode === 'after' ? swap.after : swap.before);
}

function outlineLayer(): HTMLElement {
  const existing = document.getElementById(DOM_ID.layerPreviewOutlines);
  if (existing) return existing;
  const layer = document.createElement('div');
  layer.id = DOM_ID.layerPreviewOutlines;
  layer.style.cssText = OUTLINE_CSS;
  document.documentElement.appendChild(layer);
  return layer;
}

function drawOutlines(): void {
  if (!preview) return;
  const boxes = preview.changed.flatMap((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return [];
    const box = document.createElement('div');
    box.style.cssText = `${BOX_CSS};left:${r.left + window.scrollX}px;top:${r.top + window.scrollY}px;width:${r.width}px;height:${r.height}px`;
    return [box];
  });
  outlineLayer().replaceChildren(...boxes);
}

function restore(): void {
  if (!preview) return;
  for (const [tag, swap] of preview.tags) {
    if (tag.textContent === swap.shown) tag.textContent = swap.before;
  }
  preview = null;
  document.getElementById(DOM_ID.layerPreviewOutlines)?.remove();
  window.removeEventListener('resize', drawOutlines);
}

function snapshot(elements: readonly Element[]): Record<string, string>[] {
  return elements.map((el) => {
    const style = getComputedStyle(el);
    const out: Record<string, string> = {};
    for (let i = 0; i < style.length; i++) {
      const prop = style.item(i);
      out[prop] = style.getPropertyValue(prop);
    }
    return out;
  });
}

function pathIndex(): Map<Element, string> {
  const index = new Map<Element, string>();
  for (const [path, runs] of regions) {
    for (const run of runs) {
      for (const node of run) {
        if (!isElement(node)) continue;
        const had = index.get(node);
        if (had === undefined || had.length < path.length) index.set(node, path);
      }
    }
  }
  return index;
}

function labelOf(el: Element): string {
  return [el.tagName.toLowerCase(), ...ownClasses(el).slice(0, 2)].join('.');
}

function measure(tags: Map<HTMLStyleElement, SwappedTag>): { changed: Element[]; report: ChangedElement[] } {
  const elements = [document.body, ...document.body.querySelectorAll('*')];
  const position = new Map(elements.map((el, i) => [el, i]));
  const freeze = document.createElement('style');
  freeze.id = DOM_ID.layerPreviewFreeze;
  freeze.textContent = FREEZE_CSS;
  document.head.appendChild(freeze);
  showMode(tags, 'before');
  const before = snapshot(elements);
  showMode(tags, 'after');
  const after = snapshot(elements);
  const diff = diffStyleTree(
    elements.map((el, i) => ({
      parent: el.parentElement ? (position.get(el.parentElement) ?? -1) : -1,
      before: before[i] ?? {},
      after: after[i] ?? {},
    })),
  );
  freeze.remove();
  const paths = pathIndex();
  const changed = diff.flatMap((d) => {
    const el = elements[d.index];
    return el ? [{ el, changes: d.changes }] : [];
  });
  return {
    changed: changed.map((c) => c.el),
    report: changed.map((c) => ({ path: paths.get(c.el) ?? pathsOf(c.el)[0] ?? null, label: labelOf(c.el), changes: c.changes })),
  };
}

export async function applyLayerPreview(rawPlan: unknown, mode: LayerPreviewMode): Promise<void> {
  const plan = parseLayerPreviewPlan(rawPlan);
  const key = plan ? JSON.stringify(plan) : '';
  const gen = ++generation;
  if (plan && preview?.key === key) {
    showMode(preview.tags, mode);
    drawOutlines();
    return;
  }
  restore();
  if (!plan || !document.body) return;
  const designSystem = plan.designSystem ? await designSystemText(plan.designSystem.path) : null;
  if (gen !== generation) return;
  const tags = swapTags(plan, designSystem);
  const { changed, report } = measure(tags);
  preview = { key, tags, changed };
  showMode(tags, mode);
  drawOutlines();
  window.addEventListener('resize', drawOutlines);
  window.parent.postMessage({ type: MSG.layerPreviewReport, route: location.pathname, changed: report }, '*');
}
