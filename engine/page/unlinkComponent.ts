// Unlinking: put a component instance back as the markup it stood for.
//
// The mirror of replaceWithComponent. An instance is `<Card title="Go">…</Card>`
// plus a file that says what Card is; unlinking writes Card's markup where the
// instance was, with what the instance passed in worked into it:
//
//   props       each `{title}` becomes the value the instance gave `title`
//               (or the default the component gave it, or `undefined`)
//   slots       each `<slot />` becomes the instance's children, named slots
//               the children carrying that `slot="…"`, and a slot with nothing
//               to fill it keeps its own fallback
//   the rest    the component's own frontmatter statements, imports, <style>
//               and <script> blocks move onto the page so it still looks and
//               behaves the same
//
// Pure: it reads the two models it is given and returns the page's next one.
// Nothing here touches the disk; the caller supplies the component's model and
// its imports already re-aimed from the page's folder.

import { producePageModel } from './pageModelProduce';
import { cloneWithNewIds, newId, type Node, type PageImport, type PageModel, type PropValue } from './pageModel';
import { acceptsClassIn, classesIn, type AcceptsClass, type ElementClassRenames } from './elementClasses';
import { childrenOf, hasProps, isParent, propsOf, type Props, type RawNode } from './node';

declare function structuredClone<T>(value: T): T;

export type UnlinkOptions = {
  instanceId: string;
  /** The component's file, parsed. */
  component: PageModel;
  /** The component's imports, with paths already valid from the page's folder. */
  imports?: PageImport[] | undefined;
  renames?: ElementClassRenames | undefined;
  acceptsClass?: AcceptsClass | undefined;
};

export type UnlinkResult = {
  model: PageModel;
  /** Ids of the nodes that now stand where the instance was. */
  nodeIds: string[];
  /** Things that could not be carried across faithfully. */
  warnings: string[];
  error?: string;
};

// ---------------------------------------------------------------------------
// Reading a component's props out of `const { a, b = 1, ...rest } = Astro.props`
// ---------------------------------------------------------------------------

type PropEntry = { prop: string; local: string; fallback?: string; rest?: boolean };

/** Index of the bracket closing the one at `open`, skipping strings and nesting. */
function matchClose(code: string, open: number): number {
  const pairs: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
  const stack: string[] = [];
  for (let i = open; i < code.length; i++) {
    const c = code[i];
    if (c === undefined) break;
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      for (i++; i < code.length && code[i] !== q; i++) if (code[i] === '\\') i++;
    } else if (pairs[c]) {
      const close = pairs[c];
      if (close) stack.push(close);
    }
    else if (c === '}' || c === ')' || c === ']') {
      if (stack.pop() !== c) return -1;
      if (!stack.length) return i;
    }
  }
  return -1;
}

