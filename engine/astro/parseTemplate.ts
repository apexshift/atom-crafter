import type { AstroNode, BailInfo, ParseTemplateResult, PropValue } from './types.ts';
import {
  VOID_ELEMENTS,
  RAW_ELEMENTS,
  TAG_RE,
  findMatchingBrace,
  findMatchingParen,
  normalizeHead,
  dedentHead,
  splitBlockLoopBody,
  topLevelOps,
  findMatchingClose,
  textValue,
} from './scan.ts';

let nextId = 1;

const makeId = () => `n${nextId++}`;

export function parseAttrs(attrString: string): Record<string, PropValue> {
  const props: Record<string, PropValue> = {};

  const re =
    /\{\s*\.\.\.((?:[^{}]|\{[^{}]*\})*)\}|([\w@:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|\{((?:[^{}]|\{[^{}]*\})*)\}))?/g;
  let m;
  while ((m = re.exec(attrString)) !== null) {
    if (!m[0].trim()) continue;
    if (m[1] !== undefined) {

      const expr = m[1].trim();
      props[`...${expr}`] = { type: 'spread', value: expr };
      continue;
    }
    const name = m[2];
    if (name === undefined) continue;
    if (m[3] !== undefined) props[name] = { type: 'string', value: m[3] };
    else if (m[4] !== undefined) props[name] = { type: 'string', value: m[4] };
    else if (m[5] !== undefined) props[name] = { type: 'expr', value: m[5].trim() };
    else props[name] = { type: 'bare' };
  }
  return props;
}

function tryParseMap(exprText: string, base: number | null = null): AstroNode | null {
  const inner = exprText.slice(1, -1);

  const inBase = base === null ? null : base + 1;
  return (
    tryParseConciseMap(inner, inBase) ||
    tryParseBareMap(inner, inBase) ||
    tryParseBlockMap(inner, inBase)
  );
}

function tryParseConciseMap(inner: string, base: number | null = null): AstroNode | null {

  const arrow = inner.match(
    /^([\s\S]*?\.map\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\()/
  );
  if (!arrow) return null;
  const headRaw = arrow[1];
  if (headRaw === undefined) return null;
  const openIdx = arrow[0].length - 1;
  const closeIdx = findMatchingParen(inner, openIdx);
  if (closeIdx === -1) return null;

  if (!/^\s*\)\s*$/.test(inner.slice(closeIdx + 1))) return null;
  const body = inner.slice(openIdx + 1, closeIdx);

  const parsed = parseTemplate(body, base === null ? null : base + openIdx + 1);
  if (!parsed.clean) return null;
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(headRaw), // e.g. "stats.map((stat) => ("

    headSource: dedentHead(headRaw),
    children: parsed.nodes,
  };
}

function tryParseBareMap(inner: string, base: number | null = null): AstroNode | null {
  const arrow = inner.match(
    /^([\s\S]*?\.map\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*)</
  );
  if (!arrow) return null;
  const headRaw = arrow[1];
  if (headRaw === undefined) return null;
  const mapOpen = headRaw.lastIndexOf('.map(') + '.map'.length;
  const mapClose = findMatchingParen(inner, mapOpen);
  if (mapClose === -1) return null;

  if (inner.slice(mapClose + 1).trim()) return null;
  const parsed = parseTemplate(
    inner.slice(headRaw.length, mapClose),
    base === null ? null : base + headRaw.length
  );
  if (!parsed.clean) return null;
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(headRaw + '('), // the Loop editor reads one shape
    bare: true,
    children: parsed.nodes,
  };
}

function tryParseBlockMap(inner: string, base: number | null = null): AstroNode | null {
  const arrow = inner.match(
    /^([\s\S]*?\.map\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*)\{/
  );
  if (!arrow) return null;
  const headRaw = arrow[1];
  const openIdx = arrow[0].length - 1;
  const closeIdx = findMatchingBrace(inner, openIdx);
  if (closeIdx === -1) return null;

  if (!/^\s*\)\s*$/.test(inner.slice(closeIdx + 1))) return null;
  const split = splitBlockLoopBody(inner.slice(openIdx + 1, closeIdx));
  if (!split) return null;
  const parsed = parseTemplate(split.markup);
  if (!parsed.clean) return null;
  return {
    id: makeId(),
    kind: 'map',
    head: normalizeHead(headRaw + '('),
    body: split.body,
    children: parsed.nodes,
  };
}

