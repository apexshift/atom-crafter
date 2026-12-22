import postcss, { type AtRule, type ChildNode, type Declaration, type Rule } from 'postcss';
import {
  CASCADE_LAYER_ORDER,
  FRAMEWORK_LAYER,
  RESET_LAYER,
  SHARED_LAYER,
  THEME_LAYER,
  type LooseLayer,
} from '../../shared/cascadeLayers.ts';

export type { LooseLayer };

type ImportRef = { url: string; quote: "'" | '"'; layer: string | null; payload: boolean };

function layerKey(params: string): string {
  return params.replace(/\s+/g, '').toLowerCase();
}

function basename(url: string): string {
  const clean = url.split('?')[0]?.split('#')[0]?.replace(/\\/g, '/') ?? url;
  const slash = clean.lastIndexOf('/');
  return slash === -1 ? clean : clean.slice(slash + 1);
}

function isPayloadBase(name: string): boolean {
  return name === 'design-system.css' || name === 'framework.css';
}

export function readCssImport(params: string): { url: string; quote: "'" | '"'; layer: string | null } | null {
  let rest = params.trim();
  if (rest.startsWith('url(')) {
    rest = rest.slice(4).trim();
    if (rest.endsWith(')')) rest = rest.slice(0, -1).trim();
  }
  const quote = rest[0];
  if (quote !== "'" && quote !== '"') return null;
  const end = rest.indexOf(quote, 1);
  if (end < 1) return null;
  const url = rest.slice(1, end);
  const after = rest.slice(end + 1);
  const named = /layer\(\s*([^)]+?)\s*\)/.exec(after);
  return { url, quote, layer: named?.[1]?.trim() ?? null };
}

function isHiddenReset(node: ChildNode): boolean {
  if (node.type !== 'rule') return false;
  if (node.selector.replace(/\s+/g, '') !== '[hidden]') return false;
  const decls = node.nodes?.filter((child) => child.type === 'decl') ?? [];
  if (decls.length !== 1) return false;
  const decl = decls[0];
  if (!decl || decl.type !== 'decl') return false;
  return decl.prop.toLowerCase() === 'display' && decl.value.trim() === 'none' && decl.important === true;
}

function layerBlock(name: string, after: string): AtRule {
  const at = postcss.atRule({ name: 'layer', params: name });
  at.nodes = [];
  at.raws.between = ' ';
  at.raws.after = after;
  return at;
}

function leading(node: ChildNode): void {
  node.raws.before = '\n';
}

function hiddenRule(): Rule {
  const rule = postcss.rule({ selector: '[hidden]' });
  rule.nodes = [];
  rule.raws.between = ' ';
  rule.raws.after = ' ';
  rule.raws.semicolon = true;
  rule.raws.before = '\n  ';
  const decl: Declaration = postcss.decl({ prop: 'display', value: 'none', important: true });
  decl.raws.before = ' ';
  rule.append(decl);
  return rule;
}

function pushLoose(bucket: ChildNode[], node: ChildNode): void {
  bucket.push(node.clone());
}

export function layerStylesheetText(css: string, extraImports: readonly string[], loose: LooseLayer): string | null {
  let root;
  try {
    root = postcss.parse(css);
  } catch {
    return null;
  }
  const charset: ChildNode[] = [];
  const plainImports: ImportRef[] = [];
  const payloadImports: ImportRef[] = [];
  const shared: ChildNode[] = [];
  const framework: ChildNode[] = [];
  const looseBucket = loose === 'framework' ? framework : shared;

  const takeImport = (params: string): void => {
    const parsed = readCssImport(params);
    if (!parsed) {
      pushLoose(looseBucket, postcss.atRule({ name: 'import', params }));
      return;
    }
    const payload = isPayloadBase(basename(parsed.url));
    const ref = { ...parsed, payload };
    if (payload) payloadImports.push(ref);
    else plainImports.push(ref);
  };

  root.each((node) => {
    if (node.type === 'atrule' && node.name.toLowerCase() === 'charset') {
      charset.push(node.clone());
      return;
    }
    if (node.type === 'atrule' && node.name.toLowerCase() === 'import') {
      takeImport(node.params);
      return;
    }
    if (node.type === 'atrule' && node.name.toLowerCase() === 'layer' && !node.nodes) {
      if (layerKey(node.params) === layerKey(CASCADE_LAYER_ORDER)) return;
      pushLoose(looseBucket, node);
      return;
    }
    if (node.type === 'atrule' && node.name.toLowerCase() === 'layer' && node.nodes) {
      const name = node.params.trim();
      if (name === RESET_LAYER) {
        node.each((child) => {
          if (!isHiddenReset(child)) pushLoose(shared, child);
        });
        return;
      }
      if (name === THEME_LAYER) {
        node.each((child) => pushLoose(shared, child));
        return;
      }
      if (name === FRAMEWORK_LAYER) {
        node.each((child) => {
          if (child.type === 'atrule' && child.name.toLowerCase() === 'import') takeImport(child.params);
          else pushLoose(framework, child);
        });
        return;
      }
      if (name === SHARED_LAYER) {
        node.each((child) => pushLoose(shared, child));
        return;
      }
    }
    if (isHiddenReset(node)) return;
    pushLoose(looseBucket, node);
  });

  for (const url of extraImports) {
    if (payloadImports.some((item) => basename(item.url) === basename(url))) continue;
    payloadImports.push({ url, quote: "'", layer: FRAMEWORK_LAYER, payload: true });
  }

  const out = postcss.root();
  for (const node of charset) out.append(node);
  const order = postcss.atRule({ name: 'layer', params: CASCADE_LAYER_ORDER });
  if (charset.length > 0) leading(order);
  out.append(order);
  const emitImport = (item: ImportRef, forceLayer: string | null): void => {
    const layer = forceLayer ?? item.layer;
    const suffix = layer ? ` layer(${layer})` : '';
    const at = postcss.atRule({ name: 'import', params: `${item.quote}${item.url}${item.quote}${suffix}` });
    leading(at);
    out.append(at);
  };
  for (const item of payloadImports) emitImport(item, FRAMEWORK_LAYER);
  for (const item of plainImports) emitImport(item, null);

  const reset = layerBlock(RESET_LAYER, '\n');
  leading(reset);
  reset.append(hiddenRule());
  out.append(reset);

  if (framework.length > 0) {
    const block = layerBlock(FRAMEWORK_LAYER, '\n');
    leading(block);
    for (const node of framework) {
      if (!node.raws.before) node.raws.before = '\n  ';
      block.append(node);
    }
    out.append(block);
  }

  const theme = layerBlock(THEME_LAYER, '');
  leading(theme);
  out.append(theme);

  if (shared.length > 0) {
    const block = layerBlock(SHARED_LAYER, '\n');
    leading(block);
    for (const node of shared) {
      if (!node.raws.before) node.raws.before = '\n  ';
      block.append(node);
    }
    out.append(block);
  }

  const text = out.toString();
  return text.endsWith('\n') ? text : `${text}\n`;
}
