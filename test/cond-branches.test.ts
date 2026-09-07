// @vitest-environment node
// A conditional whose other side is a value.
// Ported from test/cond-branches.js

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { parsePage, serializePage, serializePageMarked } = require('../electron/astroParser.js') as {
  parsePage: (src: string) => { model: any };
  serializePage: (model: any) => string;
  serializePageMarked: (model: any) => string;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const page = (body: string) => `---\n---\n<div>\n${body}\n</div>\n`;
const first = (src: string) => parsePage(src).model.nodes[0].children.find((n: any) => n.kind !== 'text');
const shape = (node: any): string => {
  if (!node) return 'nothing';
  if (node.kind === 'cond') {
    return `cond(${(node.children || []).map((b: any) => `${b.name}:${(b.children || []).map(shape).join('+') || 'empty'}`).join(', ')})`;
  }
  if (node.kind === 'element' || node.kind === 'component') return node.name;
  return node.kind;
};

const LINK = page(
  '  {href ? (\n    <a class="link-card_link" href={href}>{heading}</a>\n  ) : (\n    heading\n  )}'
);

describe('cond-branches — a conditional whose other side is a value', () => {
  test('what the tree makes of it', () => {
    const cond = first(LINK);
    check('the conditional is a conditional', shape(cond) === 'cond(then:a, else:expr)', shape(cond));
    check('it keeps its test', cond?.test === 'href', cond?.test);
    check(
      'and the value branch holds the value, in braces',
      cond?.children?.[1]?.children?.[0]?.value === '{heading}',
      JSON.stringify(cond?.children?.[1]?.children?.[0])
    );

    check(
      'a value on the THEN side works the same',
      shape(first(page('  {href ? (heading) : (<a href={href}>x</a>)}'))) === 'cond(then:expr, else:a)',
      shape(first(page('  {href ? (heading) : (<a href={href}>x</a>)}')))
    );
    check(
      'markup on both sides is unchanged',
      shape(first(page('  {href ? (<a/>) : (<b/>)}'))) === 'cond(then:a, else:b)',
      shape(first(page('  {href ? (<a/>) : (<b/>)}')))
    );
    check(
      'and so is a branch that renders nothing',
      shape(first(page('  {href ? (<a/>) : null}'))) === 'cond(then:a, else:empty)',
      shape(first(page('  {href ? (<a/>) : null}')))
    );

    check(
      'two values is still code',
      shape(first(page('  {big ? "large" : "small"}'))) === 'expr',
      shape(first(page('  {big ? "large" : "small"}')))
    );
    check(
      'and so is a value guarded by &&',
      shape(first(page('  {isOpen && label}'))) === 'expr',
      shape(first(page('  {isOpen && label}')))
    );
    check(
      'while markup guarded by && is a conditional, as before',
      shape(first(page('  {isOpen && (<a/>)}'))) === 'cond(then:a)',
      shape(first(page('  {isOpen && (<a/>)}')))
    );
    check(
      'broken markup is not read as a value',
      shape(first(page('  {href ? (<a href=>) : (heading)}'))) === 'expr',
      shape(first(page('  {href ? (<a href=>) : (heading)}')))
    );
  });

  test('what gets written back', () => {
    check('an untouched file is written exactly as it was', serializePage(parsePage(LINK).model) === LINK);

    const edited = parsePage(LINK);
    const node = edited.model.nodes[0].children.find((n: any) => n.kind === 'cond');
    check('there is a conditional to edit', !!node, 'it never became one');
    if (node) delete node.source;
    const written = serializePage(edited.model);
    check('the value goes back in as itself', /\) : \(\n\s+heading\n\s+\)/.test(written), written);
    check('not wrapped in braces, which there would be a block', !/\{heading\}\s*\n\s*\)/.test(written), written);
    check('and what comes back is the same tree', shape(first(written)) === 'cond(then:a, else:expr)', shape(first(written)));
  });

  test('what the canvas is given', async () => {
    const marked = serializePageMarked(parsePage(LINK).model);
    check('the canvas form keeps the braces', /<Fragment>[\s\S]*\{heading\}[\s\S]*<\/Fragment>/.test(marked), marked);
    check(
      'and both branches are marked, so both can be selected',
      /avb-s:0\.0\.0/.test(marked) && /avb-s:0\.0\.1/.test(marked),
      marked
    );

    for (const [label, mod] of [
      ['@astrojs/compiler-rs (Astro 7+)', '@astrojs/compiler-rs'],
      ['@astrojs/compiler (Astro ≤6)', '@astrojs/compiler'],
    ]) {
      let error: string | null = null;
      try {
        const { transform } = require(mod);
        await transform(marked, { filename: 'LinkCard.astro' });
      } catch (err: any) {
        error = String(err?.message || err);
      }
      check(`the canvas form compiles — ${label}`, error === null, error ?? undefined);
    }
  });
});
