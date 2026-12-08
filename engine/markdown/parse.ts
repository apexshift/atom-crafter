import { parseTemplate } from '../astro/parseTemplate.ts';
import { serializeNodes } from '../astro/print.ts';
import type { FreshNode } from '../astro/types.ts';
import type { PageImport, PageModel } from '../../shared/domain/pageModel.ts';
import { childrenOf, type ElementNode, type Node, type PropValue } from '../../shared/domain/pageNode.ts';
import { nodeIds, type NodeId } from '../nodeId.ts';

type MdNodeList = Node[] & { mdTrailingBlanks?: number };
type ParseBlocksOpts = {
  mdx?: boolean;
  imports?: PageImport[];
  esm?: string[];
  starts: number[];
  ids: NodeId;
};
type NodeInit = FreshNode & { id?: string };

function lineAt(lines: string[], i: number): string {
  return lines[i] ?? '';
}

function lineStarts(lines: string[], eol: string, origin: number): number[] {
  const starts: number[] = [];
  let at = origin;
  const gap = eol.length;
  for (const line of lines) {
    starts.push(at);
    at += line.length + gap;
  }
  return starts;
}

function spanOf(lines: string[], starts: number[], from: number, to: number): { start: number; end: number } {
  const start = starts[from] ?? 0;
  if (to <= from) return { start, end: start };
  const last = to - 1;
  const lineStart = starts[last] ?? start;
  return { start, end: lineStart + (lines[last]?.length ?? 0) };
}

