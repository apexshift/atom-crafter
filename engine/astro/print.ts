import { ATTR, COMMENT, RAW_QUERY } from '../../shared/canvasProtocol.ts';
import { encodeText } from '../htmlText.ts';
import type { PageImport, PageModel } from '../../shared/domain/pageModel.ts';
import {
  childrenOf,
  isTag,
  propsOf,
  type CondNode,
  type MapNode,
  type Node,
  type Props,
  type PropValue,
  type TagNode,
  type TextNode,
} from '../../shared/domain/pageNode.ts';
import { blockHead, collapseText, normalizeHead, textValue } from './scan.ts';
import { isInlineRun, parseTemplate } from './parseTemplate.ts';

function attrsAsWritten(node: TagNode): string | null {
  if (!node.attrSource) return null;
  const flat = (t: string): string => t.replace(/\s+/g, ' ').trim();
  return flat(node.attrSource) === flat(serializeAttrs(node.props)) ? node.attrSource : null;
}

function serializeAttrs(props: Props | null | undefined): string {
  const parts: string[] = [];
  for (const [name, v] of Object.entries(props || {})) {
    if (v?.type === 'spread') {
      parts.push(`{...${v.value}}`);
    } else if (v == null || v.type === 'bare') {
      parts.push(name);
    } else if (v.type === 'expr') {
      parts.push(`${name}={${v.value}}`);
    } else {
      parts.push(`${name}="${String(v.value).replace(/"/g, '&quot;')}"`);
    }
  }
  return parts.length ? ' ' + parts.join(' ') : '';
}

type FrontmatterParts = Pick<PageModel, 'imports' | 'frontmatterLead' | 'extraFrontmatter' | 'extraFrontmatterSpaced'>;

function serializeImports(model: FrontmatterParts, lines: string[], specFor?: ((imp: PageImport) => string) | null): void {
  const done = new Set();
  for (const imp of model.imports) {
    if (done.has(imp)) continue;

    const q = imp.quote === '"' ? '"' : "'";
    if (!imp.named) {
      lines.push(`import ${imp.name} from ${q}${specFor ? specFor(imp) : imp.path}${q};`);
      continue;
    }
    const group = model.imports.filter((i) => i.named && i.path === imp.path);
    for (const g of group) done.add(g);
    const specs = group.map((g) => {
      const base = g.imported && g.imported !== g.name ? `${g.imported} as ${g.name}` : g.name;
      return g.typeOnly ? `type ${base}` : base;
    });
    lines.push(`import { ${specs.join(', ')} } from ${q}${imp.path}${q};`);
  }
}

function serializeFrontmatter(model: FrontmatterParts, lines: string[], specFor?: ((imp: PageImport) => string) | null): void {
  const start = lines.length;
  if (model.frontmatterLead) lines.push(model.frontmatterLead);
  serializeImports(model, lines, specFor);
  if (model.extraFrontmatter) {

    if (lines.length > start && model.extraFrontmatterSpaced !== false) lines.push('');
    lines.push(model.extraFrontmatter);
  }
}

export function frontmatterText(model: FrontmatterParts): string {
  const lines: string[] = [];
  serializeFrontmatter(model, lines);
  return lines.join('\n');
}

