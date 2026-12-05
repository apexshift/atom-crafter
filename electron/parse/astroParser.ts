// Parses .astro pages into an editable tree model and serializes the model
// back to clean .astro source.
//
// Node kinds:
//   component — <Hero .../> or <Section>...</Section> (capitalized)
//   element   — <div>, <img/>, any lowercase tag
//   text      — text content between tags (may contain {expressions})
//   comment   — <!-- ... -->
//   raw       — <style>/<script> blocks whose inner content is kept verbatim
//   …and the expression, markdown and chunk kinds — the full list is
//   NODE_KINDS in shared/nodeKinds.ts, shared with the renderer's Node union.
//
// children: null = self-closing, [] = paired-but-empty, [nodes] otherwise.
//
// Pages whose template can't be represented (stray '<', unclosed tags,
// fragments) are reported as not editable so the UI falls back to code view.

import fs from 'node:fs';
import path from 'node:path';
import type { AstroNode, PageModel } from '../../engine/astro/types.ts';
import { parseTemplate } from '../../engine/astro/parseTemplate.ts';
import { parsePage, type ParsePageOpts, type ParsePageResult } from '../../engine/astro/parsePage.ts';

export type { AstroNode, BailInfo, ParseTemplateResult, PropValue } from '../../engine/astro/types.ts';
export { parseAttrs, parseTemplate } from '../../engine/astro/parseTemplate.ts';
export type { PageImport, PageModel } from '../../engine/astro/types.ts';
export { markChunkHtml, serializeNodes, serializePage, serializePageMarked } from '../../engine/astro/print.ts';
export { parsePage, type ParsePageOpts, type ParsePageResult };
export { numberRules, parsePropSchema } from '../../engine/astro/propSchema.ts';
export type { NormalizedType, NumberRule, PropSchemaEntry } from '../../engine/astro/propSchema.ts';
export { defaultSlotInline, parseExtendsTag, parseSlots, rootTag } from '../../engine/astro/slots.ts';
export type { RootTagResult } from '../../engine/astro/slots.ts';

export type SelectionLocation = {
  file: string;
  startLine?: number;
  endLine?: number;
};

// ---------------------------------------------------------------------------
// HTML chunks
// ---------------------------------------------------------------------------
// Pages built as <Fragment set:html={x} /> where x is an import of
// "chunks/foo.html?raw" (or a joined array of them). The chunk files' markup
// is parsed into the Fragment's children so it's editable in the structure;
// edits are written back to the chunk file, never the page.

export function resolveChunks(model: PageModel, pagePath: string, opts: ParsePageOpts = {}): void {
  // ident -> absolute chunk file path
  const rawImports = new Map<string, string>();
  for (const imp of model.imports) {
    if (/\.html\?raw$/i.test(imp.path) && imp.path.startsWith('.')) {
      rawImports.set(
        imp.name,
        path.resolve(path.dirname(pagePath), imp.path.replace(/\?raw$/i, ''))
      );
    }
  }
  if (!rawImports.size) return;

  // const main = [a, b, c].join("") aggregations in the frontmatter.
  const aggregates = new Map<string, string[]>();
  const aggRe = /(?:const|let)\s+(\w+)\s*=\s*\[([^\]]*)\]\s*\.join\(/g;
  let am: RegExpExecArray | null;
  while ((am = aggRe.exec(model.extraFrontmatter || '')) !== null) {
    const body = am[2] ?? '';
    const idents = body.split(',').map((s) => s.trim()).filter(Boolean);
    const key = am[1];
    if (key && idents.length && idents.every((i) => /^\w+$/.test(i))) {
      aggregates.set(key, idents);
    }
  }

  const chunkScope = (hostId: string): string => `k.${hostId}`;

  const parseChunkFile = (filePath: string, scope: string): AstroNode[] | null => {
    try {
      // Chunk offsets are into the chunk file, not the page — locateSelection
      // switches files at the boundary node.
      const { nodes, clean } = parseTemplate(
        fs.readFileSync(filePath, 'utf8'),
        opts.locs ? 0 : null,
        { idPrefix: `${scope}.` },
      );
      return clean ? nodes : null;
    } catch {
      return null;
    }
  };

  const walk = (list: AstroNode[]): void => {
    for (const node of list) {
      if (
        node.kind === 'component' &&
        node.props?.['set:html']?.type === 'expr' &&
        node.children == null
      ) {
        const ref = node.props['set:html'].value.trim();
        if (rawImports.has(ref)) {
          const file = rawImports.get(ref);
          if (!file) continue;
          const children = parseChunkFile(file, chunkScope(node.id));
          if (children) {
            node.chunkFile = file;
            node.children = children;
          }
          continue;
        }
        if (aggregates.has(ref)) {
          const groups: AstroNode[] = [];
          const idents = aggregates.get(ref) ?? [];
          for (const ident of idents) {
            if (!rawImports.has(ident)) continue;
            const file = rawImports.get(ident);
            if (!file) continue;
            const groupId = `${chunkScope(node.id)}.g.${ident}`;
            const children = parseChunkFile(file, groupId);
            if (children) {
              groups.push({
                id: groupId,
                kind: 'chunk-group',
                name: ident,
                chunkFile: file,
                children,
              });
            }
          }
          if (groups.length) {
            node.children = groups;
            node.chunkAggregate = true;
          }
          continue;
        }
      }
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(model.nodes);
}

// ---------------------------------------------------------------------------
// Selection → source location
// ---------------------------------------------------------------------------

// 1-based line number of a source offset.
function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source.charAt(i) === '\n') line++;
  }
  return line;
}