function branchNodes(raw: string, base: number | null = null): AstroNode[] | null {
  const text = String(raw);
  let t = text.trimStart();
  let at = base === null ? null : base + (text.length - t.length);
  t = t.trimEnd();

  while (t.startsWith('(') && findMatchingParen(t, 0) === t.length - 1) {
    const inner = t.slice(1, -1);
    const trimmed = inner.trimStart();
    if (at !== null) at += 1 + (inner.length - trimmed.length);
    t = trimmed.trimEnd();
  }

  if (t === '' || /^(null|undefined|false|''|"")$/.test(t)) return [];
  if (t.startsWith('<')) {

    const saved = lastBail;
    const parsed = parseTemplate(t, at);
    if (parsed.clean) return parsed.nodes;
    lastBail = saved;
    return null;
  }

  const nested = parseCondSource(t, at);
  return nested ? [nested] : null;
}

function makeBranch(name: string, children: AstroNode[]): AstroNode {
  return { id: makeId(), kind: 'branch', name, children };
}

const branchIsMarkup = (kids: AstroNode[] | null | undefined): boolean =>
  (kids || []).some((k: AstroNode) => k.kind !== 'expr' && k.kind !== 'text');

function exprBranch(raw: string, base: number | null = null): AstroNode[] | null {
  const text = String(raw);
  let t = text.trimStart();
  let at = base === null ? null : base + (text.length - t.length);
  t = t.trimEnd();
  while (t.startsWith('(') && findMatchingParen(t, 0) === t.length - 1) {
    const inner = t.slice(1, -1);
    const trimmed = inner.trimStart();
    if (at !== null) at += 1 + (inner.length - trimmed.length);
    t = trimmed.trimEnd();
  }

  if (!t || t.startsWith('<')) return null;
  const node: AstroNode = { id: makeId(), kind: 'expr', value: `{${t}}` };
  if (at !== null) {
    node.start = at;
    node.end = at + t.length;
  }
  return [node];
}

function parseCondSource(src: string, base: number | null = null): AstroNode | null {
  const raw = String(src);
  const text = raw.trim();
  if (!text) return null;
  const from = base === null ? null : base + (raw.length - raw.trimStart().length);
  const ops = topLevelOps(text);
  const ternary = ops.find((o) => o.op === '?');
  if (ternary) {
    const colon = ops.find((o) => o.op === ':' && o.at > ternary.at);
    if (!colon) return null;
    const test = text.slice(0, ternary.at).trim();
    if (!test) return null;
    const thenRaw = text.slice(ternary.at + 1, colon.at);
    const elseRaw = text.slice(colon.at + 1);
    let thenKids = branchNodes(thenRaw, from === null ? null : from + ternary.at + 1);
    let elseKids = branchNodes(elseRaw, from === null ? null : from + colon.at + 1);

    if (thenKids && !elseKids && branchIsMarkup(thenKids)) {
      elseKids = exprBranch(elseRaw, from === null ? null : from + colon.at + 1);
    } else if (elseKids && !thenKids && branchIsMarkup(elseKids)) {
      thenKids = exprBranch(thenRaw, from === null ? null : from + ternary.at + 1);
    }
    if (!thenKids || !elseKids) return null;
    return {
      id: makeId(),
      kind: 'cond',
      op: '?',
      test,
      children: [makeBranch('then', thenKids), makeBranch('else', elseKids)],
    };
  }

  const ands = ops.filter((o) => o.op === '&&');
  const and = ands[ands.length - 1];
  if (!and) return null;
  const test = text.slice(0, and.at).trim();
  if (!test) return null;
  const kids = branchNodes(text.slice(and.at + 2), from === null ? null : from + and.at + 2);
  if (!kids || !kids.length) return null;
  return {
    id: makeId(),
    kind: 'cond',
    op: '&&',
    test,
    children: [makeBranch('then', kids)],
  };
}

