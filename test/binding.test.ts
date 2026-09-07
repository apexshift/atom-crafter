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
} from '../src/bindings.js';
import { deleteChipAtCaret } from '../src/ui/chipKeys.js';
import {
  autoQueryName,
  dataTree,
  markedQueries,
  namesInScope,
  queriesInScope,
  removeMarkedQuery,
  QUERY_MARK,
} from '../src/dataSuggest.js';
import BindInput from '../src/ui/BindInput.jsx';
import ExprInput from '../src/ui/ExprInput.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const astro = require('../electron/astroParser.js') as {
  parsePage: (src: string) => { model: any };
  serializePage: (model: any) => string;
};

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const J = JSON.stringify;
const round = (parts: any, opts?: any) => partsFromValue(valueFromParts(parts, opts));
const expr = (v: string) => ({ type: 'expr', value: v });

describe('binding — values, chips, and the picker', () => {
  describe('values ↔ parts', () => {
    test('a bare path reads as one chip', () => {
      check('a bare path reads as one chip', J(partsFromValue({ type: 'expr', value: 'post.data.pubDate' })) === J([{ expr: 'post.data.pubDate' }]));
    });
    test('a string reads as text', () => {
      check('a string reads as text', J(partsFromValue({ type: 'string', value: 'Hello' })) === J([{ text: 'Hello' }]));
    });
    test('an unset prop has no parts', () => {
      check('an unset prop has no parts', J(partsFromValue(undefined)) === J([]));
    });
    test('a template reads as text around its holes', () => {
      check(
        'a template reads as text around its holes',
        J(partsFromValue({ type: 'expr', value: '`Posted ${post.data.pubDate} today`' })) ===
          J([{ text: 'Posted ' }, { expr: 'post.data.pubDate' }, { text: ' today' }])
      );
    });
    test('an indexed path is still a path', () => {
      check('an indexed path is still a path', J(partsFromValue({ type: 'expr', value: 'posts[0].data.title' })) === J([{ expr: 'posts[0].data.title' }]));
    });
    test('a number is text, not a binding', () => {
      check('a number is text, not a binding', J(partsFromValue({ type: 'expr', value: '12' })) === J([{ text: '12' }]));
    });
    test('true is text, not a binding', () => {
      check('true is text, not a binding', J(partsFromValue({ type: 'expr', value: 'true' })) === J([{ text: 'true' }]));
    });
    test('a name that starts with true still binds', () => {
      check('a name that starts with true still binds', J(partsFromValue({ type: 'expr', value: 'trueValue' })) === J([{ expr: 'trueValue' }]));
    });
    test('a call has no parts', () => {
      check('a call has no parts', partsFromValue({ type: 'expr', value: 'items.filter(Boolean)' }) === null);
    });
    test('a computed hole makes the whole thing code', () => {
      check('a computed hole makes the whole thing code', partsFromValue({ type: 'expr', value: '`a ${x + 1}`' }) === null);
    });
    test('an unclosed hole is code', () => {
      check('an unclosed hole is code', partsFromValue({ type: 'expr', value: '`a ${x`' }) === null);
    });
    test('one binding stays one expression', () => {
      check('one binding stays one expression', J(valueFromParts([{ expr: 'a.b' }])) === J({ type: 'expr', value: 'a.b' }));
    });
    test('text alone is a string', () => {
      check('text alone is a string', J(valueFromParts([{ text: 'hi' }])) === J({ type: 'string', value: 'hi' }));
    });
    test('text on a numeric prop stays an expression', () => {
      check('text on a numeric prop stays an expression', J(valueFromParts([{ text: '12' }], { numeric: true })) === J({ type: 'expr', value: '12' }));
    });
    test('an empty field unsets the prop', () => {
      check('an empty field unsets the prop', valueFromParts([{ text: '' }]) === undefined);
    });
    test('text and data together make a template', () => {
      check(
        'text and data together make a template',
        J(valueFromParts([{ text: 'Posted ' }, { expr: 'a.b' }])) === J({ type: 'expr', value: '`Posted ${a.b}`' })
      );
    });
    test.each([
      ['a dollar-brace in typed text', [{ text: 'cost ${x}' }, { expr: 'y' }]],
      ['a backtick in typed text', [{ text: 'a`b' }, { expr: 'y' }]],
      ['a backslash in typed text', [{ text: 'a\\b' }, { expr: 'y' }]],
      ['two chips side by side', [{ expr: 'a' }, { text: ' ' }, { expr: 'b' }]],
    ] as const)('%s round trips', (name, parts) => {
      check(`${name} round trips`, J(round(parts as any)) === J(parts), J(round(parts as any)));
    });
  });

  describe('data inside an expression', () => {
    test('a fallback splits into its two paths', () => {
      check(
        'a fallback splits into its two paths',
        J(partsFromValue(expr('post.data.seo.title ?? post.data.title'))) ===
          J([{ expr: 'post.data.seo.title' }, { text: ' ?? ' }, { expr: 'post.data.title' }])
      );
    });
    test('a ternary keeps its operators as text', () => {
      check(
        'a ternary keeps its operators as text',
        J(partsFromValue(expr('cond ? a.b : c.d'))) ===
          J([{ expr: 'cond' }, { text: ' ? ' }, { expr: 'a.b' }, { text: ' : ' }, { expr: 'c.d' }])
      );
    });
    test('arithmetic chips the value in it', () => {
      check('arithmetic chips the value in it', J(partsFromValue(expr('count + 1'))) === J([{ expr: 'count' }, { text: ' + 1' }]));
    });
    test('a name inside a string stays a string', () => {
      check(
        'a name inside a string stays a string',
        J(partsFromValue(expr('x.y ?? "none"'))) === J([{ expr: 'x.y' }, { text: ' ?? "none"' }])
      );
    });
    test('a call is still code', () => {
      check('a call is still code', partsFromValue(expr('items.filter(Boolean)')) === null);
    });
    test('an arrow is still code', () => {
      check('an arrow is still code', partsFromValue(expr('items.map(i => i.on)')) === null);
    });
    test('an object literal is still code', () => {
      check('an object literal is still code', codeParts('{ a: b }') === null);
    });
    test('an expression with no data in it is not worth chipping', () => {
      check('an expression with no data in it is not worth chipping', codeParts('1 + 2') === null);
    });
    test('keywords are not data', () => {
      check('keywords are not data', J(partsFromValue(expr('a.b ?? null'))) === J([{ expr: 'a.b' }, { text: ' ?? null' }]));
    });

    const style = 'maxWidth ? `--_mw: ${maxWidth}ch;` : undefined';
    test('an expression like this one keeps the code editor', () => {
      check('an expression like this one keeps the code editor', partsFromValue(expr(style)) === null);
    });
    test('and its hole is found where it sits', () => {
      check(
        'and its hole is found where it sits',
        J(templateHoles(style)) === J([{ from: 19, to: 30, path: 'maxWidth' }]),
        J(templateHoles(style))
      );
    });
    test('every hole in a template, not just the first', () => {
      check(
        'every hole in a template, not just the first',
        J(templateHoles('`${a} and ${b.c}`')) ===
          J([{ from: 1, to: 5, path: 'a' }, { from: 10, to: 16, path: 'b.c' }]),
        J(templateHoles('`${a} and ${b.c}`'))
      );
    });
    test('a hole holding an expression is not a chip — no picker could choose it', () => {
      check(
        'a hole holding an expression is not a chip — no picker could choose it',
        J(templateHoles('`${a + 1}`')) === J([])
      );
    });
    test('an escaped hole is text', () => {
      check('an escaped hole is text', J(templateHoles('`\\${notAHole}`')) === J([]));
    });
    test('an unclosed hole is nothing yet', () => {
      check('an unclosed hole is nothing yet', J(templateHoles('`${half')) === J([]));
    });
    test('code with no template has no holes', () => {
      check('code with no template has no holes', J(templateHoles('a ?? b')) === J([]));
    });
    test('the range is the whole interpolation', () => {
      check(
        'the range is the whole interpolation',
        style.slice(19, 30) === '${maxWidth}',
        style.slice(19, 30)
      );
    });
    test('an expression is written back as one', () => {
      check('an expression is written back as one', J(valueModeOf(expr('a.b ?? c.d'))) === J('code'));
    });
    test('a plain path is not', () => {
      check('a plain path is not', J(valueModeOf(expr('a.b'))) === J('text'));
    });
    test('a string is not', () => {
      check('a string is not', J(valueModeOf({ type: 'string', value: 'hi' })) === J('text'));
    });
    test('an expression round trips as written', () => {
      check(
        'an expression round trips as written',
        J(valueFromParts(partsFromValue(expr('a.b ?? c.d')), { mode: 'code' })) === J(expr('a.b ?? c.d'))
      );
    });
    test('and the same parts as content would be a template', () => {
      check(
        'and the same parts as content would be a template',
        J(valueFromParts([{ expr: 'a.b' }, { text: ' ?? ' }], { mode: 'text' })) ===
          J(expr('`${a.b} ?? `'))
      );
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
        .map((n) => (n.nodeType === 3 ? J(n.nodeValue) : `[${(n as Element).getAttribute('data-expr')}]`))
        .join(' ');

    test('backspace takes one chip, not the field', () => {
      host.innerHTML = chip('a.b') + chip('c.d') + chip('e.f');
      caret(host, 3);
      check(
        'backspace takes one chip, not the field',
        deleteChipAtCaret(host, key('Backspace')) && shown() === '[a.b] [c.d]',
        shown()
      );
    });

    test('backspace from the start of text takes the chip before it', () => {
      host.innerHTML = chip('a.b') + 'hello';
      caret(host.childNodes[1], 0);
      check('backspace from the start of text takes the chip before it', deleteChipAtCaret(host, key('Backspace')) && shown() === '"hello"', shown());
    });

    test('backspace inside text is left to the browser', () => {
      host.innerHTML = chip('a.b') + 'hello';
      caret(host.childNodes[1], 3);
      check('backspace inside text is left to the browser', deleteChipAtCaret(host, key('Backspace')) === false);
    });

    test('delete takes the chip ahead of the caret', () => {
      host.innerHTML = `hi ${chip('a.b')} there`;
      caret(host.childNodes[0], 3);
      check('delete takes the chip ahead of the caret', deleteChipAtCaret(host, key('Delete')) && shown() === '"hi " " there"', shown());
    });

    test('delete at the end of text is left to the browser', () => {
      host.innerHTML = 'hi';
      caret(host.childNodes[0], 2);
      check('delete at the end of text is left to the browser', deleteChipAtCaret(host, key('Delete')) === false);
    });

    test('the caret stays where the chip was', () => {
      host.innerHTML = `a${chip('x.y')}b`;
      caret(host.childNodes[2], 0);
      deleteChipAtCaret(host, key('Backspace'));
      const range = window.getSelection()!.getRangeAt(0);
      check('the caret stays where the chip was', range.startContainer === host && range.startOffset === 1);
    });

    test('a modified backspace is left to the browser', () => {
      host.innerHTML = chip('a.b');
      caret(host, 1);
      check('a modified backspace is left to the browser', deleteChipAtCaret(host, key('Backspace', { altKey: true })) === false);
      check('other keys are ignored', deleteChipAtCaret(host, key('x')) === false);
    });
  });

  describe('queries the picker writes, and takes back', () => {
    test('a collection query is named for what it holds', () => {
      check('a collection query is named for what it holds', autoQueryName('blog') === 'blogEntries');
    });
    test('a hyphenated collection camel-cases', () => {
      check('a hyphenated collection camel-cases', autoQueryName('case-studies') === 'caseStudiesEntries');
    });
    test('a taken name is stepped past', () => {
      check('a taken name is stepped past', autoQueryName('blog', new Set(['blogEntries'])) === 'blogEntries2');
    });
    test('an existing query is found so it can be reused', () => {
      check(
        'an existing query is found so it can be reused',
        queriesInScope('const posts = await getCollection("blog");').get('blog') === 'posts'
      );
    });
    test('getEntry is not a collection query', () => {
      check(
        'getEntry is not a collection query',
        queriesInScope('const one = await getEntry("blog", id);').size === 0
      );
    });
    test('names already bound are known', () => {
      check(
        'names already bound are known',
        ['posts', 'x', 'Layout'].every((n) =>
          namesInScope('const posts = 1;\nconst { x } = y;', [{ name: 'Layout' }]).has(n)
        )
      );
    });

    test('an unread collection is offered', () => {
      const offered = dataTree({ frontmatter: '', collections: [{ name: 'blog', count: 7 }] });
      check('an unread collection is offered', offered.length === 1 && offered[0].path === 'blogEntries');
      check('it says what it is', offered[0].preview === '7 entries' && offered[0].section === 'collections');
      check('it carries what must be written first', offered[0].query?.collection === 'blog');
      check('and nothing is fetched for it yet', offered[0].lazy === true);
    });
    test('a collection already read is not offered twice', () => {
      check(
        'a collection already read is not offered twice',
        dataTree({
          frontmatter: 'const posts = await getCollection("blog");',
          collections: [{ name: 'blog', count: 7 }],
        }).every((n: any) => n.section !== 'collections')
      );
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
        }).find((n: any) => n.path === 'featured');

      const found = picked('const featured = portfolio.find((p) => p.data.featured) ?? portfolio[0];');
      check('an entry picked out of a list opens', !!found?.children, J(found));
      check(
        'onto the fields of one entry',
        (found?.children || []).map((c: any) => c.key).join(',') === 'id,collection,data',
        J((found?.children || []).map((c: any) => c.key))
      );
      check(
        'with paths that name it, not the list it came from',
        (found?.children || []).every((c: any) => c.path.startsWith('featured.')),
        J((found?.children || []).map((c: any) => c.path))
      );
      check(
        'and its fields go as deep as the entry does',
        J((found?.children?.find((c: any) => c.key === 'data')?.children || []).map((c: any) => c.path)) ===
          J(['featured.data.title', 'featured.data.order']),
        J(found?.children?.find((c: any) => c.key === 'data')?.children)
      );
      check('it reads as one of them, not all of them', found?.preview === 'portfolio entry', found?.preview);
      check('an index picks one too', !!picked('const featured = portfolio[0];')?.children);
      check('and so does .at()', !!picked('const featured = portfolio.at(-1);')?.children);
      check(
        'while a narrowed list is still a list',
        dataTree({
          frontmatter:
            'const portfolio = await getCollection("portfolio");\nconst some = portfolio.filter(Boolean);',
          collectionSamples: { portfolio: entry },
        }).find((n: any) => n.path === 'some')?.kind === 'list'
      );
      check(
        'a value that picks from nothing known stays a plain value',
        !picked('const featured = mystery.find((p) => p);')?.children
      );
    });

    test("the loop item comes before this file's props", () => {
      const inLoop = dataTree({
        frontmatter: 'const { post } = Astro.props;\nconst rows = [{ name: "a" }];',
        ancestorHeads: ['rows.map((row) => ('],
      });
      check('the loop item comes before this file\'s props', inLoop.map((n: any) => n.key)[0] === 'row', inLoop.map((n: any) => n.key).join(', '));
    });

    test('and the innermost loop leads the outer one', () => {
      const nested = dataTree({
        frontmatter: 'const rows = [{ cells: [{ v: 1 }] }];',
        ancestorHeads: ['rows.map((row) => (', 'row.cells.map((cell, i) => ('],
      });
      check(
        'and the innermost loop leads the outer one',
        nested.map((n: any) => n.key).slice(0, 3).join() === 'cell,i,row',
        nested.map((n: any) => n.key).join(', ')
      );
    });

    test('cleanup only ever considers what Stacki wrote', () => {
      const written = `const a = 1;\nconst blogEntries = await getCollection('blog'); // ${QUERY_MARK}\nconst b = 2;`;
      check('a written query is recognised', markedQueries(written).map((q: any) => q.name).join() === 'blogEntries');
      check('a hand-written one is not', markedQueries('const posts = await getCollection("blog");').length === 0);
      check(
        'removing one takes its line and nothing else',
        removeMarkedQuery(written, 'blogEntries') === 'const a = 1;\nconst b = 2;'
      );
      check(
        'removing the only line leaves nothing behind',
        removeMarkedQuery(`const x = await getCollection('a'); // ${QUERY_MARK}`, 'x') === ''
      );
      check('removing an unknown name changes nothing', removeMarkedQuery(written, 'nope') === written);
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

      check('the import is written as a named import', file.includes("import { getCollection } from 'astro:content';"));
      check('the query is written', file.includes("const blogEntries = await getCollection('blog');"));

      const reparsed = astro.parsePage(file).model;
      check('the marker survives a round trip', markedQueries(reparsed.extraFrontmatter).length === 1, reparsed.extraFrontmatter);
      check(
        'the import survives as one entry',
        reparsed.imports.filter((i: any) => i.name === 'getCollection' && i.path === 'astro:content').length === 1
      );

      reparsed.extraFrontmatter = removeMarkedQuery(reparsed.extraFrontmatter, 'blogEntries');
      reparsed.imports = reparsed.imports.filter((i: any) => i.name !== 'getCollection');
      check(
        'removing it restores the file',
        astro.serializePage(reparsed) === baseline,
        astro.serializePage(reparsed)
      );
    });

    test('the field really draws them, and pressing one repoints that hole alone', () => {
      const panel = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'PropsPanel.jsx'), 'utf8');
      check('the code field marks its holes', /const holes = templateHoles\(text\)/.test(panel));
      check('and the values the code names', /scopeChips\(text, scopeNames\)/.test(panel));
      check('a press on one opens the picker', /onChipClick=\{\(hit\) => open\(hit\)\}/.test(panel));
      check(
        'and the pick rewrites that hole, not the expression',
        /replaceRange\(chip\.from, chip\.to/.test(panel)
      );
      check(
        'with the press surviving its own mousedown',
        /closest\?\.\('\.expr-chip, \.cm-chip'\)/.test(panel)
      );
      check(
        'the picker marks the current value by what the chip means',
        /current=\{menu\.chip\?\.path \?\? \(menu\.chip \? chipPath\(menu\.chip\)/.test(panel),
        'the picker is reading the chip\'s written text again'
      );
      check(
        'a chip in another field closes this one',
        /const chip = e\.target\.closest\?\.\('\.expr-chip, \.cm-chip'\)[\s\S]{0,120}wrapRef\.current\?\.contains\(chip\)/.test(panel),
        'any chip anywhere keeps this picker open'
      );
      const labels = (panel.match(/<label[ >]/g) || []).length;
      const guarded = (panel.match(/<label onClick=\{noLabelActivation\}>/g) || []).length;
      check('every label in the props panel is guarded', labels === guarded, `${guarded} of ${labels}`);
    });
  });

  describe('a chip that writes a tail', () => {
    test('the tail chip writes the tail and stands for the whole path', async () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const api = { current: null as any };
      const root = createRoot(host);
      const draw = async (value: string) => {
        await act(async () => {
          root.render(
            React.createElement(BindInput as any, {
              ref: (r: any) => { api.current = r; },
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
      check(
        'the tail chip writes the tail',
        J(chipsNow().map((c) => c.expr)) === J(['featured', '.data.title']),
        J(chipsNow())
      );
      check(
        'and stands for the whole path',
        chipsNow()[1].full === 'featured.data.title',
        J(chipsNow()[1])
      );
      check('a chip that is a whole path in itself needs no second reading', chipsNow()[0].full === null);

      await act(async () => {
        api.current.replace(host.querySelectorAll('.expr-chip')[1], 'featured.data.description');
      });
      check('repointing under the same value keeps the chain', written() === 'featured?.data.description', written());
      check(
        'and the chip still knows what it means',
        chipsNow()[1]?.full === 'featured.data.description',
        J(chipsNow())
      );

      await draw('featured?.data.title');
      await act(async () => {
        api.current.replace(host.querySelectorAll('.expr-chip')[1], 'posts[0].title');
      });
      check('repointing elsewhere takes the chain with it', written() === 'posts[0].title', written());
      check('leaving one chip, standing for itself', J(chipsNow()) === J([{ text: 'posts[0].title', expr: 'posts[0].title', full: null }]), J(chipsNow()));

      await act(async () => { root.unmount(); });
      host.remove();
    });
  });

  describe('the chip as it is actually drawn', () => {
    beforeAll(() => {
      Range.prototype.getBoundingClientRect = () =>
        ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
      Range.prototype.getClientRects = () =>
        ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
    });

    test('the hole is drawn as one chip', async () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const source = 'maxWidth ? `--_mw: ${maxWidth}ch;` : undefined';
      let committed: string | null = null;
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(ExprInput as any, {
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

      check('the hole is drawn as one chip', chips.length === 1, J(chips.map((c) => c.textContent)));
      check(
        'showing the name, not the syntax around it',
        chips[0]?.textContent === 'maxWidth',
        J(chips[0]?.textContent)
      );
      check(
        'and the value underneath is untouched',
        committed === source,
        J(committed)
      );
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
      check('a bare label really does press the button inside it', pressed === 1, String(pressed));
      document.getElementById('lab')!.addEventListener('click', (e) => e.preventDefault());
      pressed = 0;
      clickLabel();
      check('cancelling the label\'s default stops that', pressed === 0, String(pressed));
      pressed = 0;
      document
        .getElementById('btn')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      check('while a press on the button itself still counts', pressed === 1, String(pressed));
      document.body.innerHTML = '';
    });
  });

  describe('a value reached the careful way', () => {
    test('a question mark breaks the path into two chips', () => {
      check(
        'a question mark breaks the path into two chips',
        J(partsFromValue(expr('featured?.data.title'))) ===
          J([{ expr: 'featured' }, { text: '?' }, { expr: '.data.title' }]),
        J(partsFromValue(expr('featured?.data.title')))
      );
    });
    test('a path reached the ordinary way stays one', () => {
      check(
        'a path reached the ordinary way stays one',
        J(partsFromValue(expr('featured.data.title'))) === J([{ expr: 'featured.data.title' }])
      );
    });
    test('every question mark in it breaks it again', () => {
      check(
        'every question mark in it breaks it again',
        J(partsFromValue(expr('post?.data.seo?.title'))) ===
          J([{ expr: 'post' }, { text: '?' }, { expr: '.data.seo' }, { text: '?' }, { expr: '.title' }]),
        J(partsFromValue(expr('post?.data.seo?.title')))
      );
    });
    test('with the code around it kept as written', () => {
      check(
        'with the code around it kept as written',
        J(partsFromValue(expr('a?.b + 1'))) ===
          J([{ expr: 'a' }, { text: '?' }, { expr: '.b' }, { text: ' + 1' }]),
        J(partsFromValue(expr('a?.b + 1')))
      );
    });
    test.each(['featured?.data.title', 'post?.data.seo?.title ?? post.data.title', 'a?.b + 1'])(
      '%s survives being split into chips',
      (src) => {
        check(
          `${src} survives being split into chips`,
          valueFromParts(partsFromValue(expr(src)), { mode: 'code' })?.value === src,
          J(valueFromParts(partsFromValue(expr(src)), { mode: 'code' }))
        );
      }
    );
  });
});