// Where a canvas selection sits in source. `indexPath` is the "0.2.1" half of
// a "<file>#<path>" node key — '' for the file itself, 'frontmatter' for the
// frontmatter block. Reads the file from disk and parses it fresh, so the
// answer describes what an agent opening that file would actually see.
//
// The file returned isn't always the one asked for: chunk children are written
// in the imported .html, not in the page that pulls it in. A node with no
// range of its own (an unrepresentable file, a synthetic chunk group, a path
// that no longer resolves) comes back as a bare file.
export function locateSelection(absPath: string, indexPath?: string | null): SelectionLocation | null {
  let source;
  try {
    source = fs.readFileSync(absPath, 'utf8');
  } catch {
    return null;
  }
  const bare = { file: absPath };
  if (!indexPath) return bare;

  const parsed = parsePage(source, { locs: true });
  if (!parsed.editable) return bare;
  if (indexPath === 'frontmatter') {
    return parsed.model.bodyStart
      ? { file: absPath, startLine: 1, endLine: lineOf(source, parsed.model.bodyStart - 1) }
      : bare;
  }
  resolveChunks(parsed.model, absPath, { locs: true });

  let file = absPath;
  let list: AstroNode[] | null | undefined = parsed.model.nodes;
  let node: AstroNode | null = null;
  for (const part of indexPath.split('.')) {
    // Stepping past a chunk boundary: everything below it is written in the
    // chunk file, while the boundary node itself belongs to the page.
    if (node?.chunkFile) file = node.chunkFile;
    node = Array.isArray(list) ? list[Number(part)] ?? null : null;
    if (!node) return { file };
    list = node.children;
  }
  if (!node) return { file };
  // A branch has no markup of its own. `{render && ( … )}` writes one brace, a
  // condition and then the contents — so nothing in the file is the branch, and
  // it was the one kind of node a selection could not be turned into a line
  // range. What it stands for is what is inside it.
  let spanStart = node.start;
  let spanEnd = node.end;
  if (typeof spanStart !== 'number' && Array.isArray(node.children)) {
    const placed = node.children.filter((c) => typeof c.start === 'number');
    const firstPlaced = placed[0];
    const lastPlaced = placed[placed.length - 1];
    if (firstPlaced && lastPlaced && typeof firstPlaced.start === 'number' && typeof lastPlaced.end === 'number') {
      spanStart = firstPlaced.start;
      spanEnd = lastPlaced.end;
    }
  }
  if (typeof spanStart !== 'number' || typeof spanEnd !== 'number') return { file };

  let text = source;
  if (file !== absPath) {
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      return { file };
    }
  }
  // Text nodes run from the end of the previous tag, so their range starts and
  // ends in whitespace on lines that hold nothing else. Tighten it to the
  // lines the content is actually on.
  let start = spanStart;
  let end = Math.min(spanEnd, text.length);
  while (start < end && /\s/.test(text.charAt(start))) start++;
  while (end > start && /\s/.test(text.charAt(end - 1))) end--;
  return { file, startLine: lineOf(text, start), endLine: lineOf(text, end - 1) };
}

