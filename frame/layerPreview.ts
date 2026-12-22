import {
  asPreviewWraps,
  diffStyleSnapshots,
  LAYER_PREVIEW_OUTLINE,
  PREVIEW_PROPS,
  wrapCompiledCss,
  wrapMatches,
  type LayerPreviewWrap,
  type PreviewFace,
  type StyleSnapshot,
} from '../shared/layerPreview.js';
import { MSG } from '../shared/canvasProtocol.js';
import { PATH_ATTR, pathsOf } from './pageModel.js';

const OUTLINE_ATTR = 'data-atom-layer-changed';
const OUTLINE_STYLE_ID = 'atom-layer-preview-outline';

const originals = new Map<string, string>();
let lastRequestId = -1;
let token = 0;

type PreviewMessage = {
  requestId?: number;
  face?: string;
  wraps?: unknown;
};

function afterPaint(fn: () => void): void {
  requestAnimationFrame(() => {
    requestAnimationFrame(fn);
  });
}

function restoreAll(): void {
  const tags = document.querySelectorAll('style[data-vite-dev-id]');
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]!;
    const id = tag.getAttribute('data-vite-dev-id') || '';
    const original = originals.get(id);
    if (original != null) tag.textContent = original;
  }
}

function remember(tag: Element): string {
  const id = tag.getAttribute('data-vite-dev-id') || '';
  const current = tag.textContent ?? '';
  const held = originals.get(id);
  if (held == null || !current.includes('@layer ac.reset')) {
    originals.set(id, current);
    return current;
  }
  return held;
}

function applyWraps(wraps: readonly LayerPreviewWrap[]): void {
  const tags = document.querySelectorAll('style[data-vite-dev-id]');
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]!;
    const id = tag.getAttribute('data-vite-dev-id') || '';
    const original = remember(tag);
    const wrap = wrapMatches(id, wraps);
    tag.textContent = wrap ? wrapCompiledCss(original, wrap.layer) : original;
  }
}

function applyFace(face: PreviewFace, wraps: readonly LayerPreviewWrap[]): void {
  if (face === 'before') restoreAll();
  else applyWraps(wraps);
}

function snapshot(): StyleSnapshot {
  const styles: StyleSnapshot['styles'] = {};
  const parents: StyleSnapshot['parents'] = {};
  const tags: StyleSnapshot['tags'] = {};
  const nodes = document.querySelectorAll(`[${PATH_ATTR}]`);
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i]!;
    const path = pathsOf(el)[0];
    if (!path) continue;
    const cs = getComputedStyle(el);
    const props: Record<string, string> = {};
    for (const prop of PREVIEW_PROPS) {
      props[prop] = cs.getPropertyValue(prop);
    }
    styles[path] = props;
    tags[path] = el.tagName.toLowerCase();
    const parentEl = el.parentElement ? el.parentElement.closest(`[${PATH_ATTR}]`) : null;
    parents[path] = parentEl ? pathsOf(parentEl)[0] ?? null : null;
  }
  return { styles, parents, tags };
}

function paintOutlines(paths: readonly string[]): void {
  const marked = document.querySelectorAll(`[${OUTLINE_ATTR}]`);
  for (let i = 0; i < marked.length; i++) marked[i]!.removeAttribute(OUTLINE_ATTR);
  const nodes = document.querySelectorAll(`[${PATH_ATTR}]`);
  for (const path of paths) {
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i]!;
      if (pathsOf(el).includes(path)) el.setAttribute(OUTLINE_ATTR, '');
    }
  }
  let tag = document.getElementById(OUTLINE_STYLE_ID);
  if (!tag) {
    const created = document.createElement('style');
    created.id = OUTLINE_STYLE_ID;
    document.head.appendChild(created);
    tag = created;
  }
  tag.textContent = `[${OUTLINE_ATTR}]{outline:2px solid ${LAYER_PREVIEW_OUTLINE};outline-offset:2px;}`;
}

function clearOutlines(): void {
  const marked = document.querySelectorAll(`[${OUTLINE_ATTR}]`);
  for (let i = 0; i < marked.length; i++) marked[i]!.removeAttribute(OUTLINE_ATTR);
  document.getElementById(OUTLINE_STYLE_ID)?.remove();
}

function report(
  requestId: number,
  payload: { changes: ReturnType<typeof diffStyleSnapshots> } | { error: true },
): void {
  window.parent.postMessage({ type: MSG.layerPreviewResult, requestId, ...payload }, '*');
}

function runCompare(requestId: number, wraps: readonly LayerPreviewWrap[], face: PreviewFace): void {
  const mine = ++token;
  applyFace('before', wraps);
  afterPaint(() => {
    if (mine !== token) return;
    const before = snapshot();
    applyWraps(wraps);
    afterPaint(() => {
      if (mine !== token) return;
      const after = snapshot();
      if (Object.keys(before.tags).length === 0 && Object.keys(after.tags).length === 0) {
        clearOutlines();
        report(requestId, { error: true });
        return;
      }
      const changes = diffStyleSnapshots(before, after);
      applyFace(face, wraps);
      paintOutlines(changes.map((change) => change.path));
      report(requestId, { changes });
    });
  });
}

function clearPreview(): void {
  token += 1;
  lastRequestId = -1;
  restoreAll();
  originals.clear();
  clearOutlines();
}

export function applyLayerPreview(msg: PreviewMessage): void {
  const faceRaw = msg.face;
  if (faceRaw === 'clear') {
    clearPreview();
    return;
  }
  const face: PreviewFace = faceRaw === 'before' ? 'before' : 'after';
  const wraps = asPreviewWraps(msg.wraps);
  const requestId = typeof msg.requestId === 'number' ? msg.requestId : 0;
  if (requestId !== lastRequestId) {
    lastRequestId = requestId;
    runCompare(requestId, wraps, face);
    return;
  }
  applyFace(face, wraps);
}
