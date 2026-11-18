// Data binding: how a prop value carries text and chips together, and what a
// keypress against a chip does.
// Ported from test/binding.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import {
  partsFromValue,
  valueFromParts,
  valueModeOf,
  codeParts,
  templateHoles,
  type CodePart,
} from '../../src/component-model/bindings.js';
import { deleteChipAtCaret } from '../../src/ui/chipKeys.js';
import {
  autoQueryName,
  dataTree,
  markedQueries,
  namesInScope,
  queriesInScope,
  removeMarkedQuery,
  QUERY_MARK,
} from '../../src/page/dataSuggest.js';
import BindInput from '../../src/ui/BindInput.jsx';
import ExprInput from '../../src/ui/ExprInput.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
type AstroImport = { name: string; imported: string; path: string; quote: string; named: boolean };
type AstroModel = { imports: AstroImport[]; extraFrontmatter: string; [key: string]: unknown };
function requireAstroParser() {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    parsePage: (src: string) => { model: AstroModel };
    serializePage: (model: AstroModel) => string;
  };
}
const astro = requireAstroParser();
const J = JSON.stringify;
function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
  if (c == null) throw new Error('expected component');
  if (typeof c !== 'function' && typeof c !== 'object') throw new Error('expected component');
  return c as React.ComponentType<Record<string, unknown>>;
}
function round(parts: readonly CodePart[], opts?: Parameters<typeof valueFromParts>[1]) {
  return partsFromValue(valueFromParts([...parts], opts));
}
const expr = (v: string) => ({ type: 'expr' as const, value: v });

