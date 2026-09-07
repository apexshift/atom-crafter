// The query dropdown: what it offers, and editing a query from it.
// Ported from test/query-list.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { parseRegion, renameAtRuleQuery, countAtRuleQuery, splitQuery } from '../src/style-panel/lib/css.ts';
import { buildStyleContexts } from '../src/style-panel/lib/native-styles.ts';
import EmbedEditor from '../src/style-panel/EmbedEditor.tsx';
import { setHost } from '../src/style-panel/lib/host.js';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

const SHEET = `.card {
  color: red;
}
@media (prefers-reduced-motion: reduce) {
  .card { transition: none }
}
@container (width > 40em) {
  .card { display: grid }
}
.plain {
  color: blue;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
}
`;

describe('query-list — the query dropdown, and editing a query from it', () => {
  test('the rewrite itself', () => {
    const regionOf = (css: string) => {
      const region: any = { start: 0, end: css.length, css, root: null, openTag: '<style>' };
      parseRegion(region);
      return region;
    };

    const region = regionOf(SHEET);
    check(
      'a query written twice is counted twice',
      countAtRuleQuery(region, '@media (prefers-reduced-motion: reduce)') === 2,
      String(countAtRuleQuery(region, '@media (prefers-reduced-motion: reduce)'))
    );
    const n = renameAtRuleQuery(region, '@media (prefers-reduced-motion: reduce)', '@media (prefers-reduced-motion: no-preference)');
    const out = region.root.toString();
    check('both blocks are renamed in one pass', n === 2, `${n} renamed`);
    check(
      'including the one nested inside a rule',
      !/: reduce\)/.test(out),
      out
    );
    check('and the new condition is what got written', (out.match(/no-preference/g) || []).length === 2, out);
    check('the rules inside are untouched', /transition: none/.test(out) && /animation: none/.test(out), out);
    check('an unrelated query is left alone', /@container \(width > 40em\)/.test(out), out);
    check(
      "and so is everybody else's formatting",
      /\.card \{\n  color: red;\n\}/.test(out),
      JSON.stringify(out.slice(0, 40))
    );

    const spaced = regionOf('@media (width>=64rem){.a{color:red}}\n@MEDIA (width >= 64rem) { .b { color: blue } }\n');
    const m = renameAtRuleQuery(spaced, '@media (width >= 64rem)', '@media (width >= 48rem)');
    check('whitespace and case in the at-name do not hide a match', m === 2, `${m} renamed`);
    check('both come out with the new condition', (spaced.root.toString().match(/48rem/g) || []).length === 2, spaced.root.toString());

    const kind = regionOf('@media (width > 30em) { .a { color: red } }');
    renameAtRuleQuery(kind, '@media (width > 30em)', '@container card (width > 30em)');
    check(
      'and can be changed into a container query',
      /@container card \(width > 30em\)/.test(kind.root.toString()),
      kind.root.toString()
    );

    const miss = regionOf('@media (width > 30em) { .a { color: red } }');
    check('a query that is not there renames nothing', renameAtRuleQuery(miss, '@media print', '@media screen') === 0);
    check('and the file is left exactly as it was', miss.root.toString() === '@media (width > 30em) { .a { color: red } }', miss.root.toString());

    check('a query has to start with @', splitQuery('width < 40em') === null);
    check('and is split into the parts postcss holds', JSON.stringify(splitQuery('@media (width < 40em)')) === '{"name":"media","params":"(width < 40em)"}', JSON.stringify(splitQuery('@media (width < 40em)')));
  });

  test('where each query sits in the list', () => {
    const keys = ['', '@media (prefers-contrast: more)', '@container (width > 40em)', '@media (width > 90em)'];
    const styled = new Set(keys.slice(1));
    const own = new Set(['@container (width > 40em)', '@media (width > 90em)']);
    const labels = buildStyleContexts(keys, null, null, styled, own).map((c) => c.label);
    const idx = (re: RegExp) => labels.findIndex((l) => re.test(l));
    check('Base leads the list', labels[0] === 'Base', labels.join(' | '));
    check(
      "the component's own queries come first",
      idx(/width > 40em/) < idx(/prefers-contrast/) && idx(/width > 90em/) < idx(/prefers-contrast/),
      labels.join(' | ')
    );
    check(
      'and among its own, the order the file has them is kept',
      idx(/width > 40em/) < idx(/width > 90em/),
      labels.join(' | ')
    );
    const plain = buildStyleContexts(keys, null, null, styled, new Set()).map((c) => c.label);
    check('with no component queries at all, order is left alone', plain.join('|') === ['Base', '@media (prefers-contrast: more)', '@container (width > 40em)', '@media (width > 90em)'].join('|'), plain.join(' | '));
  });

  test('the dropdown, and editing one', async () => {
    const FILE = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 };
    const OTHER = { rel: 'src/styles/late.css', name: 'late.css', path: '/p/src/styles/late.css', size: 10 };
    const LATE = '@container (width > 90em) {\n  .plain { color: green }\n}\n';
    let onDisk = SHEET;
    const writes: string[] = [];
    (window as any).avb = {
      listStyleFiles: async () => ({ files: [FILE, OTHER] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async (filePath: string) => ({ css: filePath === OTHER.path ? LATE : onDisk }),
      writeStyleFile: async ({ css }: { css: string }) => { writes.push(css); onDisk = css; return { ok: true }; },
    };

    setHost({
      projectPath: '/p',
      nodes: [{ id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'plain' } } }],
      selectedId: 'n1',
      files: [FILE, OTHER],
      astroFiles: [],
      renderedClasses: ['plain'],
      pathOf: () => '0.1',
    } as any);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    await act(async () => { reactRoot.render(React.createElement(EmbedEditor)); });
    await wait(700);

    const openList = async () => {
      const trigger = [...host.querySelectorAll('button')].find((b) => /Base/.test(b.textContent || ''));
      await act(async () => { trigger?.click(); });
      await wait(120);
    };
    const rows = () => [...document.querySelectorAll('.u-select-option')];
    const rowText = () => rows().map((o) => (o.textContent || '').trim());

    await openList();
    const options = rowText();
    const has = (re: RegExp) => options.some((o) => re.test(o));
    check('the dropdown opens', options.length > 0, `${options.length} options`);
    check('Base is offered', has(/^Base/), options.join(' | '));
    check(
      "a query the file uses is offered, though this element has nothing in it",
      has(/prefers-reduced-motion/),
      options.join(' | ')
    );
    check('and so is a container query', has(/width > 40em|container/), options.join(' | '));
    check('adding a new one is still offered', has(/Add query/i), options.join(' | '));
    check('a query from another stylesheet is offered as well', has(/width > 90em/), options.join(' | '));
    const rowAt = (re: RegExp) => options.findIndex((o) => re.test(o));
    check(
      "this file's queries come before another file's",
      rowAt(/width > 40em/) < rowAt(/width > 90em/) && rowAt(/prefers-reduced-motion/) < rowAt(/width > 90em/),
      options.join(' | ')
    );
    check('and Base still leads', rowAt(/^Base/) === 0, options.join(' | '));

    const rowFor = (re: RegExp) => rows().find((o) => re.test(o.textContent || ''));
    const pencil = (row: Element | undefined) => row?.querySelector('.u-select-action');
    check('Base has nothing to rename', !pencil(rowFor(/^\s*Base/)), 'Base offered an edit control');
    const motionRow = rowFor(/prefers-reduced-motion/);
    check('a query the file holds offers an edit control', !!pencil(motionRow), rowText().join(' | '));

    await act(async () => { pencil(motionRow)?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await wait(80);
    check('pressing it closes the list', rows().length === 0, `${rows().length} options still shown`);
    check(
      'and does not switch the panel into that query',
      /Base/.test(host.querySelector('.embed-editor_context-select')?.textContent || ''),
      host.querySelector('.embed-editor_context-select')?.textContent || ''
    );

    const field = host.querySelector('[aria-label="Query"]') as HTMLInputElement | null;
    check('a field opens holding the query', field?.value === '@media (prefers-reduced-motion: reduce)', field?.value);
    const suggested = () => [...host.querySelectorAll('.embed-editor_suggest-item')].map((b) => (b.textContent || '').trim());
    check(
      'with the whole query typed, the list still offers the others',
      suggested().length > 3,
      suggested().join(' | ')
    );
    check(
      "including the file's other query",
      suggested().some((s) => /width > 40em/.test(s)),
      suggested().join(' | ')
    );
    check(
      'and common ones it does not use yet',
      suggested().some((s) => /prefers-color-scheme/.test(s)),
      suggested().join(' | ')
    );
    const at = (re: RegExp) => suggested().findIndex((s) => re.test(s));
    check(
      'a container query outranks a preference query',
      at(/width > 40em/) < at(/prefers-reduced-motion/),
      suggested().join(' | ')
    );
    check(
      'and a width query outranks hover',
      at(/min-width|width [<>]/) < at(/hover: hover/),
      suggested().join(' | ')
    );
    check(
      "the file's own queries still come before the suggested ones",
      at(/width > 40em/) < at(/width < 50em/),
      suggested().join(' | ')
    );
    check(
      'saying how much a rename touches',
      /2 blocks/.test(host.querySelector('.embed-editor_add-query-count')?.textContent || ''),
      host.querySelector('.embed-editor_add-query-count')?.textContent || ''
    );

    const setValue = (el: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    await act(async () => {
      setValue(field!, '@media (prefers-reduced-motion: no-preference) and (width > 20em)');
    });
    await wait(40);
    const rename = [...host.querySelectorAll('button')].find((b) => /^Rename$/.test((b.textContent || '').trim()));
    check('the rename button is there', !!rename, host.textContent?.slice(0, 200));
    await act(async () => { rename?.click(); });
    await wait(400);

    check('the file is written once', writes.length === 1, `${writes.length} writes`);
    const written = writes[writes.length - 1] || '';
    check(
      'every block that spelled the old query now spells the new one',
      (written.match(/no-preference\) and \(width > 20em\)/g) || []).length === 2,
      written
    );
    check('and none of them still says the old one', !/: reduce\)/.test(written), written);
    check('the rules inside came through unchanged', /transition: none/.test(written) && /animation: none/.test(written), written);
    check('the other query is left alone', /@container \(width > 40em\)/.test(written), written);

    await act(async () => { reactRoot.unmount(); });
    host.remove();
  }, 15000);
});