const ATX_RE = /^(\s{0,3})(#{1,6})(\s+)(.*?)(\s*#*\s*)$/;
const FENCE_RE = /^(\s{0,3})(`{3,}|~{3,})\s*(.*)$/;
const RULE_RE = /^(\s{0,3})((?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/;
const BULLET_RE = /^(\s*)([-*+])(\s+)(.*)$/;
const ORDERED_RE = /^(\s*)(\d{1,9})([.)])(\s+)(.*)$/;
const QUOTE_RE = /^(\s{0,3})>(\s?)(.*)$/;
const SETEXT_RE = /^(\s{0,3})(=+|-+)\s*$/;
const IMAGE_ONLY_RE = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/;
const ESM_RE = /^(import|export)\s/;


export function splitFrontmatter(source: string): { frontmatter: string | null; body: string; offset: number } {
  const m = source.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/);
  if (!m) return { frontmatter: null, body: source, offset: 0 };
  return { frontmatter: m[1] ?? '', body: source.slice(m[0].length), offset: m[0].length };
}

export function layoutFromFrontmatter(frontmatter: string): string | null {
  if (!frontmatter) return null;
  const m = frontmatter.match(/^[ \t]*layout[ \t]*:[ \t]*(.+?)[ \t]*$/m);
  if (!m || m[1] === undefined) return null;
  return m[1].replace(/^['"]|['"]$/g, '') || null;
}


function parseBlocks(lines: string[], opts: ParseBlocksOpts): MdNodeList {
  const { mdx = false, imports = [], esm = [], starts, ids } = opts;
  const nodes: MdNodeList = [];
  let i = 0;

  const blankRun = (): number => {
    let n = 0;
    while (i < lines.length && !lineAt(lines, i).trim()) {
      n++;
      i++;
    }
    return n;
  };

  let pendingBlanks = 0;
  const push = (node: NodeInit, from: number, to: number): void => {
    const span = spanOf(lines, starts, from, to);
    const full: Node = { ...node, id: node.id ?? ids(span.start, span.end) };
    if (pendingBlanks) full.mdBlanksBefore = pendingBlanks;
    pendingBlanks = 0;
    nodes.push(full);
  };

  while (i < lines.length) {
    const line = lineAt(lines, i);
    if (!line.trim()) {
      pendingBlanks += blankRun();
      continue;
    }

    if (mdx && ESM_RE.test(line)) {
      const start = i;
      while (i < lines.length && lineAt(lines, i).trim()) i++;
      const text = lines.slice(start, i).join('\n');
      const im = text.match(/^import\s+(\w+)\s+from\s+['"]([^'"]+)['"]/);
      if (im && im[1] !== undefined && im[2] !== undefined) imports.push({ name: im[1], path: im[2] });
      else esm.push(text);
      push({ kind: 'raw-line', value: text, mdEsm: true }, start, i);
      continue;
    }

    if (/^\s{0,3}</.test(line)) {
      const start = i;
      while (i < lines.length && lineAt(lines, i).trim()) i++;
      const text = lines.slice(start, i).join('\n');
      const parsed = parseTemplate(text, null, { origin: spanOf(lines, starts, start, i).start });
      const oneNode = parsed.clean && parsed.nodes.length === 1;
      if (!mdx && !oneNode) {
        push({ kind: 'raw-line', value: text }, start, i);
        continue;
      }
      if (parsed.clean && parsed.nodes.length) {
        const only = parsed.nodes[0];
        if (parsed.nodes.length === 1 && only) only.mdSource = text;
        for (const n of parsed.nodes) push(n, start, i);
      } else {
        push({ kind: 'raw-line', value: text }, start, i);
      }
      continue;
    }

    const fence = line.match(FENCE_RE);
    if (fence) {
      const indent = fence[1] ?? '';
      const marker = fence[2] ?? '';
      const info = fence[3] ?? '';
      const char = marker.charAt(0);
      const body: string[] = [];
      const open = i;
      i++;
      let closed = false;
      while (i < lines.length) {
        const close = lineAt(lines, i).match(/^(\s{0,3})(`{3,}|~{3,})\s*$/);
        const closeFence = close?.[2];
        if (close && closeFence && closeFence.charAt(0) === char && closeFence.length >= marker.length) {
          i++;
          closed = true;
          break;
        }
        body.push(lineAt(lines, i));
        i++;
      }
      const bodyFrom = open + 1;
      const bodySpan = spanOf(lines, starts, bodyFrom, bodyFrom + body.length);
      push({
        kind: 'element',
        name: 'pre',
        props: info.trim() ? { lang: { type: 'string', value: info.trim() } } : {},
        children: body.length ? [{ id: ids(bodySpan.start, bodySpan.end, 't'), kind: 'text', value: body.join('\n') }] : [],
        mdIndent: indent,
        mdFence: marker,
        mdInfo: info,
        mdUnclosed: !closed || undefined,
      }, open, i);
      continue;
    }

    const rule = line.match(RULE_RE);
    if (rule) {
      const at = i;
      i++;
      push({ kind: 'element', name: 'hr', props: {}, children: null, mdRaw: line }, at, i);
      continue;
    }

    const atx = line.match(ATX_RE);
    if (atx) {
      const indent = atx[1] ?? '';
      const hashes = atx[2] ?? '';
      const gap = atx[3] ?? '';
      const text = atx[4] ?? '';
      const trail = atx[5] ?? '';
      const at = i;
      const lineStart = starts[i] ?? 0;
      const textStart = lineStart + indent.length + hashes.length + gap.length;
      push({
        kind: 'element',
        name: `h${hashes.length}`,
        props: {},
        children: text ? [{ id: ids(textStart, textStart + text.length, 't'), kind: 'text', value: text }] : [],
        mdIndent: indent,
        mdGap: gap,
        mdTrail: trail,
      }, at, at + 1);
      i++;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const start = i;
      const inner: string[] = [];
      const innerStarts: number[] = [];
      let gap = ' ';
      while (i < lines.length) {
        const q = lineAt(lines, i).match(QUOTE_RE);
        if (!q) {
          if (!lineAt(lines, i).trim() || /^\s{0,3}(#|>|```|~~~|[-*+]\s|\d+[.)]\s)/.test(lineAt(lines, i))) break;
          inner.push(lineAt(lines, i));
          innerStarts.push(starts[i] ?? 0);
          i++;
          continue;
        }
        if (q[2]) gap = q[2];
        const prefix = (q[1]?.length ?? 0) + 1 + (q[2]?.length ?? 0);
        inner.push(q[3] ?? '');
        innerStarts.push((starts[i] ?? 0) + prefix);
        i++;
      }
      push({
        kind: 'element',
        name: 'blockquote',
        props: {},
        children: parseBlocks(inner, { mdx, imports, esm, starts: innerStarts, ids }),
        mdGap: gap,
      }, start, i);
      continue;
    }

    const bullet = line.match(BULLET_RE);
    const ordered = line.match(ORDERED_RE);
    if (bullet || ordered) {
      const listMatch = bullet || ordered;
      if (!listMatch) continue;
      const listIndent = listMatch[1] ?? '';
      const ol = !!ordered;
      const items: Node[] = [];
      let looseSeen = false;
      let marker = (ol ? ordered?.[3] : bullet?.[2]) ?? '';
      const start = ol ? Number(ordered?.[2]) : null;
      let numbers: number[] = [];
      const listFrom = i;

      while (i < lines.length) {
        const b = lineAt(lines, i).match(BULLET_RE);
        const o = lineAt(lines, i).match(ORDERED_RE);
        const m = ol ? o : b;
        if (!m || m[1] !== listIndent) break;
        if (ol ? m[3] !== marker : m[2] !== marker) break;
        if (ol) numbers.push(Number(m[2]));
        const gap = (ol ? m[4] : m[3]) ?? '';
        const first = (ol ? m[5] : m[4]) ?? '';
        const numLen = (m[2] ?? '').length;
        const contentIndent = listIndent.length + (ol ? numLen + 1 : 1) + gap.length;
        const itemFrom = i;
        const inner: string[] = [first];
        const innerStarts: number[] = [(starts[i] ?? 0) + contentIndent];
        i++;
        while (i < lines.length) {
          if (!lineAt(lines, i).trim()) {
            let j = i;
            while (j < lines.length && !lineAt(lines, j).trim()) j++;
            if (j < lines.length && lineAt(lines, j).startsWith(' '.repeat(contentIndent))) {
              looseSeen = true;
              for (let k = i; k < j; k++) {
                inner.push('');
                innerStarts.push(starts[k] ?? 0);
              }
              i = j;
              continue;
            }
            break;
          }
          if (!lineAt(lines, i).startsWith(' '.repeat(contentIndent))) break;
          inner.push(lineAt(lines, i).slice(contentIndent));
          innerStarts.push((starts[i] ?? 0) + contentIndent);
          i++;
        }
        const itemSpan = spanOf(lines, starts, itemFrom, i);
        items.push({
          id: ids(itemSpan.start, itemSpan.end),
          kind: 'element',
          name: 'li',
          props: {},
          children: parseBlocks(inner, { mdx, imports, esm, starts: innerStarts, ids }),
          mdGap: gap,
        });
      }

      push({
        kind: 'element',
        name: ol ? 'ol' : 'ul',
        props: ol && start !== 1 ? { start: { type: 'string', value: String(start) } } : {},
        children: items,
        mdIndent: listIndent,
        mdMarker: marker,
        mdLoose: looseSeen || undefined,
        mdNumbers: ol ? numbers : undefined,
      }, listFrom, i);
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && /^[\s|:-]+$/.test(lineAt(lines, i + 1)) && lineAt(lines, i + 1).includes('-')) {
      const start = i;
      while (i < lines.length && lineAt(lines, i).trim()) i++;
      push({ kind: 'raw-line', value: lines.slice(start, i).join('\n') }, start, i);
      continue;
    }

    const start = i;
    while (i < lines.length && lineAt(lines, i).trim()) {
      if (
        i > start &&
        (ATX_RE.test(lineAt(lines, i)) ||
          FENCE_RE.test(lineAt(lines, i)) ||
          RULE_RE.test(lineAt(lines, i)) ||
          QUOTE_RE.test(lineAt(lines, i)) ||
          /^\s{0,3}</.test(lineAt(lines, i)) ||
          SETEXT_RE.test(lineAt(lines, i)))
      ) {
        break;
      }
      i++;
    }
    const text = lines.slice(start, i).join('\n');

    if (i < lines.length && SETEXT_RE.test(lineAt(lines, i))) {
      const contentEnd = i;
      const underline = lineAt(lines, i);
      i++;
      const textSpan = spanOf(lines, starts, start, contentEnd);
      push({
        kind: 'element',
        name: underline.trim()[0] === '=' ? 'h1' : 'h2',
        props: {},
        children: [{ id: ids(textSpan.start, textSpan.end, 't'), kind: 'text', value: text }],
        mdSetext: underline,
      }, start, i);
      continue;
    }
    const img = text.match(IMAGE_ONLY_RE);
    if (img) {
      const props: Record<string, PropValue> = { src: { type: 'string', value: img[2] ?? '' } };
      if (img[1]) props['alt'] = { type: 'string', value: img[1] };
      if (img[3]) props['title'] = { type: 'string', value: img[3] };
      push({ kind: 'element', name: 'img', props, children: null, mdImage: true }, start, i);
      continue;
    }
    const textSpan = spanOf(lines, starts, start, i);
    push({
      kind: 'element',
      name: 'p',
      props: {},
      children: [{ id: ids(textSpan.start, textSpan.end, 't'), kind: 'text', value: text }],
    }, start, i);
  }

  nodes.mdTrailingBlanks = pendingBlanks;
  return nodes;
}


