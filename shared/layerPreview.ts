import { CASCADE_LAYER_ORDER, FRAMEWORK_LAYER, SHARED_LAYER } from './cascadeLayers.ts';
import { MSG } from './canvasProtocol.ts';
import type { LayerUpgradeItem } from './layerUpgrade.ts';

export const PREVIEW_TIMEOUT_MS = 4000;

export const PREVIEW_FAIL_MESSAGE = 'This page could not be compared.';

export const LAYER_PREVIEW_OUTLINE = '#ff5a1f';

export const PREVIEW_PROPS = [
  'color',
  'background-color',
  'background-image',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-width',
  'font-size',
  'font-weight',
  'font-family',
  'opacity',
  'box-shadow',
  'text-decoration-line',
  'display',
] as const;

export type PreviewFace = 'before' | 'after';

export type LayerPreviewWrap = { match: string; layer: 'shared' | 'framework' };

export type PreviewChange = {
  path: string;
  tag: string;
  properties: readonly string[];
};

export type StyleSnapshot = {
  styles: Record<string, Record<string, string>>;
  parents: Record<string, string | null>;
  tags: Record<string, string>;
};

export type PreviewView =
  | { status: 'off'; requestId: number }
  | { status: 'comparing'; requestId: number; face: PreviewFace }
  | { status: 'ready'; requestId: number; face: PreviewFace; changes: readonly PreviewChange[] }
  | { status: 'failed'; requestId: number; face: PreviewFace; message: string };

const ORDER_LINE = `@layer ${CASCADE_LAYER_ORDER};`;

export function isLayeredCompiledCss(css: string): boolean {
  return /@layer\s+ac\.reset/.test(css);
}

export function wrapCompiledCss(css: string, layer: 'shared' | 'framework'): string {
  if (isLayeredCompiledCss(css)) return css;
  const name = layer === 'framework' ? FRAMEWORK_LAYER : SHARED_LAYER;
  return `${ORDER_LINE}\n@layer ${name} {\n${css}\n}`;
}

export function wrapMatches(viteId: string, wraps: readonly LayerPreviewWrap[]): LayerPreviewWrap | null {
  const id = viteId.replace(/\\/g, '/');
  let best: LayerPreviewWrap | null = null;
  for (const wrap of wraps) {
    const needle = wrap.match.replace(/\\/g, '/');
    if (!needle || !id.includes(needle)) continue;
    if (!best || needle.length > best.match.length) best = wrap;
  }
  return best;
}

