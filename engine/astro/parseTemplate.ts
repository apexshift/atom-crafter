import type { BailInfo, FreshNode, ParseTemplateResult, WithoutId } from './types.ts';
import type { CondNode, MapNode, Node, PropValue, TextNode } from '../../shared/domain/pageNode.ts';
import { nodeIds, type NodeId } from '../nodeId.ts';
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

type ParseCtx = {
  origin: number;
  recordLocs: boolean;
  ids: NodeId;
};

function nest(ctx: ParseCtx, delta: number, recordLocs: boolean = ctx.recordLocs): ParseCtx {
  return { origin: ctx.origin + delta, recordLocs, ids: ctx.ids };
}

function withoutLocs(ctx: ParseCtx, delta: number): ParseCtx {
  return nest(ctx, delta, false);
}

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

function tryParseMap(exprText: string, ctx: ParseCtx): WithoutId<MapNode> | null {
  const inner = exprText.slice(1, -1);
  const innerCtx = nest(ctx, 1);
  return (
    tryParseConciseMap(inner, innerCtx) ||
    tryParseBareMap(inner, innerCtx) ||
    tryParseBlockMap(inner, innerCtx)
  );
}

function tryParseConciseMap(inner: string, ctx: ParseCtx): WithoutId<MapNode> | null {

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

  const parsed = parseWith(body, nest(ctx, openIdx + 1));
  if (!parsed.clean) return null;
  return {
    kind: 'map',
    head: normalizeHead(headRaw),
    headSource: dedentHead(headRaw),
    children: parsed.nodes,
  };
}

function tryParseBareMap(inner: string, ctx: ParseCtx): WithoutId<MapNode> | null {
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
  const parsed = parseWith(
    inner.slice(headRaw.length, mapClose),
    nest(ctx, headRaw.length)
  );
  if (!parsed.clean) return null;
  return {
    kind: 'map',
    head: normalizeHead(headRaw + '('),
    bare: true,
    children: parsed.nodes,
  };
}

function tryParseBlockMap(inner: string, ctx: ParseCtx): WithoutId<MapNode> | null {
  const arrow = inner.match(
    /^([\s\S]*?\.map\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*)\{/
  );
  if (!arrow) return null;
  const headRaw = arrow[1];
  const openIdx = arrow[0].length - 1;
  const closeIdx = findMatchingBrace(inner, openIdx);
  if (closeIdx === -1) return null;

  if (!/^\s*\)\s*$/.test(inner.slice(closeIdx + 1))) return null;
  const block = inner.slice(openIdx + 1, closeIdx);
  const split = splitBlockLoopBody(block);
  if (!split) return null;
  const markupAt = block.lastIndexOf(split.markup);
  const parsed = parseWith(split.markup, withoutLocs(ctx, openIdx + 1 + Math.max(markupAt, 0)));
  if (!parsed.clean) return null;
  return {
    kind: 'map',
    head: normalizeHead(headRaw + '('),
    body: split.body,
    children: parsed.nodes,
  };
}

function branchNodes(raw: string, ctx: ParseCtx): Node[] | null {
  const text = String(raw);
  let t = text.trimStart();
  let origin = ctx.origin + (text.length - t.length);
  t = t.trimEnd();

  while (t.startsWith('(') && findMatchingParen(t, 0) === t.length - 1) {
    const inner = t.slice(1, -1);
    const trimmed = inner.trimStart();
    origin += 1 + (inner.length - trimmed.length);
    t = trimmed.trimEnd();
  }

  if (t === '' || /^(null|undefined|false|''|"")$/.test(t)) return [];
  if (t.startsWith('<')) {
    const parsed = parseWith(t, { ...ctx, origin });
    if (parsed.clean) return parsed.nodes;
    return null;
  }

  const nested = parseCondSource(t, { ...ctx, origin });
  if (!nested) return null;
  return [{ ...nested, id: ctx.ids(origin, origin + t.length) }];
}

function makeBranch(name: string, children: Node[], raw: string, origin: number, ids: NodeId): Node {
  const text = String(raw);
  const lead = text.length - text.trimStart().length;
  const core = text.trim();
  const start = origin + lead;
  return { id: ids(start, start + core.length, name), kind: 'branch', name, children };
}

const branchIsMarkup = (kids: Node[] | null | undefined): boolean =>
  (kids || []).some((k: Node) => k.kind !== 'expr' && k.kind !== 'text');

