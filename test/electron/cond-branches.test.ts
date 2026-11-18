// @vitest-environment node
// A conditional whose other side is a value.
// Ported from test/cond-branches.js

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
type AstroNode = { kind: string; name?: string; children?: AstroNode[]; test?: string; value?: string; source?: unknown };
type AstroModel = { nodes: AstroNode[] };
function requireAstroParser() {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    parsePage: (src: string) => { model: AstroModel };
    serializePage: (model: AstroModel) => string;
    serializePageMarked: (model: AstroModel) => string;
  };
}
const { parsePage, serializePage, serializePageMarked } = requireAstroParser();
const page = (body: string) => `---\n---\n<div>\n${body}\n</div>\n`;
const first = (src: string) => parsePage(src).model.nodes[0].children?.find((n) => n.kind !== 'text');
const shape = (node: AstroNode | undefined | null): string => {
  if (!node) return 'nothing';
  if (node.kind === 'cond') {
    return `cond(${(node.children || []).map((b) => `${b.name}:${(b.children || []).map(shape).join('+') || 'empty'}`).join(', ')})`;
  }
  if (node.kind === 'element' || node.kind === 'component') return node.name ?? node.kind;
  return node.kind;
};

const LINK = page(
  '  {href ? (\n    <a class="link-card_link" href={href}>{heading}</a>\n  ) : (\n    heading\n  )}'
);

describe('cond-branches — a conditional whose other side is a value', () => {
  test('what the tree makes of it', () => {
    const cond = first(LINK);
    expect(shape(cond) === 'cond(then:a, else:expr)', ['the conditional is a conditional', shape(cond)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(cond?.test === 'href', ['it keeps its test', cond?.test].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(cond?.children?.[1]?.children?.[0]?.value === '{heading}', ['and the value branch holds the value, in braces', JSON.stringify(cond?.children?.[1]?.children?.[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(shape(first(page('  {href ? (heading) : (<a href={href}>x</a>)}'))) === 'cond(then:expr, else:a)', ['a value on the THEN side works the same', shape(first(page('  {href ? (heading) : (<a href={href}>x</a>)}')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(shape(first(page('  {href ? (<a/>) : (<b/>)}'))) === 'cond(then:a, else:b)', ['markup on both sides is unchanged', shape(first(page('  {href ? (<a/>) : (<b/>)}')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(shape(first(page('  {href ? (<a/>) : null}'))) === 'cond(then:a, else:empty)', ['and so is a branch that renders nothing', shape(first(page('  {href ? (<a/>) : null}')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(shape(first(page('  {big ? "large" : "small"}'))) === 'expr', ['two values is still code', shape(first(page('  {big ? "large" : "small"}')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(shape(first(page('  {isOpen && label}'))) === 'expr', ['and so is a value guarded by &&', shape(first(page('  {isOpen && label}')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(shape(first(page('  {isOpen && (<a/>)}'))) === 'cond(then:a)', ['while markup guarded by && is a conditional, as before', shape(first(page('  {isOpen && (<a/>)}')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(shape(first(page('  {href ? (<a href=>) : (heading)}'))) === 'expr', ['broken markup is not read as a value', shape(first(page('  {href ? (<a href=>) : (heading)}')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what gets written back', () => {
    expect(serializePage(parsePage(LINK).model) === LINK, 'an untouched file is written exactly as it was').toBe(true);

    const edited = parsePage(LINK);
    const node = edited.model.nodes[0].children?.find((n) => n.kind === 'cond');
    expect(!!node, ['there is a conditional to edit', 'it never became one'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    if (node) delete node.source;
    const written = serializePage(edited.model);
    expect(/\) : \(\n\s+heading\n\s+\)/.test(written), ['the value goes back in as itself', written].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/\{heading\}\s*\n\s*\)/.test(written), ['not wrapped in braces, which there would be a block', written].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(shape(first(written)) === 'cond(then:a, else:expr)', ['and what comes back is the same tree', shape(first(written))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what the canvas is given', async () => {
    const marked = serializePageMarked(parsePage(LINK).model);
    expect(/<Fragment>[\s\S]*\{heading\}[\s\S]*<\/Fragment>/.test(marked), ['the canvas form keeps the braces', marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/atom-s:0\.0\.0/.test(marked) && /atom-s:0\.0\.1/.test(marked), ['and both branches are marked, so both can be selected', marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    for (const [label, mod] of [
      ['@astrojs/compiler-rs (Astro 7+)', '@astrojs/compiler-rs'],
      ['@astrojs/compiler (Astro ≤6)', '@astrojs/compiler'],
    ]) {
      let error: string | null = null;
      try {
        const { transform } = require(mod);
        await transform(marked, { filename: 'LinkCard.astro' });
      } catch (err: unknown) {
        error = String(err instanceof Error ? err.message : err);
      }
      expect(error === null, [`the canvas form compiles — ${label}`, error ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });
});