function splitTopLevel(code: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      for (i++; i < code.length && code[i] !== q; i++) if (code[i] === '\\') i++;
    } else if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      out.push(code.slice(start, i));
      start = i + 1;
    }
  }
  out.push(code.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The props destructure and the frontmatter left once it (and `Props`) are removed. */
function readProps(frontmatter: string): { entries: PropEntry[]; rest: string; found: boolean } {
  let code = frontmatter;
  const entries: PropEntry[] = [];
  let found = false;

  const m = /(?:const|let)\s*\{/.exec(code);
  if (m) {
    const open = code.indexOf('{', m.index);
    const close = matchClose(code, open);
    const after = close === -1 ? null : /^\s*(?::[^=]+)?=\s*Astro\.props\b[^;\n]*;?/.exec(code.slice(close + 1));
    if (after) {
      found = true;
      for (const part of splitTopLevel(code.slice(open + 1, close))) {
        if (part.startsWith('...')) {
          entries.push({ prop: part.slice(3).trim(), local: part.slice(3).trim(), rest: true });
          continue;
        }
        const eq = part.indexOf('=');
        const head = (eq === -1 ? part : part.slice(0, eq)).trim();
        const fallback = eq === -1 ? undefined : part.slice(eq + 1).trim();
        const parts = head.includes(':') ? head.split(':').map((s) => s.trim()) : [head, head];
        const prop = parts[0];
        const local = parts[1];
        if (prop === undefined || local === undefined) continue;
        entries.push(fallback === undefined ? { prop, local } : { prop, local, fallback });
      }
      code = code.slice(0, m.index) + code.slice(close + 1 + after[0].length);
    }
  }

  // `interface Props { … }` / `type Props = { … }` describe the interface and
  // mean nothing once the markup is on a page.
  for (;;) {
    const t = /(?:^|\n)\s*(?:export\s+)?(?:interface\s+Props\b[^{]*|type\s+Props\s*=\s*)/.exec(code);
    if (!t) break;
    const open = code.indexOf('{', t.index + t[0].length - (t[0].endsWith('=') || /=\s*$/.test(t[0]) ? 0 : 1));
    const close = open === -1 ? -1 : matchClose(code, open);
    if (close === -1) break;
    code = code.slice(0, t.index) + code.slice(close + 1).replace(/^;?/, '');
  }

  return { entries, rest: code.trim(), found };
}

// ---------------------------------------------------------------------------
// Substituting into code
// ---------------------------------------------------------------------------

const IDENT = /[A-Za-z_$]/;
const IDENT_PART = /[\w$]/;

/**
 * Replace whole identifiers in a piece of JS. Strings are left alone, template
 * literals are entered only inside `${…}`, member names (`a.title`) and object
 * keys (`{ title: 1 }`) are not references, and a shorthand entry (`{ title }`)
 * is spelled out so the key survives.
 */
function substitute(code: string, map: Map<string, string>): string {
  if (!map.size) return code;
  let out = '';
  let i = 0;

  const prevSig = () => {
    for (let k = out.length - 1; k >= 0; k--) {
      const ch = out[k];
      if (ch !== undefined && !/\s/.test(ch)) return ch;
    }
    return '';
  };
  const nextSig = (from: number) => {
    for (let k = from; k < code.length; k++) {
      const ch = code[k];
      if (ch !== undefined && !/\s/.test(ch)) return ch;
    }
    return '';
  };

  while (i < code.length) {
    const c = code[i];
    if (c === undefined) break;
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < code.length && code[j] !== c) j += code[j] === '\\' ? 2 : 1;
      out += code.slice(i, j + 1);
      i = j + 1;
    } else if (c === '`') {
      let j = i + 1;
      out += '`';
      while (j < code.length && code[j] !== '`') {
        if (code[j] === '\\') {
          out += code.slice(j, j + 2);
          j += 2;
        } else if (code[j] === '$' && code[j + 1] === '{') {
          const close = matchClose(code, j + 1);
          if (close === -1) {
            out += code.slice(j);
            j = code.length;
          } else {
            out += '${' + substitute(code.slice(j + 2, close), map) + '}';
            j = close + 1;
          }
        } else out += code[j++];
      }
      out += '`';
      i = j + 1;
    } else if (IDENT.test(c) && !(i > 0 && IDENT_PART.test(code[i - 1] ?? ''))) {
      let j = i + 1;
      while (j < code.length && IDENT_PART.test(code[j] ?? '')) j++;
      const word = code.slice(i, j);
      const prev = prevSig();
      const next = nextSig(j);
      const replacement = map.get(word);
      const isMember = prev === '.' && !out.trimEnd().endsWith('...');
      const isKey = next === ':' && (prev === '{' || prev === ',');
      if (replacement === undefined || isMember || isKey) out += word;
      else if ((prev === '{' || prev === ',') && (next === ',' || next === '}') && insideObject(out)) {
        out += `${word}: ${wrap(replacement)}`;
      } else out += wrap(replacement);
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Whether the innermost open bracket in `out` is a `{` (object literal or block). */
function insideObject(out: string): boolean {
  const stack: string[] = [];
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      for (i++; i < out.length && out[i] !== q; i++) if (out[i] === '\\') i++;
    } else if (c === '{' || c === '(' || c === '[') stack.push(c);
    else if (c === '}' || c === ')' || c === ']') stack.pop();
  }
  return stack[stack.length - 1] === '{';
}

const ATOMIC = /^(?:[\w$.]+|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")$/;
const wrap = (src: string) => (ATOMIC.test(src) ? src : `(${src})`);

/** The JS source an instance's attribute stands for. */
function propSource(p: PropValue | undefined): string | undefined {
  if (!p) return undefined;
  switch (p.type) {
    case 'string':
      return JSON.stringify(p.value);
    case 'expr':
      return p.value.trim();
    case 'bare':
      return 'true';
    case 'spread':
      return undefined;
  }
}

/** An attribute value for what `{name}` was replaced with, keeping literals literal. */
function propFromSource(src: string): PropValue {
  if (/^"(?:[^"\\]|\\.)*"$/.test(src)) {
    try {
      return { type: 'string', value: JSON.parse(src) };
    } catch {
      /* fall through to an expression */
    }
  }
  // A plain single-quoted literal (a default written as `'/x'`) is a literal too.
  const single = /^'((?:[^'\\]|\\.)*)'$/.exec(src);
  const literal = single?.[1];
  if (literal !== undefined && !literal.includes('\\')) return { type: 'string', value: literal };
  if (src === 'true') return { type: 'bare' };
  return { type: 'expr', value: src };
}

