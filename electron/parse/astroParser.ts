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
import type { AstroNode, PageImport, PageModel } from '../../engine/astro/types.ts';
import { VOID_ELEMENTS, skipStringOrComment, findMatchingBrace } from '../../engine/astro/scan.ts';
import { clearLastBail, getLastBail, parseTemplate } from '../../engine/astro/parseTemplate.ts';

export type { AstroNode, BailInfo, ParseTemplateResult, PropValue } from '../../engine/astro/types.ts';
export { parseAttrs, parseTemplate } from '../../engine/astro/parseTemplate.ts';
export type { PageImport, PageModel } from '../../engine/astro/types.ts';
export { markChunkHtml, serializeNodes, serializePage, serializePageMarked } from '../../engine/astro/print.ts';

export type ParsePageOpts = {
  locs?: boolean;
};

export type ParsePageResult =
  | {
      editable: true;
      model: PageModel;
    }
  | {
      editable: false;
      reason: string;
      bail: { what: string; near: string } | null;
    };

export type NumberRule = {
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  integer?: boolean | undefined;
  minExclusive?: boolean | undefined;
  maxExclusive?: boolean | undefined;
};

export type NormalizedType = {
  type: string;
  options?: string[] | undefined;
  element?: NormalizedType | undefined;
  value?: string | undefined;
  numeric?: boolean | undefined;
};

export type PropSchemaEntry = {
  name: string;
  type: string;
  optional?: boolean;
  default?: unknown;
  doc?: string;
  normalized?: NormalizedType;
  when?: unknown;
  [key: string]: unknown;
};

export type RootTagResult =
  | { tag?: string; prop?: string; options?: string[] }
  | null;

export type SelectionLocation = {
  file: string;
  startLine?: number;
  endLine?: number;
};