function serializeBlocks(nodes: MdNodeList | Node[], out: string[]): void {
  for (const node of nodes || []) {
    for (let b = 0; b < (node.mdBlanksBefore || 0); b++) out.push('');
    serializeBlock(node, out);
  }
  const trailing = Array.isArray(nodes) && 'mdTrailingBlanks' in nodes ? nodes.mdTrailingBlanks || 0 : 0;
  for (let b = 0; b < trailing; b++) out.push('');
}

const textOf = (n: Node): string =>
  (childrenOf(n) || [])
    .map((c: Node) => (c.kind === 'text' ? c.value ?? '' : ''))
    .join('');

function serializeBlock(node: Node, out: string[]): void {
  switch (node.kind) {
    case 'raw-line':
      out.push(...String(node.value ?? '').split('\n'));
      return;
    case 'raw':
      out.push(...String(node.inner ?? '').split('\n'));
      return;
    case 'text':
      out.push(...String(node.value ?? '').split('\n'));
      return;
    case 'comment':
      out.push(`<!--${node.value}-->`);
      return;
    case 'element':
      if (serializeMarkdownElement(node, out)) return;
      break;
    default:
      break;
  }

  const text = serializeNodes([node]).replace(/\n$/, '');
  if (node.mdSource != null) {
    const original = parseTemplate(node.mdSource);
    if (original.clean && original.nodes.length === 1 && serializeNodes(original.nodes).replace(/\n$/, '') === text) {
      out.push(...node.mdSource.split('\n'));
      return;
    }
  }
  out.push(...text.split('\n'));
}