function exprBranch(raw: string, ctx: ParseCtx): Node[] | null {
  const text = String(raw);
  let t = text.trimStart();
  let origin = ctx.origin + (text.length - t.length);
  t = t.trimEnd();
  while (t.startsWith('(') && findMatchingParen(t, 0) === t.length - 1) {
    const inner = t.slice(1, -1);
    const trimmed = inner.trimStart();
    origin += 1 + (inner.length - trimmed.length);
    t = trimmed.trimEnd();
  }

  if (!t || t.startsWith('<')) return null;
  const node: Node = { id: ctx.ids(origin, origin + t.length), kind: 'expr', value: `{${t}}` };
  if (ctx.recordLocs) {
    node.start = origin;
    node.end = origin + t.length;
  }
  return [node];
}

function parseCondSource(src: string, ctx: ParseCtx): WithoutId<CondNode> | null {
  const raw = String(src);
  const text = raw.trim();
  if (!text) return null;
  const origin = ctx.origin + (raw.length - raw.trimStart().length);
  const local: ParseCtx = { ...ctx, origin };
  const ops = topLevelOps(text);
  const ternary = ops.find((o) => o.op === '?');
  if (ternary) {
    const colon = ops.find((o) => o.op === ':' && o.at > ternary.at);
    if (!colon) return null;
    const test = text.slice(0, ternary.at).trim();
    if (!test) return null;
    const thenRaw = text.slice(ternary.at + 1, colon.at);
    const elseRaw = text.slice(colon.at + 1);
    const thenOrigin = origin + ternary.at + 1;
    const elseOrigin = origin + colon.at + 1;
    let thenKids = branchNodes(thenRaw, { ...local, origin: thenOrigin });
    let elseKids = branchNodes(elseRaw, { ...local, origin: elseOrigin });

    if (thenKids && !elseKids && branchIsMarkup(thenKids)) {
      elseKids = exprBranch(elseRaw, { ...local, origin: elseOrigin });
    } else if (elseKids && !thenKids && branchIsMarkup(elseKids)) {
      thenKids = exprBranch(thenRaw, { ...local, origin: thenOrigin });
    }
    if (!thenKids || !elseKids) return null;
    return {
      kind: 'cond',
      op: '?',
      test,
      children: [
        makeBranch('then', thenKids, thenRaw, thenOrigin, local.ids),
        makeBranch('else', elseKids, elseRaw, elseOrigin, local.ids),
      ],
    };
  }

  const ands = ops.filter((o) => o.op === '&&');
  const and = ands[ands.length - 1];
  if (!and) return null;
  const test = text.slice(0, and.at).trim();
  if (!test) return null;
  const thenRaw = text.slice(and.at + 2);
  const thenOrigin = origin + and.at + 2;
  const kids = branchNodes(thenRaw, { ...local, origin: thenOrigin });
  if (!kids || !kids.length) return null;
  return {
    kind: 'cond',
    op: '&&',
    test,
    children: [makeBranch('then', kids, thenRaw, thenOrigin, local.ids)],
  };
}

function tryParseMapWithSource(exprText: string, ctx: ParseCtx): WithoutId<MapNode> | null {
  const node = tryParseMap(exprText, ctx);
  if (node) node.source = exprText;
  return node;
}

function tryParseCond(exprText: string, ctx: ParseCtx): WithoutId<CondNode> | null {
  const node = parseCondSource(exprText.slice(1, -1), nest(ctx, 1));

  if (node) node.source = exprText;
  return node;
}

function fail(nodes: Node[], str: string, at: number, what: string): ParseTemplateResult {
  const bail: BailInfo = { what, near: str.slice(at, at + 60) };
  return { nodes, clean: false, bail };
}