const IMPORT_RE = /import\s+(\w+)\s+from\s+(['"])([^'"]+)\2;?/g;
// `import { Image, Picture } from 'astro:assets'` — Astro's own components come
// in this way, so without it <Image> looks like an unimported capitalized tag
// (a dynamic `const Tag = …`) rather than the component it is.
const NAMED_IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2;?/g;

// ---------------------------------------------------------------------------
// Page parse / serialize
// ---------------------------------------------------------------------------

// Returns {editable: true, model} or {editable: false, reason}.
// model = {imports, extraFrontmatter, nodes: tree}. The page's layout wrapper
// (if any) stays in the tree as a regular node with the well-known id
// 'layout', so nodes can live before/after it at the top level.
// `opts.locs` records source offsets on every node and the body's own start
// offset on the model — for reading a location out of the file on disk, not
// for the editor's live model (see parseTemplate).
export function parsePage(source: string, opts: ParsePageOpts = {}): ParsePageResult {
  const fm = source.match(/^---\r?\n(?:([\s\S]*?)\r?\n)?---\r?\n?/);
  const frontmatter = fm ? fm[1] || '' : '';
  const hadFrontmatter = !!fm;
  const bodyStart = fm ? fm[0].length : 0;
  const body = source.slice(bodyStart);

  const imports: PageImport[] = [];
  // Where each import's text sits, so the block can be cut out by position.
  // A `.replace(m[0], '')` left behind the line break that ended the
  // statement, and the blank lines those leave built up on every save.
  const cuts: Array<[number, number]> = [];
  let m: RegExpExecArray | null;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(frontmatter)) !== null) {
    const impName = m[1];
    const impPath = m[3];
    const impQuote = m[2];
    if (!impName || !impPath || !impQuote) continue;
    imports.push({ name: impName, path: impPath, quote: impQuote, at: m.index });
    cuts.push([m.index, m.index + m[0].length]);
  }
  // Named imports become one entry per specifier, so "is this name imported"
  // stays a single lookup. `named` groups them back onto one line on the way
  // out; `imported` keeps the original behind an `as` alias.
  NAMED_IMPORT_RE.lastIndex = 0;
  while ((m = NAMED_IMPORT_RE.exec(frontmatter)) !== null) {
    // `import type { … }` declares types only — nothing in it can be placed on
    // a page, and re-emitting it as a value import would break the build. Left
    // in the frontmatter text untouched.
    if (/import\s+type\s*\{/.test(m[0])) continue;
    const namedBody = m[1];
    const namedPath = m[3];
    const namedQuote = m[2];
    if (!namedBody || !namedPath || !namedQuote) continue;
    const specs = namedBody
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const spec of specs) {
      // An inline `type X` sits alongside real values; it's carried through so
      // the line comes back whole, but it is never a component.
      const typeOnly = /^type\s/.test(spec);
      const parts = spec
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .map((s) => s.trim());
      const imported = parts[0];
      const local = parts[1];
      if (!imported) continue;
      imports.push({
        name: local || imported,
        imported,
        path: namedPath,
        quote: namedQuote,
        named: true,
        at: m.index,
        ...(typeOnly ? { typeOnly: true } : {}),
      });
    }
    cuts.push([m.index, m.index + m[0].length]);
  }
  // Back into the order they were written in — the two passes above collect
  // default and named imports separately, and without this every save would
  // shuffle one group past the other.
  imports.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  cuts.sort((a, b) => a[0] - b[0]);

  // Whatever stands above the first import belongs above it. A page that
  // opens with a `/** … */` describing it had that comment hoisted below the
  // import block by every save — a loud diff for an edit that never went
  // near it. Anything between or after the imports still gathers below them,
  // which is where it already was.
  const firstCut = cuts[0];
  const firstImport = firstCut ? firstCut[0] : -1;
  const frontmatterLead = firstImport === -1 ? '' : frontmatter.slice(0, firstImport).trim();
  let rest = firstImport === -1 ? frontmatter : frontmatter.slice(firstImport);
  // Back to front, so an earlier cut can't shift a later one's offsets. The
  // statement goes with the line break that ended it, or removing it would
  // leave the blank line behind.
  for (let i = cuts.length - 1; i >= 0; i--) {
    const cut = cuts[i];
    if (!cut) continue;
    const from = cut[0] - firstImport;
    const to = cut[1] - firstImport;
    const eol = rest.slice(to).match(/^[ \t]*\r?\n/);
    const eolLen = eol && eol[0] !== undefined ? eol[0].length : 0;
    rest = rest.slice(0, from) + rest.slice(eol ? to + eolLen : to);
  }
  // Whether a blank line stood between the import block and what follows.
  // Writing one unconditionally moved `import type { … }` — which stays in the
  // frontmatter text, being a type and never a component — a line further
  // down on every save.
  const extraFrontmatterSpaced = /^[ \t]*\r?\n/.test(rest);
  const extraFrontmatter = rest.trim();

  clearLastBail();
  const { nodes: topNodes, clean, trailingBlank } = parseTemplate(body, opts.locs ? bodyStart : null);
  const bailInfo = getLastBail();
  // A newline at the very start of the body is a blank line, because the
  // frontmatter's closing --- already ended its own line. Everywhere else a
  // leading newline is just the break after the tag before it, which is why
  // parseTemplate counts one fewer — so the first node is told directly.
  if (topNodes.length) {
    const lead = (body.match(/^(?:[ \t]*\r?\n)+/) || [''])[0] ?? '';
    const blanks = (lead.match(/\n/g) || []).length;
    const first = topNodes[0];
    if (first) {
      if (blanks) first.blankBefore = blanks;
      else delete first.blankBefore;
    }
  }
  if (!clean) {
    // Name the construct and point at it. The bail records the text it stopped
    // on, so find that text back in the file for a line number — far more
    // actionable than "something in this page".
    let where = '';
    if (bailInfo) {
      const at = source.indexOf(bailInfo.near);
      const line = at === -1 ? 0 : source.slice(0, at).split('\n').length;
      where = ` Found ${bailInfo.what}${line ? ` on line ${line}` : ''}.`;
    }
    return {
      editable: false,
      reason: `Page contains markup the visual editor cannot represent.${where}`,
      bail: bailInfo ? { what: bailInfo.what, near: bailInfo.near } : null,
    };
  }

  // Type-only specifiers name types, not values, so nothing on the page can be
  // one of them — they must not count as "this component is imported".
  const importsByName: Record<string, PageImport> = Object.fromEntries(
    imports.filter((i) => !i.typeOnly).map((i) => [i.name, i])
  );

  // Layout detection: a single top-level component wrapping the whole page,
  // or — when siblings live outside it — exactly one top-level component
  // whose import path mentions "layout". The wrapper keeps its place in the
  // tree; it's just tagged with the well-known id 'layout'.
  const significant = topNodes.filter((n) => n.kind !== 'comment');
  let wrapper: AstroNode | null = null;
  const only = significant[0];
  if (
    significant.length === 1 &&
    only &&
    only.kind === 'component' &&
    only.children !== null
  ) {
    wrapper = only;
  } else if (significant.length > 1) {
    const layoutish = significant.filter(
      (n) =>
        n.kind === 'component' &&
        n.children !== null &&
        /layout/i.test((n.name ? importsByName[n.name]?.path : undefined) || '')
    );
    if (layoutish.length === 1) wrapper = layoutish[0] ?? null;
  }
  if (wrapper) wrapper.id = 'layout';

  // A capitalized tag that isn't imported is a dynamic tag, not a component:
  // `const Tag = tag` then `<Tag>` is how an Astro component renders a
  // caller-chosen element. Flag those so the UI treats them as elements —
  // they have no file to open and no props of their own.
  const markDynamic = (list: AstroNode[]): void => {
    for (const n of list) {
      if (n.kind === 'component') {
        const imp = n.name ? importsByName[n.name] : undefined;
        if (!imp) n.dynamicTag = true;
        // Astro's own <Image>/<Picture>, identified by where the name came
        // from rather than by the name itself — a project is perfectly
        // entitled to its own component called Image, and several have one.
        else if (imp.path === 'astro:assets') n.astroAsset = true;
      }
      if (Array.isArray(n.children)) markDynamic(n.children);
    }
  };
  markDynamic(topNodes);

  return {
    editable: true,
    model: {
      imports,
      frontmatterLead,
      extraFrontmatter,
      extraFrontmatterSpaced,
      hadFrontmatter,
      trailingBlank,
      nodes: topNodes,
      // Only when offsets were asked for: it describes the file on disk, and
      // the live model is edited out from under it.
      ...(opts.locs ? { bodyStart } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Component prop schema extraction
// ---------------------------------------------------------------------------

// Returns [{name, type: 'string'|'number'|'boolean'|'other', optional, default}]
// Splits a type expression on a top-level operator, ignoring ones inside
// braces, parens, brackets or strings.
function splitTypeTop(expr: string, op: string): string[] {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const skipped = skipStringOrComment(expr, i);
    if (skipped !== i) {
      i = skipped - 1;
      continue;
    }
    const c = expr.charAt(i);
    if ('([{<'.includes(c)) depth++;
    else if (')]}>'.includes(c)) depth--;
    else if (c === op && depth === 0) {
      out.push(expr.slice(start, i));
      start = i + 1;
    }
  }
  out.push(expr.slice(start));
  return out.map((x) => x.trim()).filter(Boolean);
}

// A member block written on one line (`{ variant: "fixed"; sizes?: never }`)
// holds several members between semicolons. Both walkers below read one member
// per line, so the top-level semicolons become newlines first — nested ones
// (inside a nested object or a generic) are left alone.
function explodeMembers(block: string): string {
  return splitTypeTop(block, ';').join('\n');
}

// `prelude` carries type declarations this file imports from elsewhere. A
// component is free to write `type Props = SeoProps` with SeoProps in
// types.ts, and without the declaration text there is nothing to read — the
// panel would show a component with no props at all. The caller (which has
// What a doc comment promises about a prop's fallback. Returns a value when it
// names exactly one, a hint when it names several, and nothing when it is
// prose. Used twice: once for the field itself, and once per union branch,
// where a prop written in several branches has a different answer in each.
function statedDefault(doc: string): { value?: unknown; when?: unknown; hint?: string } {
  if (!doc) return {};
  const stated =
    doc.match(/defaults?\s*(?:to|:)\s*\`([^\`]+)\`/i) ||
    doc.match(/defaults?\s*(?:to|:)\s*([^\`.,;]+)/i);
  if (!stated) return {};

  // "Defaults to `webp`, or `svg` for SVG sources" is TWO answers, and which
  // one applies depends on a prop only the component can weigh. Asserting the
  // first would have the panel show `webp` while the build emits `svg`.
  //
  // Naming a second value is the tell, whatever word joins them. Asking for
  // "for", "when", "if" or "on" as well let "Defaults to `Play`, or `Pause`
  // while pressed" through as a plain default of Play, and the panel offered
  // Play on a close button. A list of joining words is always one word short;
  // two backticked values in one clause cannot be anything but two answers.
  // Prose still needs those words, having no second value to count.
  const clause =
    (doc.match(/defaults?\s*(?:to|:)\s*((?:`[^`]*`|[^.])+)/i) || [])[1] || '';
  const named = clause.match(/`[^`]+`/g) || [];
  const conditional =
    named.length > 1 ||
    (/\bor\b/i.test(clause) &&
      /\b(?:for|when|if|on|while|unless|with|without|depending)\b/i.test(clause));
  if (conditional) {
    const hint = clause
      .replace(/`/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*passthrough\s*/i, ' ')
      .trim();

    // A clause that names the prop it turns on can be answered rather than
    // only reported: "Defaults to `Next`, or `Previous` when direction is
    // `back`" is a rule the panel can weigh, because direction is a prop it
    // already has. The bare form — "or `Pause` when pressed" — reads a
    // boolean prop being true.
    const rule =
      clause.match(
        /^\s*`([^`]+)`.*?\bor\b\s*`([^`]+)`\s*(?:when|while|if)\s+([A-Za-z_$][\w$]*)\s+(?:is|=|===)\s*`?([^`\s.,]+)`?/i
      ) ||
      clause.match(
        /^\s*`([^`]+)`.*?\bor\b\s*`([^`]+)`\s*(?:when|while|if)\s+([A-Za-z_$][\w$]*)\s*$/i
      );
    if (rule) {
      return {
        hint,
        when: {
          prop: rule[3],
          is: rule[4] === undefined ? 'true' : String(rule[4]),
          then: rule[2],
          otherwise: rule[1],
        },
      };
    }
    return hint ? { hint } : {};
  }

  const text = (stated[1] ?? '').trim().replace(/^["']|["']$/g, '');
  if (text && text.length <= 24 && !/\s(the|a|an|whatever|sensible)\s/i.test(` ${text} `)) {
    return { value: /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text };
  }
  return {};
}

// file access; this doesn't) resolves and reads them.
export function parsePropSchema(source: string, prelude: string = ''): PropSchemaEntry[] {
  const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const frontmatter = (prelude ? prelude + '\n' : '') + (fm ? fm[1] : '');
  const schema = new Map();

  // Collect local type aliases (type HeadingTag = "h1" | "h2" | ...) so props
  // referencing them resolve to their union options.
  //
  // The declaration ends at the semicolon that closes it, which has to be
  // found by scanning: stopping at the first `;` truncates any alias whose
  // body is an object, because every member ends in one — `type Base = { a:
  // string; b: number }` would come back as `{ a: string`.
  const aliases = new Map();
  const declRe = /(?:^|\n)\s*(?:export\s+)?(type|interface)\s+([A-Za-z_$][\w$]*)\s*/g;
  let dm;
  while ((dm = declRe.exec(frontmatter)) !== null) {
    const after = declRe.lastIndex;
    let body;
    if (dm[1] === 'interface') {
      // `interface X extends Y { … }` — the braces are the body.
      const open = frontmatter.indexOf('{', after);
      if (open === -1) continue;
      const close = findMatchingBrace(frontmatter, open);
      if (close === -1) continue;
      const heritage = frontmatter.slice(after, open).replace(/^\s*extends\s+/, '');
      body = `${heritage} ${frontmatter.slice(open, close + 1)}`;
    } else {
      const eq = frontmatter.indexOf('=', after);
      if (eq === -1) continue;
      let i = eq + 1;
      let depth = 0;
      for (; i < frontmatter.length; i++) {
        const skipped = skipStringOrComment(frontmatter, i);
        if (skipped !== i) {
          i = skipped - 1;
          continue;
        }
        const c = frontmatter.charAt(i);
        if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) depth--;
        else if (c === ';' && depth === 0) break;
      }
      body = frontmatter.slice(eq + 1, i);
    }
    aliases.set(dm[2], body.trim());
  }

  // An alias standing in for a union of literals, expanded to those literals.
  const expandAlias = (part: string, seen: Set<string> = new Set()): string[] => {
    const body = aliases.get(part);
    if (!body || seen.has(part) || /[{}]/.test(body)) return [part];
    seen.add(part);
    return splitTypeTop(body, '|').flatMap((p) => expandAlias(p.trim(), seen));
  };

  // Which type describes the props. `Astro.props as X` names it outright;
  // otherwise it's Props. Both are consulted when both exist — a component can
  // export a strict discriminated `Props` and destructure through a widened
  // alias, and between them they hold the whole picture.
  const asType = frontmatter.match(/Astro\.props\s+as\s+([A-Za-z_$][\w$]*)/);
  const propsDecl = frontmatter.match(
    /(?:export\s+)?(?:interface|type)\s+Props\b\s*(?:extends\s+([^{=]+))?(?:=)?\s*([\s\S]*?)(?=\n(?:export\s+)?(?:type|interface|const|let|function|\/\/|\/\*)|\n---|$)/
  );

  // Every object-literal block that makes up a type expression. Intersections
  // and unions are flattened and local aliases are followed, so
  // `Base & ({ a } | { b })` yields Base's members plus both branches. A prop
  // in ANY branch is a prop the component can take.
  const memberBlocks = (expr: string | null | undefined, seen: Set<string> = new Set(), out: string[] = []): string[] => {
    if (!expr || seen.size > 12) return out;
    let i = 0;
    while (i < expr.length) {
      if (expr.charAt(i) === '{') {
        const close = findMatchingBrace(expr, i);
        if (close === -1) break;
        out.push(expr.slice(i + 1, close));
        i = close + 1;
        continue;
      }
      const id = /^[A-Za-z_$][\w$]*/.exec(expr.slice(i));
      if (id) {
        if (aliases.has(id[0]) && !seen.has(id[0])) {
          seen.add(id[0]);
          memberBlocks(aliases.get(id[0]), seen, out);
        }
        i += id[0].length;
        continue;
      }
      i++;
    }
    return out;
  };

  const blocks: string[] = [];
  if (propsDecl) {
    // `interface Props extends HTMLAttributes<"button">` — the extended type
    // is part of the shape too.
    if (propsDecl[1]) memberBlocks(propsDecl[1], new Set(), blocks);
    memberBlocks(propsDecl[2], new Set(), blocks);
  }
  if (asType && aliases.has(asType[1])) memberBlocks(aliases.get(asType[1]), new Set(), blocks);

  // A discriminated union says which props go together: `variant: "densities"`
  // comes with `densities`, and `widths`/`sizes` belong to the responsive
  // branch. Flattening loses that, and the panel ends up offering every prop
  // at once — including the ones the union has already ruled out. So the
  // branches are kept, and each prop records which discriminant values it is
  // actually available under.
  // A union of shapes says which props go together. Two ways it discriminates,
  // and a component may use either:
  //
  //   by value     variant: "responsive" | "densities" | "fixed"
  //   by presence  { href: string; type?: never } | { href?: never; type?: … }
  //
  // Both reduce to the same table — per branch, which props it FORBIDS
  // (`never`) and which values it PINS — and the panel decides what to show by
  // matching the node's current props against it. Flattening the union instead
  // offers every prop at once, including ones the type has already ruled out.
  const unionTables: string[][] = [];
  const collectUnions = (expr: string | null | undefined, seen: Set<string> = new Set()): void => {
    if (!expr) return;
    for (const part of splitTypeTop(expr, '&')) {
      // The declaration's own semicolon rides along on the last part.
      const inner = part.replace(/;\s*$/, '').replace(/^\(([\s\S]*)\)$/, '$1');
      const arms = splitTypeTop(inner, '|');
      if (arms.length >= 2) {
        // An arm is an object literal, a named alias, or an intersection of
        // them — resolve each to the members it contributes.
        const branches = arms.map((a) => memberBlocks(a, new Set(), []));
        if (branches.every((b) => b.length)) {
          unionTables.push(branches.map((blocks) => blocks.join('\n')));
          continue;
        }
      }
      const id = inner.match(/^[A-Za-z_$][\w$]*$/);
      if (id && aliases.has(id[0]) && !seen.has(id[0])) {
        seen.add(id[0]);
        collectUnions(aliases.get(id[0]), seen);
      }
    }
  };
  collectUnions(propsDecl && propsDecl[2]);
  collectUnions(asType && aliases.get(asType[1]));

  const memberEntries = (block: string): Map<string, string> => {
    const out = new Map();
    // Line by line first — that reads members written one per line, including
    // several separated by commas rather than semicolons.
    for (const line of explodeMembers(block).split('\n')) {
      // The separator this member ended with, if any — explodeMembers has
      // already cut the top-level ones, so whatever is left inside the type is
      // the type's own. Refusing a `;` there cost every prop written the way
      // TypeScript writes an object: `items?: { title: string; text: string }[]`
      // matched nothing at all, so the prop fell through to the destructuring
      // — where it has no type — and a list of rows came out as raw code.
      const text = line.trim().replace(/[;,]\s*$/, '');
      const m = text.match(/^(?:readonly\s+)?([\w$]+)\??\s*:\s*([\s\S]+)$/);
      if (m && m[1] !== undefined && m[2] !== undefined) out.set(m[1], m[2].trim());
    }
    // …then whole members, for a type that spans lines:
    //   variant?:
    //     | "stack"
    //     | "card";
    // No single line of that is a member, so the scan above sees nothing and
    // the prop vanishes from its branch — which is how a six-option variant
    // came out as a text field instead of a dropdown.
    for (const raw of splitTypeTop(block, ';')) {
      const flat = raw
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/\/\/[^\n]*/g, ' ')
        .replace(/[{}]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!flat.includes('\n') && out.size && !/\|/.test(flat)) continue;
      const m = flat.match(/^(?:readonly\s+)?([\w$]+)\??\s*:\s*(.+?),?$/);
      if (m && m[1] !== undefined && m[2] !== undefined && !out.has(m[1])) out.set(m[1], m[2].trim());
    }
    return out;
  };
  const unions = [];
  const memberDocs = (block: string): Map<string, string> => {
    const out = new Map();
    let doc = [];
    let inBlock = false;
    for (const raw of explodeMembers(block).split('\n')) {
      const line = raw.trim();
      if (inBlock) {
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line : line.slice(0, end)).replace(/^\*+\s?/, ''));
        if (end !== -1) inBlock = false;
        continue;
      }
      if (line.startsWith('/*')) {
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line.slice(2) : line.slice(2, end)).replace(/^\*+\s?/, ''));
        inBlock = end === -1;
        continue;
      }
      if (line.startsWith('//')) {
        doc.push(line.slice(2).trim());
        continue;
      }
      if (!line) {
        doc = [];
        continue;
      }
      const m = line.match(/^(?:readonly\s+)?([\w$]+)\??\s*:\s*([^;\n]+?)[;,]?\s*$/);
      if (m) {
        const text = doc.join(' ').replace(/\s+/g, ' ').trim();
        if (text) out.set(m[1], text);
        doc = [];
      }
    }
    return out;
  };

  for (const branchBlocks of unionTables) {
    const maps = branchBlocks.map(memberEntries);
    const docMaps = branchBlocks.map(memberDocs);
    const names = new Set(maps.flatMap((m) => [...m.keys()]));
    const branches = maps.map((m: Map<string, string>, at: number) => {
      const forbids: string[] = [];
      const pins: Record<string, string[]> = {};
      // What this branch's own doc comments say a prop falls back to. A label
      // that reads Play in the play branch and Close in the close one has no
      // single answer for the field, but it has one per branch — and the
      // branch is decided by props the panel already knows.
      const defaults: Record<string, unknown> = {};
      const rules: Record<string, unknown> = {};
      const docs: Record<string, string> = {};
      const docMap = docMaps[at] ?? new Map<string, string>();
      for (const [name, doc] of docMap) {
        docs[name] = doc;
        const said = statedDefault(doc);
        if (said && typeof said === 'object' && 'value' in said && said.value !== undefined) defaults[name] = said.value;
        if (said && typeof said === 'object' && 'when' in said && said.when) rules[name] = said.when;
      }
      for (const name of names) {
        const t = m.get(name);
        if (!t) continue;
        // A branch PINS a prop when it fixes it to a known set of values —
        // one (`variant: "autofit"`) or several (`variant: "autofit" |
        // "autofill"`), which is still a discriminant, just a wider one.
        // Anything with a non-literal member (string, number, an alias like
        // GridColumns) fixes nothing and pins nothing. Split first: a naive
        // literal test on the whole type reads `"a" | "b"` as one string,
        // because it does start and end with a quote.
        if (t === 'never') {
          forbids.push(name);
          continue;
        }
        const parts = splitTypeTop(t, '|')
          .flatMap((x: string) => expandAlias(x.trim()))
          .map((x: string) => x.trim())
          .filter((x: string) => x && x !== 'undefined' && x !== 'null');
        const isLiteral = (x: string): boolean =>
          /^(['"`]).*\1$/.test(x) || /^(true|false|-?\d+(\.\d+)?)$/.test(x);
        if (parts.length && parts.every(isLiteral)) {
          pins[name] = parts.map((x) => (/^['"`]/.test(x) ? x.slice(1, -1) : x));
        }
      }
      return { forbids, pins, defaults, rules, docs };
    });
    // A union that forbids nothing and pins nothing tells the panel nothing.
    if (
      branches.some(
        (b) =>
          b.forbids.length ||
          Object.keys(b.pins).length ||
          Object.keys(b.defaults).length ||
          Object.keys(b.rules).length
      )
    ) {
      unions.push({ names: [...names], branches });
    }
  }

  // A prop written in several branches has a doc in each, and they differ
  // exactly where the branches do — the play control's label falls back to
  // Play, the close one's to Close. The schema keeps the first it meets, so
  // the tip beside a close button's label read "Defaults to Play".
  //
  // What every branch says is what is true of the prop itself, so the tip
  // shows their common opening and stops at the last sentence they share.
  // Where they part is the fallback, which the field already answers with a
  // placeholder for the branch in force.
  const sharedDoc = new Map();
  {
    const perName = new Map();
    for (const u of unions) {
      for (const b of u.branches) {
        for (const [name, doc] of Object.entries(b.docs || {})) {
          if (!perName.has(name)) perName.set(name, new Set());
          perName.get(name).add(doc);
        }
      }
    }
    for (const [name, docs] of perName) {
      if (docs.size < 2) continue;
      const all = [...docs];
      let i = 0;
      while (i < all[0].length && all.every((d) => d[i] === all[0][i])) i++;
      const cut = all[0].slice(0, i).lastIndexOf('.');
      const common = cut === -1 ? '' : all[0].slice(0, cut + 1).trim();
      if (common) sharedDoc.set(name, common);
    }
  }

  // Raw type strings per prop, gathered across every block, so a prop split
  // over a discriminated union comes back as the union of what it can be —
  // `"responsive"` here and `"fixed"` there is one three-option enum, not
  // three separate one-option ones.
  const rawTypes = new Map();
  const noted = new Map();

  // An alias standing in for a union of literals, expanded to those literals.
  // Only for alias bodies that are plain unions — one holding an object shape
  // describes members, not values, and exploding it would be nonsense.

  for (const block of blocks) {
    // Walked line by line rather than matched in one pass, so the comment
    // above a prop can be carried onto it — that's the prop's documentation,
    // and the panel shows it as the field's help text.
    // The type runs to the end of the member — explodeMembers has already cut
    // the top-level semicolons, so a `;` still in there belongs to the type.
    // Refusing one cost every prop written the way TypeScript writes an object:
    // `items?: { title: string; text: string }[]` matched nothing at all, the
    // prop fell through to the destructuring — where it has no type — and a
    // list of rows came out as a code field instead of the list control.
    const entryRe = /^\s*(?:readonly\s+)?([\w$]+)(\?)?\s*:\s*([\s\S]+?)[;,]?\s*$/;
    let doc = [];
    let inBlock = false;
    const lines = explodeMembers(block).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = (lines[i] ?? '').trim();
      if (inBlock) {
        // Closing a block that opened on an earlier line.
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line : line.slice(0, end)).replace(/^\*+\s?/, ''));
        if (end !== -1) inBlock = false;
        continue;
      }
      if (line.startsWith('/*')) {
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line.slice(2) : line.slice(2, end)).replace(/^\*+\s?/, ''));
        inBlock = end === -1;
        continue;
      }
      if (line.startsWith('//')) {
        doc.push(line.slice(2).trim());
        continue;
      }
      // A blank line ends a comment's reach — otherwise a note about the
      // interface itself would land on whatever prop happens to come next.
      if (!line) {
        doc = [];
        continue;
      }
      let m = line.match(entryRe);
      // A member whose type is written across lines —
      //   variant?:
      //     | "stack"
      //     | "card"
      // — has no single line that reads as a declaration, so the scan above
      // sees nothing and the prop disappears from the schema entirely. When a
      // line opens one, take the rest of the member with it. (explodeMembers
      // already ended the member at its `;`, so what follows belongs to it.)
      if (!m && /^(?:readonly\s+)?[\w$]+\??\s*:\s*$/.test(line)) {
        const rest = [];
        while (i + 1 < lines.length) {
          const next = (lines[i + 1] ?? '').trim();
          if (!next || next.startsWith('/*') || next.startsWith('//')) break;
          if (entryRe.test(next) || /^(?:readonly\s+)?[\w$]+\??\s*:\s*$/.test(next)) break;
          rest.push(next);
          i += 1;
        }
        if (rest.length) {
          m = (line + ' ' + rest.join(' ')).replace(/\s+/g, ' ').match(
            /^(?:readonly\s+)?([\w$]+)(\?)?\s*:\s*(.+?)[;,]?\s*$/
          );
        }
      }
      if (!m) {
        doc = [];
        continue;
      }
      const name = m[1];
      if (name === undefined || m[3] === undefined) continue;
      let typeStr: string = m[3].trim();
      if (aliases.has(typeStr)) typeStr = aliases.get(typeStr) ?? typeStr;
      // `never` is how a union branch says "not in this shape" — it describes
      // the branch, not the prop, so it contributes no type and no
      // optionality. It DOES fix the prop's position though: a component that
      // writes `href?: never` above `type` is saying where href belongs, and
      // skipping the line outright would only register href in a later branch
      // and sort it to the bottom.
      if (typeStr === 'never') {
        if (!rawTypes.has(name)) rawTypes.set(name, { parts: [], optional: false });
      } else {
        if (!rawTypes.has(name)) rawTypes.set(name, { parts: [], optional: false });
        const rec = rawTypes.get(name);
        for (const part of typeStr.split('|').map((x) => x.trim()).filter(Boolean)) {
          // `variant?: PlainVariant | ReversibleVariant` names two aliases
          // rather than being one, so the substitution above doesn't reach it
          // — and an unexpanded name among the literals is a non-literal, so
          // the whole thing stops reading as a fixed set of options.
          for (const piece of expandAlias(part)) {
            if (piece !== 'never' && !rec.parts.includes(piece)) rec.parts.push(piece);
          }
        }
        if (m[2]) rec.optional = true;
      }
      const text = doc.join(' ').replace(/\s+/g, ' ').trim();
      if (text && !noted.has(name)) noted.set(name, text);
      doc = [];
    }
  }

  for (const [name, rec] of rawTypes) {
    const { type, options, numeric } = normalizeType(rec.parts.join(' | '));
    schema.set(name, {
      name,
      type,
      options,
      numeric,
      optional: rec.optional,
      default: undefined,
      doc: sharedDoc.get(name) ?? noted.get(name),
      // Range and step, for the fields that can be typed into freely. A list
      // of literals already can't take a wrong value.
      ...(type === 'number' ? numberRules(noted.get(name)) : {}),
      // The union shapes this component declares, so the panel can show only
      // the branch that matches what's currently set. Same table on every
      // field — it describes the type, not the prop.
      unions: unions.length ? unions : undefined,
    });
  }

  const destructure = frontmatter.match(/(?:const|let)\s*\{([\s\S]*?)\}\s*=\s*Astro\.props/);
  const destructureBody = destructure?.[1];
  if (destructureBody !== undefined) {
    // Rest params (...rest) aren't real props, and renames (class: className)
    // should register under the real prop name only.
    const cleanedDestructure = destructureBody
      .replace(/\.\.\.\s*\w+/g, '')
      .replace(/(\w+)\s*:\s*\w+/g, '$1');
    // Defaults can be quoted strings, shallow object/array literals ({} or
    // { a: 1 }), or plain expressions — the literal alternatives come first
    // so `= {}` isn't truncated at the closing brace.
    const entryRe =
      /(\w+)(?:\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\{[^{}]*\}|\[[^\][]*\]|[^,\n}]+))?/g;
    let m;
    while ((m = entryRe.exec(cleanedDestructure)) !== null) {
      if (!m[1]) continue;
      const existing = schema.get(m[1]) || {
        name: m[1],
        type: 'other',
        optional: true,
        default: undefined,
      };
      if (m[2] !== undefined) {
        let def = m[2].trim();
        if (/^["'`]/.test(def)) {
          existing.default = def.slice(1, -1);
          if (existing.type === 'other') existing.type = 'string';
        } else if (/^(true|false)$/.test(def)) {
          existing.default = def === 'true';
          if (existing.type === 'other') existing.type = 'boolean';
        } else if (/^-?\d+(\.\d+)?$/.test(def)) {
          existing.default = Number(def);
          if (existing.type === 'other') existing.type = 'number';
        } else {
          // Not a literal — an identifier or expression (e.g. SITE_TITLE).
          // Flag it so the scanner can try resolving it to a real value.
          existing.default = def;
          existing.defaultExpr = true;
          // An object-literal default marks an attributes-object prop.
          if (existing.type === 'other' && /^\{/.test(def)) existing.type = 'attrs';
        }
        existing.optional = true;
      }
      schema.set(m[1], existing);
    }
  }

  // A prop written in several branches can promise a different fallback in
  // each. There is no single answer for the field, and reading the first
  // branch's doc would have it claim Play on a close button — the same lie
  // the conditional clause above refuses to tell. The branch tables carry
  // the per-branch answers; the field claims none.
  const splitFallback = new Set();
  for (const u of unions) {
    for (const name of u.names) {
      const seen = new Set();
      for (const b of u.branches) {
        if (b.defaults?.[name] !== undefined) seen.add(b.defaults[name]);
        if (b.rules?.[name]) seen.add(`rule:${name}`);
      }
      if (seen.size > 1) splitFallback.add(name);
    }
  }

  // A prop's fallback isn't always a destructure default. Two more places it
  // is stated plainly, both worth showing as a field's placeholder so the
  // panel can say what happens when you leave it alone:
  //
  //   const alt = altProp ?? "";                     a renamed prop's fallback
  //   /** Output format. Defaults to `webp`. */      the doc comment
  //
  // Only literal values are taken. "Defaults to whatever Astro picks" is prose
  // and stays prose — a placeholder that isn't a real value would be a lie
  // about what the component does.
  for (const field of schema.values()) {
    if (field.default !== undefined) continue;

    // `const x = xProp ?? <literal>` / `const x = props.x ?? <literal>`
    const nullish = frontmatter.match(
      new RegExp(
        `(?:const|let)\\s+${field.name}\\s*=\\s*[\\w.]+\\s*\\?\\?\\s*("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`[^\`]*\`|true|false|-?\\d+(?:\\.\\d+)?)`
      )
    );
    if (nullish) {
      const lit = nullish[1];
      if (lit === undefined) continue;
      field.default = /^["'\`]/.test(lit)
        ? lit.slice(1, -1)
        : /^(true|false)$/.test(lit)
          ? lit === 'true'
          : Number(lit);
      continue;
    }

    // "Defaults to `webp`", "Default: 2", "Defaults to `[1, 2]`". The
    // backticked form is tried first and taken whole — a value like `[1, 2]`
    // contains the comma the bare form has to stop at.
    if (splitFallback.has(field.name)) continue;

    const said = statedDefault(field.doc ?? '');
    if (said.value !== undefined) {
      field.default = said.value;
      continue;
    }
    if (said.hint) {
      field.hint = said.hint;
      continue;
    }

    // Some fallbacks are a behaviour rather than a value — "it is inferred",
    // "Astro picks sensible ones". There is nothing to prefill, but a field
    // that says `inferred` still answers "what happens if I leave this?".
    // Kept as `hint`, not `default`: it is not a value, so nothing may treat
    // it as one (the enum's unset-shows-default logic, for instance).
    const phrase =
      field.doc &&
      field.doc.match(
        /\b(?:is|are)\s+(inferred|automatic|calculated)\b|\b(inferred|automatic)\s+from\b|\b([A-Z][\w ]{0,24}?picks[\w ]{0,20}?)\s+by default\b|\bdefaults?\s*(?:to|:)\s*([^.]+)/i
      );
    if (phrase) {
      // To the end of the sentence, not a fixed number of word characters —
      // "the image service's own default" was coming back as "the image
      // service", which reads like a value rather than the shrug it is.
      const text = (phrase[1] || phrase[2] || phrase[3] || phrase[4] || '')
        .replace(/`/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (text && text.length <= 48) field.hint = text;
    }
  }

  return [...schema.values()];
}

// The slot a use of `Astro.slots` is about, and the const it was read into.
//
// A component does not have to render `<slot />` to take slot content. It can
// read the slot itself — which is the only way to ask whether the slot
// rendered anything, and so the usual shape for a component that draws nothing
// when it is empty:
//
//   const content = await Astro.slots.render('default');
//   const column2 = await slotContent(Astro.slots, 'column2');
//
// Read from the call around it: `.render(x)` / `.has(x)` name their slot
// outright, and where `Astro.slots` is handed to a helper the string beside it
// is the name. No string means the default slot — which is also the answer for
// `render(someVariable)`, where nothing in the file says which slot it is.
//
// Scans forward from the reference to the end of the call it sits in, so a
// second call further down the file can't lend it a name.
function slotApiUses(source: string): Array<{ slot: string; varName: string | null }> {
  const text = withoutComments(source);
  const uses = [];
  const re = /Astro\s*\.\s*slots\b(\s*\.\s*(?:render|has)\s*\()?/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    // Either we just consumed the opening paren of `.render(` / `.has(`, or
    // the reference is an argument in a call whose paren is behind us. Both
    // are one level in, and both end at the ')' that closes it.
    let depth = 1;
    let name = null;
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text.charAt(i);
      if (c === '"' || c === "'" || c === '`') {
        const close = text.indexOf(c, i + 1);
        const quoted = text.slice(i + 1, close === -1 ? text.length : close);
        if (name === null && /^[\w-]*$/.test(quoted)) name = quoted;
        if (close === -1) break;
        i = close;
        continue;
      }
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') {
        depth--;
        if (depth === 0) break;
      } else if (depth === 1 && c === ';') break;
    }
    // `const content = await slotContent(...)` — the name that now holds it,
    // which is what the template puts back with `set:html`.
    const decl = text
      .slice(0, m.index)
      .match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?[^;\n]*$/);
    uses.push({ slot: name || 'default', varName: decl && decl[1] !== undefined ? decl[1] : null });
  }
  return uses;
}

// The source with what it says ABOUT itself blanked out, character for
// character so every index still points where it did. A frontmatter comment
// explaining how the component consumes its slots reads exactly like code
// that consumes them — three files in two projects grew a slot called "0"
// from a sentence about `Astro.slots.render()`.
//
// Only frontmatter takes `//` and `/* */`: in the template body a `//` is far
// more likely to be the middle of a URL than the start of a comment. Html
// comments are blanked wherever they are.
function withoutComments(source: string): string {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const chars = [...source];
  const blank = (from: number, to: number): void => {
    for (let i = from; i < to && i < chars.length; i++) {
      if (chars[i] !== '\n') chars[i] = ' ';
    }
  };
  const end = fm ? fm[0].length : 0;
  for (let i = 0; i < end; i++) {
    const skipped = skipStringOrComment(source, i);
    if (skipped === i) continue;
    if (source.charAt(i) === '/') blank(i, skipped);
    i = skipped - 1;
  }
  for (const m of source.matchAll(/<!--[\s\S]*?-->/g)) blank(m.index, m.index + m[0].length);
  return chars.join('');
}

// Slot names a component's template exposes: 'default' for <slot>/<slot />,
// plus any <slot name="x">, plus any slot the frontmatter reads through
// `Astro.slots` (see slotApiUses). Default first, then named in appearance
// order.
export function parseSlots(source: string): string[] {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const body = fm ? source.slice(fm[0].length) : source;
  const found = new Set<string>();
  const re = /<slot\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const attrs = m[1] ?? '';
    const nameMatch = attrs.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)')/);
    found.add(nameMatch ? nameMatch[1] ?? nameMatch[2] ?? 'default' : 'default');
  }
  for (const use of slotApiUses(source)) found.add(use.slot);
  const named = [...found].filter((s) => s !== 'default');
  return found.has('default') ? ['default', ...named] : named;
}

