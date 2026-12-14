import { CSS_LAYER_ORDER_LINE, FRAMEWORK_LAYER } from './cssLayers.ts';

export type PreviewLayer = 'ac.shared' | 'ac.framework';

export type LayerPreviewPlan = {
  targets: { path: string; layer: PreviewLayer }[];
  designSystem: { path: string; layered: boolean } | null;
  thirdParty: boolean;
};

export type LayerPreviewMode = 'before' | 'after';

export type PropertyChange = { prop: string; before: string; after: string };

export type ChangedElement = { path: string | null; label: string; changes: PropertyChange[] };

export type LayerPreviewReport = { route: string; changed: ChangedElement[] };

export type LayerPreviewFile = { path: string; kind: 'stylesheet' | 'astro' | 'framework' | 'wrapper'; ticked: boolean };

export type LayerRule = {
  layer: PreviewLayer;
  designSystem: { text: string; layered: boolean } | null;
  thirdParty: boolean;
};

export type StyleNode = { parent: number; before: Record<string, string>; after: Record<string, string> };

const SQUASHED_ORDER_LINE = CSS_LAYER_ORDER_LINE.replace(/\s+/g, '');
const LEADING_COMMENT = /\s*(\/\*[\s\S]*?\*\/)/y;
const LEADING_STATEMENT = /\s*(@(charset|import)\b(?:"[^"]*"|'[^']*'|\([^)]*\)|[^;"'(])*;)/iy;
const IMPORT_PARTS = /^@import\s+(url\([^)]*\)|"[^"]*"|'[^']*')([\s\S]*);$/i;
const LAYOUT_GEOMETRY = new Set(['width', 'height', 'inline-size', 'block-size', 'transform-origin', 'perspective-origin']);

export function layerPreviewPlan(files: readonly LayerPreviewFile[]): LayerPreviewPlan {
  const framework = files.find((file) => file.kind === 'framework');
  return {
    targets: files
      .filter((file) => file.ticked && file.kind !== 'wrapper')
      .map((file): LayerPreviewPlan['targets'][number] => ({
        path: file.path,
        layer: file.kind === 'framework' ? 'ac.framework' : 'ac.shared',
      })),
    designSystem: framework ? { path: framework.path, layered: framework.ticked } : null,
    thirdParty: files.some((file) => file.kind === 'wrapper' && file.ticked),
  };
}

export function layerRuleFor(devId: string, plan: LayerPreviewPlan, designSystemText: string | null): LayerRule | null {
  const id = devId.split('?')[0] ?? '';
  const target = plan.targets.find((t) => id.endsWith(`/${t.path}`));
  const layer = target?.layer ?? (plan.thirdParty && id.includes('/node_modules/') ? FRAMEWORK_LAYER : null);
  if (layer !== 'ac.shared' && layer !== 'ac.framework') return null;
  const designSystem =
    plan.designSystem && designSystemText !== null ? { text: designSystemText, layered: plan.designSystem.layered } : null;
  return { layer, designSystem, thirdParty: plan.thirdParty };
}

function splitHead(text: string): { head: { charset: boolean; text: string }[]; body: string } {
  const head: { charset: boolean; text: string }[] = [];
  let at = 0;
  for (;;) {
    LEADING_COMMENT.lastIndex = at;
    LEADING_STATEMENT.lastIndex = at;
    const comment = LEADING_COMMENT.exec(text);
    const statement = comment ? null : LEADING_STATEMENT.exec(text);
    const match = comment ?? statement;
    if (!match?.[1]) break;
    head.push({ charset: statement?.[2]?.toLowerCase() === 'charset', text: match[1] });
    at += match[0].length;
  }
  return { head, body: text.slice(at).trim() };
}

function intoFramework(statement: string): string {
  const parts = IMPORT_PARTS.exec(statement);
  if (!parts || /\blayer\b/i.test(parts[2] ?? '')) return statement;
  return `@import ${parts[1]} layer(${FRAMEWORK_LAYER})${parts[2]};`;
}