// ---------------------------------------------------------------------------
// The walk
// ---------------------------------------------------------------------------

type Ctx = {
  map: Map<string, string>;
  restLocal: string | null;
  restProps: Record<string, PropValue | undefined>;
  children: Node[];
  warnings: string[];
};

const slotName = (n: Node): string => {
  const v = propsOf(n)?.['name'];
  return v && v.type === 'string' ? String(v.value ?? '') : '';
};
const slotOf = (n: Node): string => {
  const v = propsOf(n)?.['slot'];
  return v && v.type === 'string' ? String(v.value ?? '') : '';
};

function withoutSlotAttr(n: Node): Node {
  if (!hasProps(n) || !n.props || !('slot' in n.props)) return n;
  const props = { ...n.props };
  delete props['slot'];
  return { ...n, props };
}

function braced(code: string, fn: (inner: string) => string): string {
  const t = code.trim();
  if (t.startsWith('{') && t.endsWith('}')) return '{' + fn(t.slice(1, -1)) + '}';
  return fn(code);
}

function rewriteProps(props: Props, ctx: Ctx): Props {
  const out: Props = {};
  for (const [key, val] of Object.entries(props)) {
    if (!val) continue;
    if (val.type === 'spread' && ctx.restLocal && String(val.value).trim() === ctx.restLocal) {
      Object.assign(out, structuredClone(ctx.restProps));
      continue;
    }
    if (val.type === 'expr' || val.type === 'spread') {
      const src = val.value.trim();
      const whole = ctx.map.get(src);
      if (val.type === 'expr' && whole !== undefined) {
        out[key] = propFromSource(whole);
        continue;
      }
      out[key] = { ...val, value: substitute(val.value, ctx.map) };
      continue;
    }
    out[key] = val;
  }
  return out;
}

/** The nodes for one child list, with slots filled and props worked in. */
function walk(list: Node[], ctx: Ctx): Node[] {
  const out: Node[] = [];
  for (const node of list) {
    if (node.kind === 'element' && node.name === 'slot') {
      const name = slotName(node);
      const given = ctx.children
        .filter((c) => (name ? slotOf(c) === name : !slotOf(c)))
        .map((c) => (name ? withoutSlotAttr(c) : c));
      if (given.length) out.push(...given);
      else if (Array.isArray(node.children) && node.children.length) out.push(...walk(node.children, ctx));
      continue;
    }
    out.push(rewriteNode(node, ctx));
  }
  return out;
}