// Tags that hold a line of text rather than a place to put blocks. What
// wraps a component's default <slot /> says what the component is for: a
// <slot> inside a <p> or a heading wants words, one inside a <div> wants
// other components.
const TEXT_TAGS = new Set([
  'a', 'b', 'blockquote', 'button', 'caption', 'cite', 'code', 'dd', 'dt', 'em',
  'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'i', 'label', 'legend',
  'li', 'option', 'p', 'q', 'small', 'span', 'strong', 'summary', 'td', 'th',
  'title',
]);

// A tag name written as `<Tag>` is a variable — resolve it back to the literal
// it holds. `const Tag = tag;` with `tag = "h2"` in the props destructure is
// the common shape; `const Tag = isLink ? "a" : "button"` names its options
// outright. Returns every tag it could be, or [] when that can't be told.
function dynamicTagLiterals(frontmatter: string, name: string): string[] {
  const decl = frontmatter.match(
    new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*=\\s*([^;\\n]+)`)
  );
  if (!decl || decl[1] === undefined) return [];
  const literals = [...decl[1].matchAll(/["'`]([A-Za-z][\w-]*)["'`]/g)]
    .map((m) => m[1])
    .filter((v): v is string => v !== undefined);
  if (literals.length) return literals;
  const ident = decl[1].trim().match(/^([A-Za-z_$][\w$]*)$/);
  if (!ident || ident[1] === undefined) return [];
  // `const Tag = tag` — the default sits in the destructure or its own const.
  const viaDefault = frontmatter.match(
    new RegExp(`\\b${ident[1]}\\s*=\\s*["'\`]([A-Za-z][\\w-]*)["'\`]`)
  );
  return viaDefault && viaDefault[1] !== undefined ? [viaDefault[1]] : [];
}

// The HTML tag a component renders as, so nesting rules can reach through it:
// a <Paragraph> is a <p>, and a <p> can't go inside an <h1> however the
// component is named. Returns { tag } when it's fixed, { prop, fallback,
// options } when a prop decides it (`<Tag>` from `const Tag = tag`, with
// `tag = "h2"` in the destructure), or null when it can't be told.
export function rootTag(source: string): RootTagResult {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const frontmatter = fm ? fm[0] : '';
  const body = fm ? source.slice(fm[0].length) : source;
  // The first element of the template that isn't a wrapper Astro strips.
  const re = /<(\/?)([A-Za-z][\w.-]*)\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*?)(\/?)>/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const closing = m[1] ?? '';
    const name = m[2];
    if (!name || closing) continue;
    const lower = name.toLowerCase();
    if (lower === 'fragment' || lower === 'slot' || lower === 'style' || lower === 'script') continue;
    if (!/^[A-Z]/.test(name)) return { tag: lower };
    // A capitalised name is either another component — whose own tag this
    // file can't know — or a variable holding one.
    const decl = frontmatter.match(
      new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*=\\s*([^;\\n]+)`)
    );
    if (!decl || decl[1] === undefined) return null;
    const expr = decl[1].trim();
    // `const Tag = tag` — the prop decides, so report it along with the
    // default, and an instance that sets the prop overrides the default.
    const ident = expr.match(/^([A-Za-z_$][\w$]*)$/);
    if (ident && ident[1] !== undefined) {
      const prop = ident[1];
      const dflt = frontmatter.match(
        new RegExp(`\\b${prop}\\s*=\\s*["'\`]([A-Za-z][\\w-]*)["'\`]`)
      );
      const dfltTag = dflt?.[1];
      return dfltTag !== undefined ? { prop, tag: dfltTag.toLowerCase() } : { prop };
    }
    // `const Tag = isLink ? "a" : "button"` — it's one of these, and which
    // one depends on values only the page knows.
    const lits = [...expr.matchAll(/["'`]([A-Za-z][\w-]*)["'`]/g)]
      .map((x) => x[1]?.toLowerCase())
      .filter((v): v is string => !!v);
    const onlyLit = lits[0];
    if (lits.length === 1 && onlyLit !== undefined) return { tag: onlyLit };
    if (lits.length > 1) return { options: lits };
    return null;
  }
  return null;
}

// Whether a component's default <slot /> sits somewhere text belongs, so a
// freshly inserted one can arrive with a word in it instead of empty. False
// for a slot that isn't wrapped at all, or wrapped in something structural.
//
// A component that read its slot itself puts it back with `set:html`, and that
// is the same placeholder under another name — `<Fragment set:html={content}/>`
// inside a <Tag> is where the default slot renders. Which const holds it comes
// from slotApiUses.
export function defaultSlotInline(source: string): boolean {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const frontmatter = fm ? fm[0] : '';
  const body = fm ? source.slice(fm[0].length) : source;
  const heldBy = new Set<string>();
  for (const u of slotApiUses(source)) {
    if (u.slot === 'default' && u.varName) heldBy.add(u.varName);
  }
  const stack: string[] = [];
  const re = /<(\/?)([A-Za-z][\w.-]*)\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const closing = m[1] ?? '';
    const tag = m[2];
    const attrs = m[3] ?? '';
    const selfClosing = m[4] ?? '';
    if (!tag) continue;
    const html = !closing && attrs.match(/\bset:html\s*=\s*\{\s*([A-Za-z_$][\w$]*)\s*\}/);
    const isSlot = tag.toLowerCase() === 'slot' && !closing && !/\bname\s*=/.test(attrs);
    // A <Fragment> renders nothing of its own, so what wraps the content is
    // the tag above it. Anything else IS the wrapper.
    const placeholder = isSlot || (html && html[1] !== undefined && heldBy.has(html[1]));
    if (placeholder) {
      const parent = isSlot || tag === 'Fragment' ? stack[stack.length - 1] : tag;
      if (!parent) return false;
      if (TEXT_TAGS.has(parent.toLowerCase())) return true;
      if (!/^[A-Z]/.test(parent)) return false;
      const options = dynamicTagLiterals(frontmatter, parent);
      return options.length > 0 && options.every((t) => TEXT_TAGS.has(t.toLowerCase()));
    }
    if (closing) {
      const at = stack.lastIndexOf(tag);
      if (at !== -1) stack.length = at;
    } else if (!selfClosing && !VOID_ELEMENTS.has(tag.toLowerCase())) {
      stack.push(tag);
    }
  }
  return false;
}

// Extracts the tag from `interface Props extends HTMLAttributes<"button">`
// so the UI can offer that element's built-in attributes (type, disabled, …).
export function parseExtendsTag(source: string): string | null {
  const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const frontmatter = fm ? fm[1] ?? '' : '';
  const m = frontmatter.match(
    /interface\s+Props\s+extends\s+(?:astroHTML\.JSX\.)?HTMLAttributes\s*<\s*['"](\w+)['"]\s*>/
  );
  return m && m[1] !== undefined ? m[1] : null;
}

// What a number prop will actually accept. TypeScript can't say "greater than
// zero", so components say it in the doc comment — either as a tag, which is
// exact, or in the sentence a human reads, which is a guess and can be
// overridden by a tag. Returns {} when the doc says nothing about a range.
const NUMBER_RE = String.raw`-?\d+(?:\.\d+)?`;
export function numberRules(doc: string): NumberRule {
  if (!doc) return {};
  const rules: NumberRule = {};
  const tag = (name: string): number | undefined => {
    const m = doc.match(new RegExp(`@${name}\\s+(${NUMBER_RE})`, 'i'));
    return m && m[1] !== undefined ? parseFloat(m[1]) : undefined;
  };
  const min = tag('min');
  const max = tag('max');
  const step = tag('step');
  if (min !== undefined) rules.min = min;
  if (max !== undefined) rules.max = max;
  if (step !== undefined) rules.step = step;
  if (/@(?:int|integer)\b/i.test(doc) && rules.step === undefined) rules.step = 1;

  // Prose, for the props that were written before any of that existed. Only
  // phrases that state a bound outright — "Defaults to 12" is not one, and
  // neither is "Columns from 30rem up". Each match is struck out as it is
  // read, so "no more than 8" can't be picked up a second time by the bare
  // "more than" pattern underneath it and turned into a minimum.
  let prose = doc.replace(/@\w+\s+-?[\d.]+/g, ' ');
  const take = (re: RegExp, apply: (...nums: number[]) => void): void => {
    const m = prose.match(re);
    if (!m) return;
    apply(...m.slice(1).map((x) => parseFloat(x ?? '')));
    prose = prose.replace(m[0], ' ');
  };
  take(new RegExp(`between\\s+(${NUMBER_RE})\\s+and\\s+(${NUMBER_RE})`, 'i'), (a, b) => {
    if (rules.min === undefined) rules.min = a;
    if (rules.max === undefined) rules.max = b;
  });
  // Inclusive bounds first: they contain the words the exclusive ones use.
  take(
    new RegExp(`(?:no more than|not more than|at most|maximum(?: of)?|up to)\\s+(${NUMBER_RE})`, 'i'),
    (n) => { if (rules.max === undefined) rules.max = n; }
  );
  take(
    new RegExp(`(?:no less than|not less than|at least|minimum(?: of)?)\\s+(${NUMBER_RE})`, 'i'),
    (n) => { if (rules.min === undefined) rules.min = n; }
  );
  take(new RegExp(`(?:greater than|more than|above)\\s+(${NUMBER_RE})`, 'i'), (n) => {
    if (rules.min !== undefined) return;
    rules.min = n;
    rules.minExclusive = true;
  });
  take(new RegExp(`(?:less than|below|under)\\s+(${NUMBER_RE})`, 'i'), (n) => {
    if (rules.max !== undefined) return;
    rules.max = n;
    rules.maxExclusive = true;
  });
  if (rules.step === undefined && /\b(whole numbers?|integers?|no decimals?)\b/i.test(prose)) {
    rules.step = 1;
  }
  return rules;
}

function normalizeType(t: string): NormalizedType {
  // Union of string literals ('primary' | 'secondary') → enum with options.
  const parts = t.split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    const literals = parts.filter((p) => /^(['"`]).*\1$/.test(p));
    const rest = parts.filter((p) => !/^(['"`]).*\1$/.test(p));
    if (literals.length >= 2 && rest.every((p) => p === 'undefined' || p === 'null')) {
      return { type: 'enum', options: literals.map((p) => p.slice(1, -1)) };
    }
    // The same thing written with numbers — `1 | 2 | … | 12` for a column
    // count. A free number field would take -1, 0 and 1.5, none of which the
    // type allows, so this is a list too. `numeric` tells the panel to write
    // `cols={3}` rather than `cols="3"`; the component is typed for a number.
    const nums = parts.filter((p) => /^-?\d+(?:\.\d+)?$/.test(p));
    const notNums = parts.filter((p) => !/^-?\d+(?:\.\d+)?$/.test(p));
    if (nums.length >= 2 && notNums.every((p) => p === 'undefined' || p === 'null')) {
      return { type: 'enum', numeric: true, options: nums };
    }
  }
  // Arrays, tuples and object literals are values only JS can express —
  // `number[]`, `(number | \`${number}x\`)[]`, `{ a: 1 }`. They must be checked
  // BEFORE the primitive prefixes, or `number[]` reads as a plain number and
  // the field writes `widths="400"` where the component wants `widths={[400]}`.
  // A text field here produces a string, and the component does .map on it.
  const arrayish = /\[\s*\]\s*$/.test(t) || /^Array\s*</.test(t) || /^\[[\s\S]*\]$/.test(t);
  // A plain bag of attributes still edits as name/value rows — that reads far
  // better than a JS literal. Only when it can also be an ARRAY does it have
  // to become code, since rows cannot express one.
  if (/^(HTMLAttributes\b|astroHTML\.|Record\s*<)/.test(t) && !arrayish) return { type: 'attrs' };
  if (arrayish || /^\{[\s\S]*\}$/.test(t)) return { type: 'code' };
  if (/^string\b/.test(t)) return { type: 'string' };
  if (/^number\b/.test(t)) return { type: 'number' };
  if (/^boolean\b/.test(t)) return { type: 'boolean' };
  if (/^(['"`]).*\1$/.test(t)) return { type: 'string' };
  // Objects of attributes (HTMLAttributes<"div">, Record<string, …>) edit
  // as name/value rows.
  if (/^(HTMLAttributes\b|astroHTML\.|Record\s*<)/.test(t)) return { type: 'attrs' };
  return { type: 'other' };
}

// ---------------------------------------------------------------------------
// HTML chunks
// ---------------------------------------------------------------------------
// Pages built as <Fragment set:html={x} /> where x is an import of
// "chunks/foo.html?raw" (or a joined array of them). The chunk files' markup
// is parsed into the Fragment's children so it's editable in the structure;
// edits are written back to the chunk file, never the page.

let chunkGroupId = 1;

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

  const parseChunkFile = (filePath: string): AstroNode[] | null => {
    try {
      // Chunk offsets are into the chunk file, not the page — locateSelection
      // switches files at the boundary node.
      const { nodes, clean } = parseTemplate(
        fs.readFileSync(filePath, 'utf8'),
        opts.locs ? 0 : null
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
          const children = parseChunkFile(file);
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
            const children = parseChunkFile(file);
            if (children) {
              groups.push({
                id: `chunk${chunkGroupId++}`,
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