export function layerStyleText(text: string, rule: LayerRule): string {
  if (text.replace(/\s+/g, '').includes(SQUASHED_ORDER_LINE)) return text;
  const chunk = rule.layer === 'ac.shared' && rule.designSystem ? rule.designSystem.text.trim() : '';
  const at = chunk ? text.indexOf(chunk) : -1;
  const rest = at < 0 ? text : `${text.slice(0, at)}${text.slice(at + chunk.length)}`;
  const { head, body } = splitHead(rest);
  const out = [
    ...head.filter((h) => h.charset).map((h) => h.text),
    CSS_LAYER_ORDER_LINE,
    ...head.filter((h) => !h.charset).map((h) => (rule.thirdParty ? intoFramework(h.text) : h.text)),
  ];
  if (at >= 0) out.push(rule.designSystem?.layered ? `@layer ${FRAMEWORK_LAYER} {\n${chunk}\n}` : chunk);
  if (body) out.push(`@layer ${rule.layer} {\n${body}\n}`);
  return out.join('\n');
}

function ownChanges(node: StyleNode): Map<string, PropertyChange> {
  const changes = new Map<string, PropertyChange>();
  for (const prop of new Set([...Object.keys(node.before), ...Object.keys(node.after)])) {
    if (LAYOUT_GEOMETRY.has(prop)) continue;
    const before = node.before[prop] ?? '';
    const after = node.after[prop] ?? '';
    if (before !== after) changes.set(prop, { prop, before, after });
  }
  const color = changes.get('color');
  if (!color) return changes;
  for (const [prop, change] of changes) {
    if (prop !== 'color' && prop.endsWith('-color') && change.before === color.before && change.after === color.after) {
      changes.delete(prop);
    }
  }
  return changes;
}

export function diffStyleTree(nodes: readonly StyleNode[]): { index: number; changes: PropertyChange[] }[] {
  const all = nodes.map(ownChanges);
  return nodes.flatMap((node, index) => {
    const parent = all[node.parent];
    const changes = [...(all[index]?.values() ?? [])]
      .filter((c) => {
        const inherited = parent?.get(c.prop);
        return !inherited || inherited.before !== c.before || inherited.after !== c.after;
      })
      .sort((a, b) => (a.prop < b.prop ? -1 : a.prop > b.prop ? 1 : 0));
    return changes.length > 0 ? [{ index, changes }] : [];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseTarget(raw: unknown): LayerPreviewPlan['targets'][number] | null {
  if (!isRecord(raw)) return null;
  const { path, layer } = raw;
  if (typeof path !== 'string') return null;
  return layer === 'ac.shared' || layer === 'ac.framework' ? { path, layer } : null;
}

function parseDesignSystem(raw: unknown): LayerPreviewPlan['designSystem'] | undefined {
  if (raw === null) return null;
  if (!isRecord(raw)) return undefined;
  const { path, layered } = raw;
  return typeof path === 'string' && typeof layered === 'boolean' ? { path, layered } : undefined;
}

export function parseLayerPreviewPlan(raw: unknown): LayerPreviewPlan | null {
  if (!isRecord(raw)) return null;
  const { targets, designSystem, thirdParty } = raw;
  if (!Array.isArray(targets) || typeof thirdParty !== 'boolean') return null;
  const ds = parseDesignSystem(designSystem);
  const parsed = targets.map(parseTarget).filter((t) => t !== null);
  return ds !== undefined && parsed.length === targets.length ? { targets: parsed, designSystem: ds, thirdParty } : null;
}

function parseChange(raw: unknown): PropertyChange | null {
  if (!isRecord(raw)) return null;
  const { prop, before, after } = raw;
  return typeof prop === 'string' && typeof before === 'string' && typeof after === 'string' ? { prop, before, after } : null;
}

function parseChanged(raw: unknown): ChangedElement | null {
  if (!isRecord(raw)) return null;
  const { path, label, changes } = raw;
  if (typeof label !== 'string' || !Array.isArray(changes)) return null;
  return {
    path: typeof path === 'string' ? path : null,
    label,
    changes: changes.map(parseChange).filter((c) => c !== null),
  };
}

export function parseLayerPreviewReport(raw: unknown): LayerPreviewReport | null {
  if (!isRecord(raw)) return null;
  const { route, changed } = raw;
  if (typeof route !== 'string' || !Array.isArray(changed)) return null;
  return { route, changed: changed.map(parseChanged).filter((c) => c !== null) };
}