/** A fresh-id copy with the code it holds rewritten — each kind its own fields. */
function rewriteNode(node: Node, ctx: Ctx): Node {
  const id = newId();
  const sub = (code: string) => substitute(code, ctx.map);
  switch (node.kind) {
    case 'element':
    case 'component': {
      const next = { ...node, id };
      if (node.props) next.props = rewriteProps(node.props, ctx);
      if (Array.isArray(node.children)) next.children = walk(node.children, ctx);
      return next;
    }
    case 'raw': {
      const next = { ...node, id };
      if (node.props) next.props = rewriteProps(node.props, ctx);
      return next;
    }
    case 'expr':
      return { ...node, id, value: braced(node.value, sub) };
    case 'map': {
      const next = { ...node, id, head: sub(node.head), children: walk(node.children, ctx) };
      if (Array.isArray(node.body)) next.body = node.body.map(sub);
      return next;
    }
    case 'cond':
      return { ...node, id, test: sub(node.test), children: walk(node.children, ctx) };
    case 'branch':
    case 'chunk-group':
      return { ...node, id, children: walk(node.children, ctx) };
    default:
      return { ...node, id };
  }
}

const declaredNames = (code: string): Set<string> => {
  const names = new Set<string>();
  const re = /\b(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    const name = m[1];
    if (name) names.add(name);
  }
  // `const { a, b: c } = …` — the names introduced by a destructure.
  const de = /\b(?:const|let|var)\s*[{[]([^=]*?)[}\]]\s*=/g;
  while ((m = de.exec(code))) {
    const inner = m[1];
    if (inner === undefined) continue;
    for (const part of splitTopLevel(inner)) {
      const bit = part.replace(/^\.\.\./, '').split('=')[0];
      if (bit === undefined) continue;
      const local = bit.includes(':') ? (bit.split(':')[1] ?? '') : bit;
      const id = local.trim();
      if (/^[A-Za-z_$][\w$]*$/.test(id)) names.add(id);
    }
  }
  return names;
};

const mentions = (haystack: string, name: string) =>
  new RegExp(`(^|[^\\w$.])${name.replace(/\$/g, '\\$')}([^\\w$]|$)`).test(haystack);

const componentsIn = (nodes: Node[], name: string): boolean =>
  nodes.some(
    (n) =>
      (n.kind === 'component' && n.name === name) ||
      componentsIn(childrenOf(n) || [], name)
  );

// ---------------------------------------------------------------------------

