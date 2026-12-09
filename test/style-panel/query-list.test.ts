// The query dropdown: what it offers, and editing a query from it.
// Ported from test/query-list.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import { parseRegion, renameAtRuleQuery, countAtRuleQuery, splitQuery } from '../../electron-renderer/features/style-panel/lib/css.ts';
import type { StyleRegion } from '../../electron-renderer/features/style-panel/lib/types.ts';
import { breakpointDefsFrom, buildStyleContexts } from '../../electron-renderer/features/style-panel/lib/native-styles.ts';
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS);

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
    type RegionWithRoot = StyleRegion & { root: NonNullable<StyleRegion['root']> };
    function isRegionWithRoot(r: StyleRegion): r is RegionWithRoot { return r.root != null; }
    const regionOf = (css: string): RegionWithRoot => {
      const region: StyleRegion = { start: 0, end: css.length, css, root: null, openTag: '<style>' };
      parseRegion(region);
      if (!isRegionWithRoot(region)) throw new Error('parseRegion did not set root');
      return region;
    };

    const region = regionOf(SHEET);
    expect(countAtRuleQuery(region, '@media (prefers-reduced-motion: reduce)') === 2, ['a query written twice is counted twice', String(countAtRuleQuery(region, '@media (prefers-reduced-motion: reduce)'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const n = renameAtRuleQuery(region, '@media (prefers-reduced-motion: reduce)', '@media (prefers-reduced-motion: no-preference)');
    const out = region.root.toString();
    expect(n === 2, ['both blocks are renamed in one pass', `${n} renamed`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/: reduce\)/.test(out), ['including the one nested inside a rule', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((out.match(/no-preference/g) || []).length === 2, ['and the new condition is what got written', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/transition: none/.test(out) && /animation: none/.test(out), ['the rules inside are untouched', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/@container \(width > 40em\)/.test(out), ['an unrelated query is left alone', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/\.card \{\n  color: red;\n\}/.test(out), ["and so is everybody else's formatting", JSON.stringify(out.slice(0, 40))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const spaced = regionOf('@media (width>=64rem){.a{color:red}}\n@MEDIA (width >= 64rem) { .b { color: blue } }\n');
    const m = renameAtRuleQuery(spaced, '@media (width >= 64rem)', '@media (width >= 48rem)');
    expect(m === 2, ['whitespace and case in the at-name do not hide a match', `${m} renamed`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((spaced.root.toString().match(/48rem/g) || []).length === 2, ['both come out with the new condition', spaced.root.toString()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const kind = regionOf('@media (width > 30em) { .a { color: red } }');
    renameAtRuleQuery(kind, '@media (width > 30em)', '@container card (width > 30em)');
    expect(/@container card \(width > 30em\)/.test(kind.root.toString()), ['and can be changed into a container query', kind.root.toString()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const miss = regionOf('@media (width > 30em) { .a { color: red } }');
    expect(renameAtRuleQuery(miss, '@media print', '@media screen') === 0, 'a query that is not there renames nothing').toBe(true);
    expect(miss.root.toString() === '@media (width > 30em) { .a { color: red } }', ['and the file is left exactly as it was', miss.root.toString()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(splitQuery('width < 40em') === null, 'a query has to start with @').toBe(true);
    expect(JSON.stringify(splitQuery('@media (width < 40em)')) === '{"name":"media","params":"(width < 40em)"}', ['and is split into the parts postcss holds', JSON.stringify(splitQuery('@media (width < 40em)'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('where each query sits in the list', () => {
    const keys = ['', '@media (prefers-contrast: more)', '@container (width > 40em)', '@media (width > 90em)'];
    const styled = new Set(keys.slice(1));
    const own = new Set(['@container (width > 40em)', '@media (width > 90em)']);
    const labels = buildStyleContexts(DEFAULT_DEFS, keys, null, null, styled, own).map((c) => c.label);
    const idx = (re: RegExp) => labels.findIndex((l) => re.test(l));
    expect(labels[0] === 'Base', ['Base leads the list', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(idx(/width > 40em/) < idx(/prefers-contrast/) && idx(/width > 90em/) < idx(/prefers-contrast/), ["the component's own queries come first", labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(idx(/width > 40em/) < idx(/width > 90em/), ['and among its own, the order the file has them is kept', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const plain = buildStyleContexts(DEFAULT_DEFS, keys, null, null, styled, new Set()).map((c) => c.label);
    expect(plain.join('|') === ['Base', '@media (prefers-contrast: more)', '@container (width > 40em)', '@media (width > 90em)'].join('|'), ['with no component queries at all, order is left alone', plain.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the dropdown, and editing one', async () => {
    const FILE = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 };
    const OTHER = { rel: 'src/styles/late.css', name: 'late.css', path: '/p/src/styles/late.css', size: 10 };
    const LATE = '@container (width > 90em) {\n  .plain { color: green }\n}\n';
    let onDisk = SHEET;
    const writes: string[] = [];
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [FILE, OTHER] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async (filePath: string) => ({ css: filePath === OTHER.path ? LATE : onDisk }),
      writeStyleFile: async ({ css }: { css: string }) => { writes.push(css); onDisk = css; return { ok: true }; },
    });

    useStyleStore.getState().setHostData({
      projectPath: '/p',
      nodes: [{ id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'plain' } } }],
      selectedId: 'n1',
      files: [FILE, OTHER],
      astroFiles: [],
      renderedClasses: ['plain'],
    });
    useStyleStore.getState().setHostCallbacks({ pathOf: () => '0.1' });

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
    expect(options.length > 0, ['the dropdown opens', `${options.length} options`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(has(/^Base/), ['Base is offered', options.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(has(/prefers-reduced-motion/), ["a query the file uses is offered, though this element has nothing in it", options.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(has(/width > 40em|container/), ['and so is a container query', options.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(has(/Add query/i), ['adding a new one is still offered', options.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(has(/width > 90em/), ['a query from another stylesheet is offered as well', options.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const rowAt = (re: RegExp) => options.findIndex((o) => re.test(o));
    expect(rowAt(/width > 40em/) < rowAt(/width > 90em/) && rowAt(/prefers-reduced-motion/) < rowAt(/width > 90em/), ["this file's queries come before another file's", options.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowAt(/^Base/) === 0, ['and Base still leads', options.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const rowFor = (re: RegExp) => rows().find((o) => re.test(o.textContent || ''));
    const pencil = (row: Element | undefined) => row?.querySelector('.u-select-action');
    expect(!pencil(rowFor(/^\s*Base/)), ['Base has nothing to rename', 'Base offered an edit control'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const motionRow = rowFor(/prefers-reduced-motion/);
    expect(!!pencil(motionRow), ['a query the file holds offers an edit control', rowText().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { pencil(motionRow)?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await wait(80);
    expect(rows().length === 0, ['pressing it closes the list', `${rows().length} options still shown`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/Base/.test(host.querySelector('.embed-editor_context-select')?.textContent || ''), ['and does not switch the panel into that query', host.querySelector('.embed-editor_context-select')?.textContent || ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const field = host.querySelector<HTMLInputElement>('[aria-label="Query"]');
    expect(field?.value === '@media (prefers-reduced-motion: reduce)', ['a field opens holding the query', field?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const suggested = () => [...host.querySelectorAll('.embed-editor_suggest-item')].map((b) => (b.textContent || '').trim());
    expect(suggested().length > 3, ['with the whole query typed, the list still offers the others', suggested().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(suggested().some((s) => /width > 40em/.test(s)), ["including the file's other query", suggested().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(suggested().some((s) => /prefers-color-scheme/.test(s)), ['and common ones it does not use yet', suggested().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const at = (re: RegExp) => suggested().findIndex((s) => re.test(s));
    expect(at(/width > 40em/) < at(/prefers-reduced-motion/), ['a container query outranks a preference query', suggested().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at(/min-width|width [<>]/) < at(/hover: hover/), ['and a width query outranks hover', suggested().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at(/width > 40em/) < at(/width < 50em/), ["the file's own queries still come before the suggested ones", suggested().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/2 blocks/.test(host.querySelector('.embed-editor_add-query-count')?.textContent || ''), ['saying how much a rename touches', host.querySelector('.embed-editor_add-query-count')?.textContent || ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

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
    expect(!!rename, ['the rename button is there', host.textContent?.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { rename?.click(); });
    await wait(400);

    expect(writes.length === 1, ['the file is written once', `${writes.length} writes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const written = writes[writes.length - 1] || '';
    expect((written.match(/no-preference\) and \(width > 20em\)/g) || []).length === 2, ['every block that spelled the old query now spells the new one', written].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/: reduce\)/.test(written), ['and none of them still says the old one', written].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/transition: none/.test(written) && /animation: none/.test(written), ['the rules inside came through unchanged', written].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/@container \(width > 40em\)/.test(written), ['the other query is left alone', written].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { reactRoot.unmount(); });
    host.remove();
  }, 15000);
});