function serializeMarkdownElement(node: ElementNode, out: string[]): boolean {
  const name = node.name || '';
  const indent = node.mdIndent ?? '';

  if (/^h[1-6]$/.test(name)) {
    if (node.mdSetext) {
      out.push(textOf(node));
      out.push(node.mdSetext);
      return true;
    }
    const hashes = '#'.repeat(Number(name[1]));
    out.push(`${indent}${hashes}${node.mdGap ?? ' '}${textOf(node)}${node.mdTrail ?? ''}`);
    return true;
  }

  if (name === 'p') {
    out.push(...textOf(node).split('\n'));
    return true;
  }

  if (name === 'hr') {
    out.push(node.mdRaw ?? '---');
    return true;
  }

  if (name === 'img') {
    const val = (p: string): string => {
      const prop = node.props?.[p];
      return prop && 'value' in prop ? String(prop.value ?? '') : '';
    };
    const title = val('title') ? ` "${val('title')}"` : '';
    out.push(`![${val('alt')}](${val('src')}${title})`);
    return true;
  }

  if (name === 'pre') {
    const fence = node.mdFence ?? '```';
    const langProp = node.props?.['lang'];
    const info = node.mdInfo ?? (langProp && 'value' in langProp ? String(langProp.value ?? '') : '');
    out.push(`${indent}${fence}${info}`);
    out.push(...textOf(node).split('\n').filter((l: string, idx: number, arr: string[]) => !(arr.length === 1 && l === '')));
    if (!node.mdUnclosed) out.push(`${indent}${fence}`);
    return true;
  }

  if (name === 'blockquote') {
    const inner: string[] = [];
    serializeBlocks(node.children || [], inner);
    const gap = node.mdGap ?? ' ';
    for (const l of inner) out.push(l ? `>${gap}${l}` : '>');
    return true;
  }

  if (name === 'ul' || name === 'ol') {
    const ol = name === 'ol';
    const marker = node.mdMarker ?? (ol ? '.' : '-');
    const startProp = node.props?.['start'];
    const start = Number(startProp && 'value' in startProp ? startProp.value ?? 1 : 1) || 1;
    (node.children || []).forEach((item: Node, idx: number) => {
      for (let b = 0; b < (item.mdBlanksBefore || 0); b++) out.push('');
      const num = ol ? String(node.mdNumbers?.[idx] ?? start + idx) : '';
      const bullet = ol ? `${num}${marker}` : marker;
      const gap = (item.kind === 'element' ? item.mdGap : undefined) ?? ' ';
      const inner: string[] = [];
      serializeBlocks(childrenOf(item) || [], inner);
      const pad = ' '.repeat(indent.length + bullet.length + gap.length);
      inner.forEach((l: string, k: number) => {
        if (k === 0) out.push(`${indent}${bullet}${gap}${l}`);
        else out.push(l ? pad + l : '');
      });
      if (!inner.length) out.push(`${indent}${bullet}`);
    });
    return true;
  }

  return false;
}