describe('binding — values, chips, and the picker', () => {
  describe('values ↔ parts', () => {
    test('a bare path reads as one chip', () => {
      expect(J(partsFromValue({ type: 'expr', value: 'post.data.pubDate' })) === J([{ expr: 'post.data.pubDate' }]), 'a bare path reads as one chip').toBe(true);
    });
    test('a string reads as text', () => {
      expect(J(partsFromValue({ type: 'string', value: 'Hello' })) === J([{ text: 'Hello' }]), 'a string reads as text').toBe(true);
    });
    test('an unset prop has no parts', () => {
      expect(J(partsFromValue(undefined)) === J([]), 'an unset prop has no parts').toBe(true);
    });
    test('a template reads as text around its holes', () => {
      expect(J(partsFromValue({ type: 'expr', value: '`Posted ${post.data.pubDate} today`' })) ===
          J([{ text: 'Posted ' }, { expr: 'post.data.pubDate' }, { text: ' today' }]), 'a template reads as text around its holes').toBe(true);
    });
    test('an indexed path is still a path', () => {
      expect(J(partsFromValue({ type: 'expr', value: 'posts[0].data.title' })) === J([{ expr: 'posts[0].data.title' }]), 'an indexed path is still a path').toBe(true);
    });
    test('a number is text, not a binding', () => {
      expect(J(partsFromValue({ type: 'expr', value: '12' })) === J([{ text: '12' }]), 'a number is text, not a binding').toBe(true);
    });
    test('true is text, not a binding', () => {
      expect(J(partsFromValue({ type: 'expr', value: 'true' })) === J([{ text: 'true' }]), 'true is text, not a binding').toBe(true);
    });
    test('a name that starts with true still binds', () => {
      expect(J(partsFromValue({ type: 'expr', value: 'trueValue' })) === J([{ expr: 'trueValue' }]), 'a name that starts with true still binds').toBe(true);
    });
    test('a call has no parts', () => {
      expect(partsFromValue({ type: 'expr', value: 'items.filter(Boolean)' }) === null, 'a call has no parts').toBe(true);
    });
    test('a computed hole makes the whole thing code', () => {
      expect(partsFromValue({ type: 'expr', value: '`a ${x + 1}`' }) === null, 'a computed hole makes the whole thing code').toBe(true);
    });
    test('an unclosed hole is code', () => {
      expect(partsFromValue({ type: 'expr', value: '`a ${x`' }) === null, 'an unclosed hole is code').toBe(true);
    });
    test('one binding stays one expression', () => {
      expect(J(valueFromParts([{ expr: 'a.b' }])) === J({ type: 'expr', value: 'a.b' }), 'one binding stays one expression').toBe(true);
    });
    test('text alone is a string', () => {
      expect(J(valueFromParts([{ text: 'hi' }])) === J({ type: 'string', value: 'hi' }), 'text alone is a string').toBe(true);
    });
    test('text on a numeric prop stays an expression', () => {
      expect(J(valueFromParts([{ text: '12' }], { numeric: true })) === J({ type: 'expr', value: '12' }), 'text on a numeric prop stays an expression').toBe(true);
    });
    test('an empty field unsets the prop', () => {
      expect(valueFromParts([{ text: '' }]) === undefined, 'an empty field unsets the prop').toBe(true);
    });
    test('text and data together make a template', () => {
      expect(J(valueFromParts([{ text: 'Posted ' }, { expr: 'a.b' }])) === J({ type: 'expr', value: '`Posted ${a.b}`' }), 'text and data together make a template').toBe(true);
    });
    test.each([
      ['a dollar-brace in typed text', [{ text: 'cost ${x}' }, { expr: 'y' }]],
      ['a backtick in typed text', [{ text: 'a`b' }, { expr: 'y' }]],
      ['a backslash in typed text', [{ text: 'a\\b' }, { expr: 'y' }]],
      ['two chips side by side', [{ expr: 'a' }, { text: ' ' }, { expr: 'b' }]],
    ] as const)('%s round trips', (name, parts) => {
      expect(J(round(parts)) === J(parts), [`${name} round trips`, J(round(parts))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('data inside an expression', () => {
    test('a fallback splits into its two paths', () => {
      expect(J(partsFromValue(expr('post.data.seo.title ?? post.data.title'))) ===
          J([{ expr: 'post.data.seo.title' }, { text: ' ?? ' }, { expr: 'post.data.title' }]), 'a fallback splits into its two paths').toBe(true);
    });
    test('a ternary keeps its operators as text', () => {
      expect(J(partsFromValue(expr('cond ? a.b : c.d'))) ===
          J([{ expr: 'cond' }, { text: ' ? ' }, { expr: 'a.b' }, { text: ' : ' }, { expr: 'c.d' }]), 'a ternary keeps its operators as text').toBe(true);
    });
    test('arithmetic chips the value in it', () => {
      expect(J(partsFromValue(expr('count + 1'))) === J([{ expr: 'count' }, { text: ' + 1' }]), 'arithmetic chips the value in it').toBe(true);
    });
    test('a name inside a string stays a string', () => {
      expect(J(partsFromValue(expr('x.y ?? "none"'))) === J([{ expr: 'x.y' }, { text: ' ?? "none"' }]), 'a name inside a string stays a string').toBe(true);
    });
    test('a call is still code', () => {
      expect(partsFromValue(expr('items.filter(Boolean)')) === null, 'a call is still code').toBe(true);
    });
    test('an arrow is still code', () => {
      expect(partsFromValue(expr('items.map(i => i.on)')) === null, 'an arrow is still code').toBe(true);
    });
    test('an object literal is still code', () => {
      expect(codeParts('{ a: b }') === null, 'an object literal is still code').toBe(true);
    });
    test('an expression with no data in it is not worth chipping', () => {
      expect(codeParts('1 + 2') === null, 'an expression with no data in it is not worth chipping').toBe(true);
    });
    test('keywords are not data', () => {
      expect(J(partsFromValue(expr('a.b ?? null'))) === J([{ expr: 'a.b' }, { text: ' ?? null' }]), 'keywords are not data').toBe(true);
    });

    const style = 'maxWidth ? `--_mw: ${maxWidth}ch;` : undefined';
    test('an expression like this one keeps the code editor', () => {
      expect(partsFromValue(expr(style)) === null, 'an expression like this one keeps the code editor').toBe(true);
    });
    test('and its hole is found where it sits', () => {
      expect(J(templateHoles(style)) === J([{ from: 19, to: 30, path: 'maxWidth' }]), ['and its hole is found where it sits', J(templateHoles(style))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('every hole in a template, not just the first', () => {
      expect(J(templateHoles('`${a} and ${b.c}`')) ===
          J([{ from: 1, to: 5, path: 'a' }, { from: 10, to: 16, path: 'b.c' }]), ['every hole in a template, not just the first', J(templateHoles('`${a} and ${b.c}`'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('a hole holding an expression is not a chip — no picker could choose it', () => {
      expect(J(templateHoles('`${a + 1}`')) === J([]), 'a hole holding an expression is not a chip — no picker could choose it').toBe(true);
    });
    test('an escaped hole is text', () => {
      expect(J(templateHoles('`\\${notAHole}`')) === J([]), 'an escaped hole is text').toBe(true);
    });
    test('an unclosed hole is nothing yet', () => {
      expect(J(templateHoles('`${half')) === J([]), 'an unclosed hole is nothing yet').toBe(true);
    });
    test('code with no template has no holes', () => {
      expect(J(templateHoles('a ?? b')) === J([]), 'code with no template has no holes').toBe(true);
    });
    test('the range is the whole interpolation', () => {
      expect(style.slice(19, 30) === '${maxWidth}', ['the range is the whole interpolation', style.slice(19, 30)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('an expression is written back as one', () => {
      expect(J(valueModeOf(expr('a.b ?? c.d'))) === J('code'), 'an expression is written back as one').toBe(true);
    });
    test('a plain path is not', () => {
      expect(J(valueModeOf(expr('a.b'))) === J('text'), 'a plain path is not').toBe(true);
    });
    test('a string is not', () => {
      expect(J(valueModeOf({ type: 'string', value: 'hi' })) === J('text'), 'a string is not').toBe(true);
    });
    test('an expression round trips as written', () => {
      expect(J(valueFromParts(partsFromValue(expr('a.b ?? c.d')), { mode: 'code' })) === J(expr('a.b ?? c.d')), 'an expression round trips as written').toBe(true);
    });
    test('and the same parts as content would be a template', () => {
      expect(J(valueFromParts([{ expr: 'a.b' }, { text: ' ?? ' }], { mode: 'text' })) ===
          J(expr('`${a.b} ?? `')), 'and the same parts as content would be a template').toBe(true);
    });
  });

  describe('a keypress against a chip', () => {
    let host: HTMLElement;

    beforeAll(() => {
      host = document.createElement('div');
      host.id = 'host';
      host.contentEditable = 'true';
      document.body.appendChild(host);
    });

    afterAll(() => {
      host.remove();
    });

    const chip = (p: string) => `<span class="expr-chip" contenteditable="false" data-expr="${p}">${p}</span>`;
    const caret = (node: Node, offset: number) => {
      const r = document.createRange();
      r.setStart(node, offset);
      r.collapse(true);
      const s = window.getSelection()!;
      s.removeAllRanges();
      s.addRange(r);
    };
    const key = (k: string, mods?: Record<string, boolean>) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, ...mods });
    const shown = () =>
      [...host.childNodes]
        .map((n) => (n.nodeType === 3 ? J(n.nodeValue) : `[${n instanceof Element ? n.getAttribute('data-expr') : ''}]`))
        .join(' ');

    test('backspace takes one chip, not the field', () => {
      host.innerHTML = chip('a.b') + chip('c.d') + chip('e.f');
      caret(host, 3);
      expect(deleteChipAtCaret(host, key('Backspace')) && shown() === '[a.b] [c.d]', ['backspace takes one chip, not the field', shown()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('backspace from the start of text takes the chip before it', () => {
      host.innerHTML = chip('a.b') + 'hello';
      caret(host.childNodes[1], 0);
      expect(deleteChipAtCaret(host, key('Backspace')) && shown() === '"hello"', ['backspace from the start of text takes the chip before it', shown()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('backspace inside text is left to the browser', () => {
      host.innerHTML = chip('a.b') + 'hello';
      caret(host.childNodes[1], 3);
      expect(deleteChipAtCaret(host, key('Backspace')) === false, 'backspace inside text is left to the browser').toBe(true);
    });

    test('delete takes the chip ahead of the caret', () => {
      host.innerHTML = `hi ${chip('a.b')} there`;
      caret(host.childNodes[0], 3);
      expect(deleteChipAtCaret(host, key('Delete')) && shown() === '"hi " " there"', ['delete takes the chip ahead of the caret', shown()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('delete at the end of text is left to the browser', () => {
      host.innerHTML = 'hi';
      caret(host.childNodes[0], 2);
      expect(deleteChipAtCaret(host, key('Delete')) === false, 'delete at the end of text is left to the browser').toBe(true);
    });

    test('the caret stays where the chip was', () => {
      host.innerHTML = `a${chip('x.y')}b`;
      caret(host.childNodes[2], 0);
      deleteChipAtCaret(host, key('Backspace'));
      const range = window.getSelection()!.getRangeAt(0);
      expect(range.startContainer === host && range.startOffset === 1, 'the caret stays where the chip was').toBe(true);
    });

    test('a modified backspace is left to the browser', () => {
      host.innerHTML = chip('a.b');
      caret(host, 1);
      expect(deleteChipAtCaret(host, key('Backspace', { altKey: true })) === false, 'a modified backspace is left to the browser').toBe(true);
      expect(deleteChipAtCaret(host, key('x')) === false, 'other keys are ignored').toBe(true);
    });
  });

  describe('queries the picker writes, and takes back', () => {
    test('a collection query is named for what it holds', () => {
      expect(autoQueryName('blog') === 'blogEntries', 'a collection query is named for what it holds').toBe(true);
    });
    test('a hyphenated collection camel-cases', () => {
      expect(autoQueryName('case-studies') === 'caseStudiesEntries', 'a hyphenated collection camel-cases').toBe(true);
    });
    test('a taken name is stepped past', () => {
      expect(autoQueryName('blog', new Set(['blogEntries'])) === 'blogEntries2', 'a taken name is stepped past').toBe(true);
    });
    test('an existing query is found so it can be reused', () => {
      expect(queriesInScope('const posts = await getCollection("blog");').get('blog') === 'posts', 'an existing query is found so it can be reused').toBe(true);
    });
    test('getEntry is not a collection query', () => {
      expect(queriesInScope('const one = await getEntry("blog", id);').size === 0, 'getEntry is not a collection query').toBe(true);
    });
    test('names already bound are known', () => {
      expect(['posts', 'x', 'Layout'].every((n) =>
          namesInScope('const posts = 1;\nconst { x } = y;', [{ name: 'Layout' }]).has(n)
        ), 'names already bound are known').toBe(true);
    });

    test('an unread collection is offered', () => {
      const offered = dataTree({ frontmatter: '', collections: [{ name: 'blog', count: 7 }] });
      expect(offered.length === 1 && offered[0].path === 'blogEntries', 'an unread collection is offered').toBe(true);
      expect(offered[0].preview === '7 entries' && offered[0].section === 'collections', 'it says what it is').toBe(true);
      expect(offered[0].query?.collection === 'blog', 'it carries what must be written first').toBe(true);
      expect(offered[0].lazy === true, 'and nothing is fetched for it yet').toBe(true);
    });
    test('a collection already read is not offered twice', () => {
      expect(dataTree({
          frontmatter: 'const posts = await getCollection("blog");',
          collections: [{ name: 'blog', count: 7 }],
        }).every((n) => n.section !== 'collections'), 'a collection already read is not offered twice').toBe(true);
    });

    test('an entry picked out of a list opens', () => {
      const entry = {
        id: 'bloomcraft',
        collection: 'portfolio',
        data: { title: 'Bloomcraft', order: 1 },
      };
      const picked = (decl: string) =>
        dataTree({
          frontmatter: `const portfolio = await getCollection("portfolio");\n${decl}`,
          collectionSamples: { portfolio: entry },
        }).find((n) => n.path === 'featured');

      const found = picked('const featured = portfolio.find((p) => p.data.featured) ?? portfolio[0];');
      expect(!!found?.children, ['an entry picked out of a list opens', J(found)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect((found?.children || []).map((c) => c.key).join(',') === 'id,collection,data', ['onto the fields of one entry', J((found?.children || []).map((c) => c.key))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect((found?.children || []).every((c) => c.path.startsWith('featured.')), ['with paths that name it, not the list it came from', J((found?.children || []).map((c) => c.path))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(J((found?.children?.find((c) => c.key === 'data')?.children || []).map((c) => c.path)) ===
          J(['featured.data.title', 'featured.data.order']), ['and its fields go as deep as the entry does', J(found?.children?.find((c) => c.key === 'data')?.children)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(found?.preview === 'portfolio entry', ['it reads as one of them, not all of them', found?.preview].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!picked('const featured = portfolio[0];')?.children, 'an index picks one too').toBe(true);
      expect(!!picked('const featured = portfolio.at(-1);')?.children, 'and so does .at()').toBe(true);
      expect(dataTree({
          frontmatter:
            'const portfolio = await getCollection("portfolio");\nconst some = portfolio.filter(Boolean);',
          collectionSamples: { portfolio: entry },
        }).find((n) => n.path === 'some')?.kind === 'list', 'while a narrowed list is still a list').toBe(true);
      expect(!picked('const featured = mystery.find((p) => p);')?.children, 'a value that picks from nothing known stays a plain value').toBe(true);
    });

    test("the loop item comes before this file's props", () => {
      const inLoop = dataTree({
        frontmatter: 'const { post } = Astro.props;\nconst rows = [{ name: "a" }];',
        ancestorHeads: ['rows.map((row) => ('],
      });
      expect(inLoop.map((n) => n.key)[0] === 'row', ['the loop item comes before this file\'s props', inLoop.map((n) => n.key).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('and the innermost loop leads the outer one', () => {
      const nested = dataTree({
        frontmatter: 'const rows = [{ cells: [{ v: 1 }] }];',
        ancestorHeads: ['rows.map((row) => (', 'row.cells.map((cell, i) => ('],
      });
      expect(nested.map((n) => n.key).slice(0, 3).join() === 'cell,i,row', ['and the innermost loop leads the outer one', nested.map((n) => n.key).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('cleanup only ever considers what AtomCrafter wrote', () => {
      const written = `const a = 1;\nconst blogEntries = await getCollection('blog'); // ${QUERY_MARK}\nconst b = 2;`;
      expect(markedQueries(written).map((q) => q.name).join() === 'blogEntries', 'a written query is recognised').toBe(true);
      expect(markedQueries('const posts = await getCollection("blog");').length === 0, 'a hand-written one is not').toBe(true);
      expect(removeMarkedQuery(written, 'blogEntries') === 'const a = 1;\nconst b = 2;', 'removing one takes its line and nothing else').toBe(true);
      expect(removeMarkedQuery(`const x = await getCollection('a'); // ${QUERY_MARK}`, 'x') === '', 'removing the only line leaves nothing behind').toBe(true);
      expect(removeMarkedQuery(written, 'nope') === written, 'removing an unknown name changes nothing').toBe(true);
    });
  });

  describe('the write, through the real parser', () => {
    test('adding a query and taking it back leaves the file', () => {
      const original = [
        '---',
        'import Layout from "@/layouts/BaseLayout.astro";',
        '',
        'const heading = "Hi";',
        '---',
        '<Layout><h1>{heading}</h1></Layout>',
        '',
      ].join('\n');

      const baseline = astro.serializePage(astro.parsePage(original).model);
      const { model } = astro.parsePage(original);
      model.imports.push({
        name: 'getCollection',
        imported: 'getCollection',
        path: 'astro:content',
        quote: "'",
        named: true,
      });
      model.extraFrontmatter += `\nconst blogEntries = await getCollection('blog'); // ${QUERY_MARK}`;
      const file = astro.serializePage(model);

      expect(file.includes("import { getCollection } from 'astro:content';"), 'the import is written as a named import').toBe(true);
      expect(file.includes("const blogEntries = await getCollection('blog');"), 'the query is written').toBe(true);

      const reparsed = astro.parsePage(file).model;
      expect(markedQueries(reparsed.extraFrontmatter).length === 1, ['the marker survives a round trip', reparsed.extraFrontmatter].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(reparsed.imports.filter((i) => i.name === 'getCollection' && i.path === 'astro:content').length === 1, 'the import survives as one entry').toBe(true);

      reparsed.extraFrontmatter = removeMarkedQuery(reparsed.extraFrontmatter, 'blogEntries');
      reparsed.imports = reparsed.imports.filter((i) => i.name !== 'getCollection');
      expect(astro.serializePage(reparsed) === baseline, ['removing it restores the file', astro.serializePage(reparsed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('the field really draws them, and pressing one repoints that hole alone', () => {
      // PropsPanel.tsx was decomposed into single-responsibility modules (see
      // wayfinder #260 / #275); BindField now lives in propBindings.tsx, so
      // the source check reads both concatenated.
      const panel = [
        'panels/PropsPanel.tsx',
        'panels/propBindings.tsx',
      ]
        .map((rel) => fs.readFileSync(path.join(__dirname, '..', '..', 'src', rel), 'utf8'))
        .join('\n');
      expect(/const holes = templateHoles\(text\)/.test(panel), 'the code field marks its holes').toBe(true);
      expect(/scopeChips\(text, scopeNames\)/.test(panel), 'and the values the code names').toBe(true);
      expect(/onChipClick=\{\(hit\) => open\(hit\)\}/.test(panel), 'a press on one opens the picker').toBe(true);
      expect(/replaceRange\(chip\.from, chip\.to/.test(panel), 'and the pick rewrites that hole, not the expression').toBe(true);
      expect(/closest\?\.\('\.expr-chip, \.cm-chip'\)/.test(panel), 'with the press surviving its own mousedown').toBe(true);
      expect(/current=\{menu\.chip\?\.path \?\? \(menu\.chip \? chipPath\(menu\.chip\)/.test(panel), ['the picker marks the current value by what the chip means', 'the picker is reading the chip\'s written text again'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/const chip = e\.target\.closest\?\.\('\.expr-chip, \.cm-chip'\)[\s\S]{0,120}wrapRef\.current\?\.contains\(chip\)/.test(panel), ['a chip in another field closes this one', 'any chip anywhere keeps this picker open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const labels = (panel.match(/<label[ >]/g) || []).length;
      const guarded = (panel.match(/<label onClick=\{noLabelActivation\}>/g) || []).length;
      expect(labels === guarded, ['every label in the props panel is guarded', `${guarded} of ${labels}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('a chip that writes a tail', () => {
    test('the tail chip writes the tail and stands for the whole path', async () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const api: { current: { replace: (chip: Element, path: string) => void } | null } = { current: null };
      const root = createRoot(host);
      const draw = async (value: string) => {
        await act(async () => {
          root.render(
            React.createElement(asLoose(BindInput), {
              ref: (r: unknown) => {
                if (r !== null && r instanceof Object && 'replace' in r) {
                  api.current = r as { replace: (chip: Element, path: string) => void };
                } else {
                  api.current = null;
                }
              },
              parts: partsFromValue(expr(value)),
              onChange: () => {},
            })
          );
        });
        await act(async () => {});
      };
      const chipsNow = () =>
        [...host.querySelectorAll('.expr-chip')].map((c) => ({
          text: c.textContent,
          expr: c.getAttribute('data-expr'),
          full: c.getAttribute('data-full'),
        }));
      const written = () => host.querySelector('[contenteditable]')!.textContent;

      await draw('featured?.data.title');
      expect(J(chipsNow().map((c) => c.expr)) === J(['featured', '.data.title']), ['the tail chip writes the tail', J(chipsNow())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(chipsNow()[1].full === 'featured.data.title', ['and stands for the whole path', J(chipsNow()[1])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(chipsNow()[0].full === null, 'a chip that is a whole path in itself needs no second reading').toBe(true);

      await act(async () => {
        if (!api.current) throw new Error('api ref is null');
        api.current.replace(host.querySelectorAll('.expr-chip')[1], 'featured.data.description');
      });
      expect(written() === 'featured?.data.description', ['repointing under the same value keeps the chain', written()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(chipsNow()[1]?.full === 'featured.data.description', ['and the chip still knows what it means', J(chipsNow())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await draw('featured?.data.title');
      await act(async () => {
        if (!api.current) throw new Error('api ref is null');
        api.current.replace(host.querySelectorAll('.expr-chip')[1], 'posts[0].title');
      });
      expect(written() === 'posts[0].title', ['repointing elsewhere takes the chain with it', written()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(J(chipsNow()) === J([{ text: 'posts[0].title', expr: 'posts[0].title', full: null }]), ['leaving one chip, standing for itself', J(chipsNow())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => { root.unmount(); });
      host.remove();
    });
  });

  describe('the chip as it is actually drawn', () => {
    beforeAll(() => {
      Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
        configurable: true,
        value: () => new DOMRect(),
      });
      Object.defineProperty(Range.prototype, 'getClientRects', {
        configurable: true,
        value: () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }),
      });
    });

    test('the hole is drawn as one chip', async () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const source = 'maxWidth ? `--_mw: ${maxWidth}ch;` : undefined';
      let committed: string | null = null;
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(asLoose(ExprInput), {
            value: source,
            syncValue: source,
            chipsOf: templateHoles,
            onCommit: (v: string) => {
              committed = v;
            },
          })
        );
      });
      await act(async () => {});
      const chips = [...host.querySelectorAll('.expr-chip')];
      await act(async () => {
        host.querySelector('.cm-content')?.dispatchEvent(new FocusEvent('blur'));
      });
      await act(async () => {
        root.unmount();
      });
      host.remove();

      expect(chips.length === 1, ['the hole is drawn as one chip', J(chips.map((c) => c.textContent))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(chips[0]?.textContent === 'maxWidth', ['showing the name, not the syntax around it', J(chips[0]?.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(committed === source, ['and the value underneath is untouched', J(committed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('the label activates nothing', () => {
    test('cancelling the label\'s default stops that', () => {
      document.body.innerHTML =
        '<div class="props-field"><label id="lab">' +
        '<span class="prop-label">style</span><button id="btn"></button>' +
        '</label><input></div>';
      const clickLabel = () =>
        document
          .getElementById('lab')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      let pressed = 0;
      document.getElementById('btn')!.addEventListener('click', () => {
        pressed += 1;
      });
      clickLabel();
      expect(pressed === 1, ['a bare label really does press the button inside it', String(pressed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      document.getElementById('lab')!.addEventListener('click', (e) => e.preventDefault());
      pressed = 0;
      clickLabel();
      expect(pressed === 0, ['cancelling the label\'s default stops that', String(pressed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      pressed = 0;
      document
        .getElementById('btn')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(pressed === 1, ['while a press on the button itself still counts', String(pressed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      document.body.innerHTML = '';
    });
  });

  describe('a value reached the careful way', () => {
    test('a question mark breaks the path into two chips', () => {
      expect(J(partsFromValue(expr('featured?.data.title'))) ===
          J([{ expr: 'featured' }, { text: '?' }, { expr: '.data.title' }]), ['a question mark breaks the path into two chips', J(partsFromValue(expr('featured?.data.title')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('a path reached the ordinary way stays one', () => {
      expect(J(partsFromValue(expr('featured.data.title'))) === J([{ expr: 'featured.data.title' }]), 'a path reached the ordinary way stays one').toBe(true);
    });
    test('every question mark in it breaks it again', () => {
      expect(J(partsFromValue(expr('post?.data.seo?.title'))) ===
          J([{ expr: 'post' }, { text: '?' }, { expr: '.data.seo' }, { text: '?' }, { expr: '.title' }]), ['every question mark in it breaks it again', J(partsFromValue(expr('post?.data.seo?.title')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('with the code around it kept as written', () => {
      expect(J(partsFromValue(expr('a?.b + 1'))) ===
          J([{ expr: 'a' }, { text: '?' }, { expr: '.b' }, { text: ' + 1' }]), ['with the code around it kept as written', J(partsFromValue(expr('a?.b + 1')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test.each(['featured?.data.title', 'post?.data.seo?.title ?? post.data.title', 'a?.b + 1'])(
      '%s survives being split into chips',
      (src) => {
        expect(valueFromParts(partsFromValue(expr(src)), { mode: 'code' })?.value === src, [`${src} survives being split into chips`, J(valueFromParts(partsFromValue(expr(src)), { mode: 'code' }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    );
  });
});