function parseWith(str: string, ctx: ParseCtx): ParseTemplateResult {
  const nodes: Node[] = [];
  let pos = 0;

  let pendingBlank = 0;

  const gaps: Array<{ at: number; start: number; end: number }> = [];
  const emit = (node: Node): Node => {
    if (pendingBlank) {
      node.blankBefore = pendingBlank;
      pendingBlank = 0;
    }
    nodes.push(node);
    return node;
  };

  const at = <N extends FreshNode>(node: N, from: number, to: number): N & { id: string } => {
    const start = ctx.origin + from;
    const end = ctx.origin + to;
    const placed = { ...node, id: ctx.ids(start, end) };
    if (ctx.recordLocs) {
      placed.start = start;
      placed.end = end;
    }
    return placed;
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
      if (nodes.length) gaps.push({ at: nodes.length, start: ctx.origin + pos, end: ctx.origin + textEnd });
    }
    if (text.trim()) {

      const node = at<WithoutId<TextNode>>({ kind: 'text', value: textValue(text) }, pos, textEnd);
      if (text.includes('\n') || /&[#a-zA-Z]/.test(text)) node.source = text;
      emit(node);
    }
    if (next === -1) break;

    if (next === br && (lt === -1 || br < lt)) {
      const close = findMatchingBrace(str, br);
      if (close === -1) return fail(nodes, str, br, 'an unclosed { … } expression');
      const exprText = str.slice(br, close + 1);

      const jsxComment = exprText.match(/^\{\s*\/\*([\s\S]*?)\*\/\s*\}$/);
      if (jsxComment) {
        emit(at({ kind: 'comment', value: jsxComment[1] ?? '', jsx: true }, br, close + 1));
        pos = close + 1;
        continue;
      }
      const structural =
        tryParseMapWithSource(exprText, nest(ctx, br)) ||
        tryParseCond(exprText, nest(ctx, br));
      emit(at(structural || { kind: 'expr', value: exprText }, br, close + 1));
      pos = close + 1;
      continue;
    }

    if (str.startsWith('<!--', lt)) {
      const end = str.indexOf('-->', lt + 4);
      if (end === -1) return fail(nodes, str, lt, 'an unclosed <!-- comment');
      emit(at({ kind: 'comment', value: str.slice(lt + 4, end) }, lt, end + 3));
      pos = end + 3;
      continue;
    }

    if (/^<!doctype/i.test(str.slice(lt))) {
      const end = str.indexOf('>', lt);
      if (end === -1) return fail(nodes, str, lt, 'an unclosed <!doctype>');
      emit(at({ kind: 'raw-line', value: str.slice(lt, end + 1) }, lt, end + 1));
      pos = end + 1;
      continue;
    }

    TAG_RE.lastIndex = lt;
    const m = TAG_RE.exec(str);
    if (!m) return fail(nodes, str, lt, 'a stray < or a <> fragment');

    const full = m[0];
    const name = m[1];
    const attrs = m[2] ?? '';
    const selfClose = m[3] ?? '';
    if (!full || !name) return fail(nodes, str, lt, 'a stray < or a <> fragment');

    if (/=\s*\{[^{}]*\{[^{}]*\{/.test(attrs) || /\{\s*\.\.\.[^{}]*\{[^{}]*\{/.test(attrs)) {
      return fail(nodes, str, lt, 'an attribute with deeply nested { } braces');
    }
    const isComponent = /^[A-Z]/.test(name);
    const kind = isComponent ? 'component' : 'element';
    const afterOpen = lt + full.length;

    if (selfClose === '/' || (!isComponent && VOID_ELEMENTS.has(name.toLowerCase()))) {
      emit(at({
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
      if (close === -1) return fail(nodes, str, lt, `an unclosed <${name}> block`);
      const closeEnd = str.indexOf('>', close);
      emit(at({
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
    if (closeIdx === -1) return fail(nodes, str, lt, `an unclosed <${name}> tag`);
    const inner = str.slice(afterOpen, closeIdx);
    const innerResult = parseWith(inner, nest(ctx, afterOpen));
    if (!innerResult.clean) return { nodes, clean: false, ...(innerResult.bail ? { bail: innerResult.bail } : {}) };

    const source =
      inner.includes('\n') && (isInlineRun(innerResult.nodes) || innerResult.nodes.length === 0)
        ? inner
        : undefined;
    const blankAfter = innerResult.trailingBlank || 0;

    const closeEnd = str.indexOf('>', closeIdx) + 1;

    const closeText = str.slice(closeIdx, closeEnd);
    emit(at({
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
      const gap = gaps[i];
      if (!gap || gap.at >= nodes.length) continue;
      nodes.splice(gap.at, 0, { id: ctx.ids(gap.start, gap.end, 'gap'), kind: 'text', value: ' ' });
    }
  }
  return { nodes, clean: true, trailingBlank: pendingBlank };
}

export function parseTemplate(
  str: string,
  base: number | null = null,
  opts?: { origin?: number; idPrefix?: string },
): ParseTemplateResult {
  const origin = opts?.origin ?? base ?? 0;
  return parseWith(str, {
    origin,
    recordLocs: base !== null,
    ids: nodeIds(opts?.idPrefix ?? 'n'),
  });
}

const INLINE_TAGS = new Set([
  'strong', 'em', 'b', 'i', 'sup', 'sub', 'code', 'a', 'span', 'br',
  'small', 'mark', 'u', 's',
]);

function isSimpleExpr(n: Node): boolean {
  return n.kind === 'expr' && !!n.value && /^\{[^{}]*\}$/.test(n.value) && !n.value.includes('<');
}

export function isInlineRun(nodes: Node[]): boolean {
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