export function unlinkComponent(model: PageModel, options: UnlinkOptions): UnlinkResult {
  const fail = (error: string): UnlinkResult => ({ model, nodeIds: [], warnings: [], error });

  const find = (list: Node[]): { list: Node[]; index: number } | null => {
    const index = list.findIndex((n) => n.id === options.instanceId);
    if (index !== -1) return { list, index };
    for (const n of list) {
      if (isParent(n) && Array.isArray(n.children)) {
        const f = find(n.children);
        if (f) return f;
      }
    }
    return null;
  };
  const at = find(model.nodes);
  const instance = at ? at.list[at.index] : null;
  if (!instance || instance.kind !== 'component') return fail('Select a component to unlink.');
  if (instance.dynamicTag) return fail("This component's name is computed, so there is no file to unlink it to.");

  const comp = options.component;
  const blocks = comp.nodes.filter(
    (n): n is RawNode => n.kind === 'raw' && (n.name === 'style' || n.name === 'script')
  );
  const blockSet = new Set<Node>(blocks);
  const used = classesIn([...model.nodes, ...comp.nodes]);
  const classRenames = options.renames ?? new Map();
  const acceptsClass = options.acceptsClass ?? acceptsClassIn([]);
  const body = comp.nodes.filter((n) => !blockSet.has(n)).map((n) => {
    const copy = cloneWithNewIds(n, { renames: classRenames, taken: used, acceptsClass });
    classesIn([copy]).forEach((c) => used.add(c));
    return copy;
  });
  if (!body.length) return fail(`${instance.name} has no markup to put on the page.`);

  const warnings: string[] = [];

  // What the component takes, and what each thing becomes.
  const { entries, rest: statements } = readProps(comp.extraFrontmatter || '');
  const given = instance.props || {};
  const map = new Map<string, string>();
  const named = new Set<string>();
  let restLocal: string | null = null;
  for (const e of entries) {
    if (e.rest) {
      restLocal = e.local;
      continue;
    }
    named.add(e.prop);
    map.set(e.local, propSource(given[e.prop]) ?? e.fallback ?? 'undefined');
  }
  const restProps: Record<string, PropValue | undefined> = {};
  for (const [k, v] of Object.entries(given)) if (!named.has(k)) restProps[k] = v;
  if (restLocal) {
    const parts = Object.entries(restProps).map(([k, v]) => {
      if (v?.type === 'spread') return `...${String(v.value).trim()}`;
      return `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${propSource(v) ?? 'undefined'}`;
    });
    map.set(restLocal, `{ ${parts.join(', ')} }`);
  }

  // Frontmatter the component computed for itself moves too — renamed if the
  // page already has something by that name, since two `const label`s is not
  // a page.
  const pageScope = declaredNames(model.extraFrontmatter || '');
  for (const i of model.imports) pageScope.add(i.name);
  let carried = statements;
  const renames = new Map<string, string>();
  for (const name of declaredNames(statements)) {
    if (!pageScope.has(name)) continue;
    let n = 2;
    while (pageScope.has(`${name}${n}`) || declaredNames(statements).has(`${name}${n}`)) n++;
    renames.set(name, `${name}${n}`);
  }
  for (const [from, to] of renames) map.set(from, to);
  if (carried) carried = substitute(carried, map).trim();

  if (/\bAstro\.(?!props\b)/.test(JSON.stringify(body) + carried)) {
    warnings.push('It reads Astro APIs other than props, which mean something different on the page.');
  }
  if (/\bAstro\.props\b/.test(JSON.stringify(body) + carried)) {
    warnings.push('It reads Astro.props directly, which is not the page’s props.');
  }

  const ctx: Ctx = {
    map,
    restLocal,
    restProps,
    children: childrenOf(instance) || [],
    warnings,
  };
  const inlined = walk(body, ctx);

  const carriedBlocks = blocks
    .filter((b) => String(b.inner ?? '').trim())
    .map((b) => ({ ...b, id: newId(), props: b.props ? rewriteProps(b.props, ctx) : b.props }));

  // Imports the moved code still needs.
  const haystack = JSON.stringify(inlined) + carried + JSON.stringify(carriedBlocks);
  const wanted: PageImport[] = [];
  for (const imp of options.imports || comp.imports || []) {
    if (!mentions(haystack, imp.name)) continue;
    const existing = model.imports.find((i) => i.name === imp.name);
    if (existing) {
      if (existing.path !== imp.path) {
        warnings.push(`The page already imports a different ${imp.name}; the one from the component was not added.`);
      }
      continue;
    }
    wanted.push(imp);
  }

  const nodeIds = inlined.map((n) => n.id);
  const next = producePageModel(model, (draft) => {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const f = find(draft.nodes as Node[]);
    if (!f) return;
    // eslint-disable-next-line local/no-unvalidated-assertion
    f.list.splice(f.index, 1, ...(inlined as never[]));



    // eslint-disable-next-line local/no-unvalidated-assertion
    for (const imp of wanted) draft.imports.push(imp as never);
    if (carried) {
      const base = String(draft.extraFrontmatter || '').replace(/\s*$/, '');
      draft.extraFrontmatter = base ? `${base}\n${carried}` : carried;
    }
    // One copy of a block is enough when the page already carries it.
    for (const b of carriedBlocks) {
      // eslint-disable-next-line local/no-unvalidated-assertion
      const dup = (draft.nodes as Node[]).some(
        (n) => n.kind === 'raw' && n.name === b.name && String(n.inner ?? '').trim() === String(b.inner ?? '').trim()
      );
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (!dup) (draft.nodes as Node[]).push(b as never);
    }
    // The instance's own import goes when nothing else on the page uses it.
    // eslint-disable-next-line local/no-unvalidated-assertion
    if (!componentsIn(draft.nodes as Node[], instance.name as string) && !mentions(draft.extraFrontmatter || '', instance.name as string)) {
      // eslint-disable-next-line local/no-unvalidated-assertion
      draft.imports = draft.imports.filter((i) => i.name !== instance.name) as never;
    }
    if (instance.id === 'layout') draft.layoutPath = null;
  });

  return { model: next, nodeIds, warnings };
}