export function frontmatterImportCount(model: FrontmatterParts): number {
  return frontmatterText(model).match(/^[ \t]*import(?=[\s{'"*])/gm)?.length ?? 0;
}

export function serializePage(model: PageModel): string {

  const fmLines: string[] = [];
  serializeFrontmatter(model, fmLines);
  const lines = [];
  if (fmLines.length || model.hadFrontmatter !== false) {
    lines.push('---', ...fmLines, '---');
  }

  for (const node of model.nodes) serializeNode(node, '', lines);

  for (let i = 0; i < (model.trailingBlank || 0); i++) lines.push('');
  return lines.join('\n') + '\n';
}

function inlineString(nodes: Node[]): string {
  let out = '';
  for (const n of nodes) {

    if (n.kind === 'text') out += textOut(n);
    else if (n.kind === 'expr') out += n.value ?? '';
    else if (n.kind !== 'element') continue;
    else if (n.children === null) {
      out += n.name === 'br' ? '<br />' : `<${n.name}${serializeAttrs(n.props)} />`;
    } else if ((n.children ?? []).length === 0) {

      out += `<${n.name}${serializeAttrs(n.props)}></${n.name}>`;
    } else {
      out += `<${n.name}${serializeAttrs(n.props)}>${inlineString(n.children ?? [])}</${n.name}>`;
    }
  }
  return out;
}

function tagInlineRun(nodes: Node[], path: string): Node[] {
  return nodes.map((n, i) => {
    if (n.kind !== 'element') return n;
    const childPath = `${path}.${i}`;
    const tagged: Node = {
      ...n,
      source: undefined,
      props: { ...n.props, [ATTR.path]: { type: 'string', value: childPath } },
    };
    if (Array.isArray(n.children) && n.children.length > 0) {
      tagged.children = tagInlineRun(n.children, childPath);
    }
    return tagged;
  });
}

function textAsWritten(node: TextNode): string | null | undefined {
  if (!node.source) return node.value;
  return textValue(node.source) === node.value ? node.source : null;
}

function textOut(node: TextNode): string {
  const source = node.source;
  return source != null && textValue(source) === node.value
    ? collapseText(source)
    : encodeText(node.value);
}

function reindentRun(source: string, indent: string): string {
  const lines = source.split('\n');
  const base = lines[lines.length - 1];
  if (base === undefined || lines.length < 2 || !/^[ \t]*$/.test(base) || base === indent) return source;
  let shift: (line: string) => string;
  if (indent.startsWith(base)) {
    const add = indent.slice(base.length);
    shift = (line: string) => (line.trim() ? add + line : line);
  } else if (base.startsWith(indent)) {
    const drop = base.slice(indent.length);
    shift = (line: string) => (line.startsWith(drop) ? line.slice(drop.length) : line);
  } else {
    return source;
  }
  const first = lines[0] ?? '';
  return [first, ...lines.slice(1, -1).map(shift), indent].join('\n');
}

const flatten = (t: string): string => t.replace(/\s+/g, ' ').trim();

const squash = (t: string): string => t.replace(/\s+/g, '');

function inlineRunUnchanged(node: TagNode): boolean {
  return (
    !!node.source &&
    node.source.includes('\n') &&

    squash(collapseText(node.source)) === squash(inlineString(node.children || []))
  );
}

function blockAsWritten(node: MapNode | CondNode, indent: string): string[] | null {
  if (!node.source) return null;
  const probe: Node = { ...node, source: undefined, blankBefore: 0, blankAfter: 0 };
  const rebuilt: string[] = [];
  serializeNode(probe, '', rebuilt);
  const flat = (t: string): string => t.replace(/[\s(){}]+/g, '').trim();
  if (flat(rebuilt.join('\n')) !== flat(node.source)) return null;
  const src = node.source.split('\n');
  const lastSrc = src[src.length - 1] ?? '';
  const base = (lastSrc.match(/^[ \t]*/) || [''])[0] ?? '';
  return src.map((line: string, i: number) =>
    i === 0
      ? indent + line
      : line.startsWith(base)
        ? indent + line.slice(base.length)
        : line
  );
}

function serializeCondBody(node: CondNode, indent: string, lines: string[]): void {
  const kidsOf = (i: number): Node[] => childrenOf(node.children?.[i]) || [];
  const thenKids = kidsOf(0);
  const elseKids = node.op === '&&' ? null : kidsOf(1);
  const chained =
    elseKids && elseKids.length === 1 && elseKids[0]?.kind === 'cond' ? elseKids[0] : null;

  const tail = elseKids === null ? '' : chained ? ' :' : elseKids.length ? ' : (' : ' : null';
  const head = `${node.test} ${node.op === '&&' ? '&&' : '?'} `;

  const branchOut = (kids: Node[], at: string): void => {
    const only = kids[0];
    if (kids.length === 1 && only && only.kind === 'expr') {
      const raw = String(only.value ?? '').trim().replace(/^\{/, '').replace(/\}$/, '');
      raw.split('\n').forEach((line, i) => lines.push(i === 0 ? at + line : line));
      return;
    }
    for (const child of kids) serializeNode(child, at, lines);
  };
  if (thenKids.length) {
    lines.push(indent + head + '(');
    branchOut(thenKids, indent + '  ');
    lines.push(indent + ')' + tail);
  } else {
    lines.push(indent + head + 'null' + tail);
  }
  if (chained) {
    serializeCondBody(chained, indent, lines);
  } else if (elseKids && elseKids.length) {
    branchOut(elseKids, indent + '  ');
    lines.push(indent + ')');
  }
}

function serializeNode(node: Node, indent: string, lines: string[]): void {

  if (node.kind === 'chunk-group') return;

  for (let i = 0; i < (node.blankBefore || 0); i++) lines.push('');
  if (isTag(node) && (node.chunkFile || node.chunkAggregate)) {
    lines.push(`${indent}<${node.name}${serializeAttrs(node.props)} />`);
    return;
  }
  switch (node.kind) {
    case 'text': {

      const written = textAsWritten(node);
      if (written == null || !written.includes('\n')) {

        lines.push(indent + textOut(node).replace(/^ +| +$/g, ''));
        return;
      }
      const body = written.replace(/^[ \t]*\r?\n/, '').replace(/\s+$/, '');
      const [first = '', ...more] = body.split('\n');
      lines.push(indent + first.replace(/^[ \t]+/, ''));
      for (const line of more) lines.push(line);
      return;
    }
    case 'expr': {

      const exprLines = (node.value ?? '').split('\n');
      lines.push(indent + (exprLines[0] ?? ''));
      for (let i = 1; i < exprLines.length; i++) lines.push(exprLines[i] ?? '');
      return;
    }
    case 'map': {
      const keptMap = blockAsWritten(node, indent);
      if (keptMap) {
        for (const line of keptMap) lines.push(line);
        return;
      }
      lines.push(indent + '{');

      if (node.body && node.body.length) {
        lines.push(indent + '  ' + blockHead(node.head ?? ''));
        for (const line of node.body) lines.push(indent + '    ' + line);
        lines.push(indent + '    return (');
        for (const child of node.children || []) {
          serializeNode(child, indent + '      ', lines);
        }
        lines.push(indent + '    );');
        lines.push(indent + '  })');
        lines.push(indent + '}');
        return;
      }

      if (node.bare) {
        lines.push(indent + '  ' + (node.head ?? '').replace(/\($/, '').trimEnd());
        for (const child of node.children || []) {
          serializeNode(child, indent + '    ', lines);
        }
        lines.push(indent + '  )');
        lines.push(indent + '}');
        return;
      }

      const kept =
        node.headSource && normalizeHead(node.headSource) === node.head ? node.headSource : null;

      let inner = '';
      if (kept) {
        const headLines = kept.split('\n');
        for (const line of headLines) lines.push(line ? indent + '  ' + line : '');
        const lastHead = headLines[headLines.length - 1] ?? '';
        inner = (lastHead.match(/^[ \t]*/) ?? [''])[0] ?? '';
      } else {
        lines.push(indent + '  ' + (node.head ?? ''));
      }
      for (const child of node.children || []) {
        serializeNode(child, indent + '  ' + inner + '  ', lines);
      }
      lines.push(indent + '  ' + inner + '))');
      lines.push(indent + '}');
      return;
    }
    case 'cond': {
      const kept = blockAsWritten(node, indent);
      if (kept) {
        for (const line of kept) lines.push(line);
        return;
      }
      lines.push(indent + '{');
      serializeCondBody(node, indent + '  ', lines);
      lines.push(indent + '}');
      return;
    }
    case 'branch':

      for (const child of node.children || []) serializeNode(child, indent, lines);
      return;
    case 'comment':
      lines.push(
        node.jsx ? `${indent}{/*${node.value}*/}` : `${indent}<!--${node.value}-->`
      );
      return;
    case 'raw-line':
      lines.push(indent + node.value);
      return;
    case 'raw': {
      const open = `${indent}<${node.name}${serializeAttrs(node.props)}>`;

      const inner = (node.inner ?? '').replace(/^\r?\n/, '').replace(/\r?\n[ \t]*$/, '');

      if (!inner.trim()) {
        lines.push(`${open}</${node.name}>`);
        return;
      }
      lines.push(open);
      for (const line of inner.split('\n')) lines.push(line);
      lines.push(`${indent}</${node.name}>`);
      return;
    }
    default: {
      const kept = attrsAsWritten(node);
      const attrs = kept === null ? serializeAttrs(node.props) : kept;

      const closeTag =
        node.closeSource && node.closeSource.startsWith(`</${node.name}`)
          ? node.closeSource
          : `</${node.name}>`;
      const openTag = (close: string): void => {

        const tail = kept !== null && /\s$/.test(attrs) ? close.replace(/^ /, '') : close;
        const text = `${indent}<${node.name}${attrs}${tail}`;
        for (const line of text.split('\n')) lines.push(line);
      };
      if (node.children === null) {
        openTag(node.tightClose ? '/>' : ' />');
        return;
      }

      if ((node.children ?? []).length > 0 && isInlineRun(node.children ?? [])) {

        if (inlineRunUnchanged(node)) {
          openTag(`>${reindentRun(node.source ?? '', indent)}${closeTag}`);
          return;
        }
        openTag(`>${inlineString(node.children ?? []).trim()}${closeTag}`);
        return;
      }
      if ((node.children ?? []).length === 0) {
        openTag(`>${node.source ? reindentRun(node.source, indent) : ''}${closeTag}`);
        return;
      }
      openTag('>');
      for (const child of node.children ?? []) serializeNode(child, indent + '  ', lines);
      for (let i = 0; i < (node.blankAfter || 0); i++) lines.push('');
      for (const line of `${indent}${closeTag}`.split('\n')) lines.push(line);
    }
  }
}

export function serializePageMarked(model: PageModel, prefix: string = ''): string {
  const marks = chunkImportMarks(model);
  const lines: string[] = ['---'];

  serializeFrontmatter(model, lines, (imp) => {
    const mark = /\.html\?raw$/i.test(imp.path) ? marks.get(imp.name) : null;
    return mark
      ? `${imp.path}&${RAW_QUERY.mark}=${mark.path}${mark.group ? `&${RAW_QUERY.group}=1` : ''}`
      : imp.path;
  });
  lines.push('---');

  model.nodes.forEach((node, i) => serializeNodeMarked(node, '', lines, `${prefix}${i}`, false, true));
  return lines.join('\n') + '\n';
}

const markerFor = (path: string, kind: 's' | 'e', inSlotContent: boolean): string =>
  inSlotContent
    ? `<Fragment set:html={${JSON.stringify(COMMENT.html(kind, path))}} />`
    : COMMENT.html(kind, path);

function serializeNodeMarked(node: Node, indent: string, lines: string[], path: string, inSlot: boolean = false, atRoot: boolean = false): void {
  if (node.kind === 'chunk-group') return;

  const slotVal = propsOf(node)?.['slot'];
  const slotted = slotVal && slotVal.type === 'string' && !!slotVal.value;
  const tagInPlace = slotted && node.kind === 'element';
  const slotAttr = slotted ? ` slot="${slotVal.value}"` : '';
  if (!tagInPlace) {
    lines.push(
      slotted
        ? `${indent}<template${slotAttr} ${ATTR.markerStart}="${path}"></template>`
        : indent + markerFor(path, 's', inSlot)
    );
  }

  const carryPath =
    (node.kind === 'element' || node.kind === 'component') &&
    node.name !== 'Fragment' &&
    node.name !== 'slot';

  const forwards = Object.keys(propsOf(node) || {}).some((k) => k.startsWith('...'));

  const carriesCaller = forwards || atRoot;
  const pathProp: PropValue = carriesCaller
    ? {
        type: 'expr',
        value: `[${JSON.stringify(path)}, Astro.props[${JSON.stringify(ATTR.path)}]].filter(Boolean).join(" ")`,
      }
    : { type: 'string', value: path };
  const withPath = (props: Props | undefined): Props =>
    forwards && node.kind === 'element'
      ? { [ATTR.path]: pathProp, ...props }
      : { ...props, [ATTR.path]: pathProp };
  if (
    (node.kind === 'component' || node.kind === 'element') &&
    !node.chunkFile &&
    !node.chunkAggregate &&
    Array.isArray(node.children) &&

    !(node.children.length > 0 && isInlineRun(node.children))
  ) {
    const attrs = serializeAttrs(carryPath ? withPath(node.props) : node.props);
    lines.push(`${indent}<${node.name}${attrs}>`);
    node.children.forEach((child, i) =>
      serializeNodeMarked(child, indent + '  ', lines, `${path}.${i}`, node.kind === 'component'),
    );
    lines.push(`${indent}</${node.name}>`);
  } else if (node.kind === 'map') {

    lines.push(indent + '{');
    const loopBody = (bodyIndent: string): void => {
      lines.push(bodyIndent + '<Fragment>');
      (node.children || []).forEach((child, i) =>
        serializeNodeMarked(child, bodyIndent + '  ', lines, `${path}.${i}`, true)
      );
      lines.push(bodyIndent + '</Fragment>');
    };
    if (node.body && node.body.length) {
      lines.push(indent + '  ' + blockHead(node.head ?? ''));
      for (const line of node.body) lines.push(indent + '    ' + line);
      lines.push(indent + '    return (');
      loopBody(indent + '      ');
      lines.push(indent + '    );');
      lines.push(indent + '  })');
      lines.push(indent + '}');
      return;
    }
    lines.push(indent + '  ' + node.head);
    loopBody(indent + '    ');
    lines.push(indent + '  ))');
    lines.push(indent + '}');
  } else if (node.kind === 'cond') {

    const branches = node.children || [];
    const inner = indent + '    ';
    const branchOut = (branch: Node | undefined, i: number): void => {
      lines.push(inner + '<Fragment>');

      if (branch) serializeNodeMarked(branch, inner + '  ', lines, `${path}.${i}`, true, atRoot);
      lines.push(inner + '</Fragment>');
    };
    lines.push(indent + '{');
    lines.push(indent + '  ' + node.test + (node.op === '&&' ? ' && (' : ' ? ('));
    branchOut(branches[0], 0);
    if (node.op === '&&') {
      lines.push(indent + '  )');
    } else {
      lines.push(indent + '  ) : (');
      branchOut(branches[1], 1);
      lines.push(indent + '  )');
    }
    lines.push(indent + '}');
  } else if (node.kind === 'branch') {

    (node.children || []).forEach((child, i) =>
      serializeNodeMarked(child, indent, lines, `${path}.${i}`, inSlot, atRoot)
    );
  } else if (isTag(node)) {
    const base = carryPath ? { ...node, props: withPath(node.props) } : node;
    const inlineKids =
      !node.chunkFile &&
      !node.chunkAggregate &&
      Array.isArray(node.children) &&
      node.children.length > 0 &&
      isInlineRun(node.children);
    serializeNode(
      inlineKids
        ? { ...base, source: undefined, children: tagInlineRun(node.children ?? [], path) }
        : base,
      indent,
      lines
    );
  } else {
    serializeNode(node, indent, lines);
  }
  if (!tagInPlace) {
    lines.push(
      slotted
        ? `${indent}<template${slotAttr} ${ATTR.markerEnd}="${path}"></template>`
        : indent + markerFor(path, 'e', inSlot)
    );
  }
}

export function serializeNodes(nodes: Node[]): string {
  const lines: string[] = [];
  for (const node of nodes) serializeNode(node, '', lines);
  return lines.join('\n') + '\n';
}

function chunkImportMarks(model: PageModel): Map<string, { path: string; group: boolean }> {
  const marks = new Map();
  const walk = (list: Node[], prefix: string): void => {
    list.forEach((node: Node, i: number) => {
      const p = prefix ? `${prefix}.${i}` : String(i);
      if ((node.kind === 'chunk-group' || isTag(node)) && node.chunkFile) {
        const group = node.kind === 'chunk-group';
        const setHtml = propsOf(node)?.['set:html'];
        const ident = group
          ? node.name
          : setHtml && setHtml.type !== 'bare' && 'value' in setHtml
            ? String(setHtml.value ?? '').trim()
            : undefined;
        if (ident) marks.set(ident, { path: p, group });
      }
      const kids = childrenOf(node);
      if (Array.isArray(kids)) walk(kids, p);
    });
  };
  walk(model.nodes, '');
  return marks;
}

export function markChunkHtml(source: string, prefix: string, group?: boolean): string | null {
  const { nodes, clean } = parseTemplate(source);
  if (!clean) return null;
  const lines: string[] = [];
  if (group) lines.push(COMMENT.htmlStart(prefix));
  nodes.forEach((node, i) => serializeNodeMarked(node, '', lines, `${prefix}.${i}`));
  if (group) lines.push(COMMENT.htmlEnd(prefix));
  return lines.join('\n') + '\n';
}