function tryParseMapWithSource(exprText: string, base: number | null = null): AstroNode | null {
  const node = tryParseMap(exprText, base);
  if (node) node.source = exprText;
  return node;
}

function tryParseCond(exprText: string, base: number | null = null): AstroNode | null {
  const node = parseCondSource(exprText.slice(1, -1), base === null ? null : base + 1);

  if (node) node.source = exprText;
  return node;
}

let lastBail: BailInfo | null = null;

export function getLastBail(): BailInfo | null {
  return lastBail;
}

export function clearLastBail(): void {
  lastBail = null;
}

function bail(nodes: AstroNode[], str: string, at: number, what: string): ParseTemplateResult {
  if (!lastBail) lastBail = { what, near: str.slice(at, at + 60) };
  return { nodes, clean: false };
}

export function parseTemplate(str: string, base: number | null = null): ParseTemplateResult {
  const nodes: AstroNode[] = [];
  let pos = 0;

  let pendingBlank = 0;

  const gaps: number[] = [];
  const emit = (node: AstroNode): AstroNode => {
    if (pendingBlank) {
      node.blankBefore = pendingBlank;
      pendingBlank = 0;
    }
    nodes.push(node);
    return node;
  };

  const at = (node: AstroNode, from: number, to: number): AstroNode => {
    if (base !== null) {
      node.start = base + from;
      node.end = base + to;
    }
    return node;
  };

  while (pos < str.length) {
    const lt = str.indexOf('<', pos);
    const br = str.indexOf('{', pos);
    const next =
      lt === -1 ? br : br === -1 ? lt : Math.min(lt, br);

    const textEnd = next === -1 ? str.length : next;
    const text = str.slice(pos, textEnd);
    if (!text.trim() && text) {

      const breaks = (text.match(/\n/g) || []).length;
      if (breaks > 1) pendingBlank = Math.max(pendingBlank, breaks - 1);
      if (nodes.length) gaps.push(nodes.length);
    }
    if (text.trim()) {

      const node: AstroNode = { id: makeId(), kind: 'text', value: textValue(text) };
      if (text.includes('\n') || /&[#a-zA-Z]/.test(text)) node.source = text;
      emit(at(node, pos, textEnd));
    }
    if (next === -1) break;

    if (next === br && (lt === -1 || br < lt)) {
      const close = findMatchingBrace(str, br);
      if (close === -1) return bail(nodes, str, br, 'an unclosed { … } expression');
      const exprText = str.slice(br, close + 1);

      const jsxComment = exprText.match(/^\{\s*\/\*([\s\S]*?)\*\/\s*\}$/);
      if (jsxComment) {
        emit(at({ id: makeId(), kind: 'comment', value: jsxComment[1], jsx: true }, br, close + 1));
        pos = close + 1;
        continue;
      }
      const structural =
        tryParseMapWithSource(exprText, base === null ? null : base + br) ||
        tryParseCond(exprText, base === null ? null : base + br);
      emit(at(structural || { id: makeId(), kind: 'expr', value: exprText }, br, close + 1));
      pos = close + 1;
      continue;
    }

    if (str.startsWith('<!--', lt)) {
      const end = str.indexOf('-->', lt + 4);
      if (end === -1) return bail(nodes, str, lt, 'an unclosed <!-- comment');
      emit(at({ id: makeId(), kind: 'comment', value: str.slice(lt + 4, end) }, lt, end + 3));
      pos = end + 3;
      continue;
    }

    if (/^<!doctype/i.test(str.slice(lt))) {
      const end = str.indexOf('>', lt);
      if (end === -1) return bail(nodes, str, lt, 'an unclosed <!doctype>');
      emit(at({ id: makeId(), kind: 'raw-line', value: str.slice(lt, end + 1) }, lt, end + 1));
      pos = end + 1;
      continue;
    }

    TAG_RE.lastIndex = lt;
    const m = TAG_RE.exec(str);
    if (!m) return bail(nodes, str, lt, 'a stray < or a <> fragment');

    const full = m[0];
    const name = m[1];
    const attrs = m[2] ?? '';
    const selfClose = m[3] ?? '';
    if (!full || !name) return bail(nodes, str, lt, 'a stray < or a <> fragment');

    if (/=\s*\{[^{}]*\{[^{}]*\{/.test(attrs) || /\{\s*\.\.\.[^{}]*\{[^{}]*\{/.test(attrs)) {
      return bail(nodes, str, lt, 'an attribute with deeply nested { } braces');
    }
    const isComponent = /^[A-Z]/.test(name);
    const kind = isComponent ? 'component' : 'element';
    const afterOpen = lt + full.length;

    if (selfClose === '/' || (!isComponent && VOID_ELEMENTS.has(name.toLowerCase()))) {
      emit(at({
        id: makeId(),
        kind,
        name,
        props: parseAttrs(attrs),
        ...(attrs && attrs.includes('\n') ? { attrSource: attrs } : {}),

        ...(selfClose === '/' && !/\s\/>$/.test(full) ? { tightClose: true } : {}),
        children: null,
      }, lt, afterOpen));
      pos = afterOpen;
      continue;
    }

    if (!isComponent && RAW_ELEMENTS.has(name.toLowerCase())) {
      const close = str.indexOf(`</${name}`, afterOpen);
      if (close === -1) return bail(nodes, str, lt, `an unclosed <${name}> block`);
      const closeEnd = str.indexOf('>', close);
      emit(at({
        id: makeId(),
        kind: 'raw',
        name,
        props: parseAttrs(attrs),
        ...(attrs && attrs.includes('\n') ? { attrSource: attrs } : {}),
        inner: str.slice(afterOpen, close),
      }, lt, closeEnd + 1));
      pos = closeEnd + 1;
      continue;
    }

    const closeIdx = findMatchingClose(str, afterOpen, name);
    if (closeIdx === -1) return bail(nodes, str, lt, `an unclosed <${name}> tag`);
    const inner = str.slice(afterOpen, closeIdx);
    const innerResult = parseTemplate(inner, base === null ? null : base + afterOpen);
    if (!innerResult.clean) return { nodes, clean: false };

    const source =
      inner.includes('\n') && (isInlineRun(innerResult.nodes) || innerResult.nodes.length === 0)
        ? inner
        : undefined;
    const blankAfter = innerResult.trailingBlank || 0;

    const closeEnd = str.indexOf('>', closeIdx) + 1;

    const closeText = str.slice(closeIdx, closeEnd);
    emit(at({
      id: makeId(),
      kind,
      name,
      ...(source === undefined ? {} : { source }),
      ...(blankAfter ? { blankAfter } : {}),
      props: parseAttrs(attrs),
      ...(attrs && attrs.includes('\n') ? { attrSource: attrs } : {}),
      ...(closeText.includes('\n') ? { closeSource: closeText } : {}),
      children: innerResult.nodes,
    }, lt, closeEnd));
    pos = closeEnd;
  }

  if (gaps.length && isInlineRun(nodes)) {
    for (let i = gaps.length - 1; i >= 0; i--) {
      const gapAt = gaps[i];
      if (gapAt === undefined || gapAt >= nodes.length) continue;
      nodes.splice(gapAt, 0, { id: makeId(), kind: 'text', value: ' ' });
    }
  }
  return { nodes, clean: true, trailingBlank: pendingBlank };
}

const INLINE_TAGS = new Set([
  'strong', 'em', 'b', 'i', 'sup', 'sub', 'code', 'a', 'span', 'br',
  'small', 'mark', 'u', 's',
]);

function isSimpleExpr(n: AstroNode): boolean {
  return n.kind === 'expr' && !!n.value && /^\{[^{}]*\}$/.test(n.value) && !n.value.includes('<');
}

export function isInlineRun(nodes: AstroNode[]): boolean {
  return (
    nodes.length > 0 &&
    nodes.every(
      (n) =>
        n.kind === 'text' ||
        isSimpleExpr(n) ||
        (n.kind === 'element' &&
          !!n.name &&
          INLINE_TAGS.has(n.name.toLowerCase()) &&
          (n.children === null ||
            n.children === undefined ||
            n.children.length === 0 ||
            isInlineRun(n.children)))
    )
  );
}