export function previewWrapsOf(
  items: readonly LayerUpgradeItem[],
  ticked: ReadonlySet<string>,
): LayerPreviewWrap[] {
  const wraps: LayerPreviewWrap[] = [];
  for (const item of items) {
    if (!ticked.has(item.id)) continue;
    switch (item.kind) {
      case 'stylesheet':
        wraps.push({ match: item.rel, layer: item.layer });
        break;
      case 'style-block':
        wraps.push({
          match: `${item.rel}?astro&type=style&index=${item.index}&`,
          layer: 'shared',
        });
        break;
      case 'third-party':
        wraps.push({ match: item.spec, layer: 'framework' });
        break;
      default: {
        const _exhaustive: never = item;
        return _exhaustive;
      }
    }
  }
  return wraps;
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

function followsColor(prop: string, before: Record<string, string>, after: Record<string, string>): boolean {
  if (prop === 'color' || prop === 'background-color') return false;
  if (!prop.endsWith('-color')) return false;
  return before[prop] === before['color'] && after[prop] === after['color'];
}

function isEcho(
  path: string,
  prop: string,
  afterValue: string,
  snapshot: StyleSnapshot,
  changed: ReadonlySet<string>,
): boolean {
  const parent = snapshot.parents[path];
  if (!parent) return false;
  if (!changed.has(`${parent}\0${prop}`)) return false;
  return snapshot.styles[parent]?.[prop] === afterValue;
}

export function diffStyleSnapshots(before: StyleSnapshot, after: StyleSnapshot): PreviewChange[] {
  const changed = new Set<string>();
  const paths = new Set([...Object.keys(before.styles), ...Object.keys(after.styles)]);
  for (const path of paths) {
    const prev = before.styles[path] ?? {};
    const next = after.styles[path] ?? {};
    for (const prop of PREVIEW_PROPS) {
      if ((prev[prop] ?? '') === (next[prop] ?? '')) continue;
      changed.add(`${path}\0${prop}`);
    }
  }
  const grouped = new Map<string, string[]>();
  for (const key of changed) {
    const split = key.indexOf('\0');
    const path = key.slice(0, split);
    const prop = key.slice(split + 1);
    const prev = before.styles[path] ?? {};
    const next = after.styles[path] ?? {};
    if (followsColor(prop, prev, next)) continue;
    if (isEcho(path, prop, next[prop] ?? '', after, changed)) continue;
    const list = grouped.get(path) ?? [];
    list.push(prop);
    grouped.set(path, list);
  }
  const changes: PreviewChange[] = [];
  for (const [path, properties] of grouped) {
    if (properties.length === 0) continue;
    changes.push({
      path,
      tag: after.tags[path] ?? before.tags[path] ?? 'element',
      properties: unique(properties),
    });
  }
  return changes;
}

export function idlePreview(): PreviewView {
  return { status: 'off', requestId: 0 };
}

export function beginPreview(view: PreviewView): PreviewView {
  return { status: 'comparing', requestId: view.requestId + 1, face: 'after' };
}

export function setPreviewFace(view: PreviewView, face: PreviewFace): PreviewView {
  switch (view.status) {
    case 'off':
      return view;
    case 'comparing':
    case 'ready':
    case 'failed':
      return { ...view, face };
    default: {
      const _exhaustive: never = view;
      return _exhaustive;
    }
  }
}

export function receivePreviewResult(
  view: PreviewView,
  requestId: number,
  changes: readonly PreviewChange[] | null,
): PreviewView {
  if (view.status === 'off' || view.requestId !== requestId) return view;
  if (changes == null) {
    return { status: 'failed', requestId, face: view.face, message: PREVIEW_FAIL_MESSAGE };
  }
  return { status: 'ready', requestId, face: view.face, changes };
}

export function failPreview(view: PreviewView, requestId: number): PreviewView {
  if (view.status !== 'comparing' || view.requestId !== requestId) return view;
  return { status: 'failed', requestId, face: view.face, message: PREVIEW_FAIL_MESSAGE };
}

export function stopPreview(view: PreviewView): PreviewView {
  return { status: 'off', requestId: view.requestId };
}

export function parsePreviewResult(
  data: unknown,
): { requestId: number; changes: readonly PreviewChange[] | null } | null {
  if (typeof data !== 'object' || data === null) return null;
  if (Reflect.get(data, 'type') !== MSG.layerPreviewResult) return null;
  const requestId = Reflect.get(data, 'requestId');
  if (typeof requestId !== 'number') return null;
  if (Reflect.get(data, 'error') === true) return { requestId, changes: null };
  const raw = Reflect.get(data, 'changes');
  if (!Array.isArray(raw)) return { requestId, changes: null };
  const changes: PreviewChange[] = [];
  for (const row of raw) {
    if (typeof row !== 'object' || row === null) continue;
    const path = Reflect.get(row, 'path');
    const tag = Reflect.get(row, 'tag');
    const properties = Reflect.get(row, 'properties');
    if (typeof path !== 'string' || typeof tag !== 'string' || !Array.isArray(properties)) continue;
    const props = properties.filter((item): item is string => typeof item === 'string');
    if (props.length === 0) continue;
    changes.push({ path, tag, properties: unique(props) });
  }
  return { requestId, changes };
}

export function asPreviewWraps(value: unknown): LayerPreviewWrap[] {
  if (!Array.isArray(value)) return [];
  const wraps: LayerPreviewWrap[] = [];
  for (const row of value) {
    if (typeof row !== 'object' || row === null) continue;
    const match = Reflect.get(row, 'match');
    const layer = Reflect.get(row, 'layer');
    if (typeof match !== 'string' || match === '') continue;
    if (layer !== 'shared' && layer !== 'framework') continue;
    wraps.push({ match, layer });
  }
  return wraps;
}