export function parseMarkdownPage(source: string, { mdx = false }: { mdx?: boolean } = {}): { editable: true; model: PageModel } {
  const { frontmatter, body, offset } = splitFrontmatter(source);
  const imports: PageImport[] = [];
  const esm: string[] = [];
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  const endsWithNewline = lines.length > 0 && lines[lines.length - 1] === '';
  if (endsWithNewline) lines.pop();

  const nodes = parseBlocks(lines, {
    mdx,
    imports,
    esm,
    starts: lineStarts(lines, eol, offset),
    ids: nodeIds('m'),
  });

  return {
    editable: true,
    model: {
      format: mdx ? 'mdx' : 'md',
      imports,
      extraFrontmatter: frontmatter ?? '',
      frontmatterLang: 'yaml',
      layoutPath: layoutFromFrontmatter(frontmatter ?? ''),
      nodes,
      mdEol: eol,
      mdEndsWithNewline: endsWithNewline,
      mdHasFrontmatter: frontmatter != null,
    },
  };
}

export function serializeMarkdownPage(model: PageModel): string {
  const out: string[] = [];
  const fm = model.extraFrontmatter ?? '';
  if (model.mdHasFrontmatter || fm.trim()) {
    out.push('---');
    if (fm !== '') out.push(...fm.split('\n'));
    out.push('---');
  }
  serializeBlocks(model.nodes || [], out);
  const eol = model.mdEol || '\n';
  return out.join(eol) + (model.mdEndsWithNewline === false ? '' : eol);
}

