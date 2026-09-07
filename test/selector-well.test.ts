// The selector well while it is still filling.
// Ported from test/selector-well.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import EmbedEditor, { SelectorPicker } from '../src/style-panel/EmbedEditor.tsx';
import { setHost } from '../src/style-panel/lib/host.ts';
import { setCanvasFrame } from '../src/canvasQuery.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('selector-well — spinner while the scan is running', () => {
  test('the well markup, cold open, late stylesheets, next element', async () => {
    const CHIPS = [
      { key: 'a', text: 'html.theme-dark' },
      { key: 'b', text: '.theme-dark' },
    ];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    const show = async (props: Record<string, unknown> = {}) =>
      act(async () => {
        reactRoot.render(
          React.createElement(SelectorPicker as any, {
            selectors: [],
            suggestions: [],
            activeSelector: '',
            activePicked: false,
            busy: false,
            loading: false,
            onSelect: () => {},
            onDeselect: () => {},
            onAdd: () => {},
            ...props,
          })
        );
      });
    const spinner = () => document.querySelector('.embed-editor_selector-loading');
    const chips = () => document.querySelectorAll('.embed-editor_selector-chip').length;

    await show({ loading: true });
    check('an empty well says it is still counting', spinner() != null);
    check('and says so in words, for a screen reader', /finding/i.test(spinner()?.textContent || ''), spinner()?.textContent ?? undefined);
    check('with no chips beside it', chips() === 0, `${chips()} chips`);

    await show({ loading: true, selectors: CHIPS });
    check('chips that have arrived show without a spinner', spinner() == null && chips() === 2, `${chips()} chips`);

    await show({ loading: false, selectors: [] });
    check('a finished scan with no selectors shows an empty well', spinner() == null && chips() === 0);

    await show({ loading: false, selectors: CHIPS });
    check('and a finished one with selectors shows them', spinner() == null && chips() === 2, `${chips()} chips`);

    await show({ loading: false, selectors: [{ key: 'g', text: ':focus-visible' }] });
    check('a folded-away global leaves the well quiet', spinner() == null && chips() === 0, `${chips()} chips`);

    await act(async () => reactRoot.unmount());
    host.remove();

    const READ_MS = 250;
    const SHEET = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 };
    (window as any).avb = {
      listStyleFiles: async () => ({ files: [] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: () =>
        new Promise((r) => setTimeout(() => r({ css: 'section { margin: 0 } .card { color: red }' }), READ_MS)),
    };

    const NODES = [
      { id: 'n1', kind: 'element', name: 'section', props: {} },
      { id: 'n2', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } } },
    ];
    setHost({
      projectPath: '/p',
      nodes: NODES,
      selectedId: 'n1',
      files: [],
      astroFiles: [],
      renderedClasses: [],
      pathOf: () => '0.1',
    });

    const panel = document.createElement('div');
    document.body.appendChild(panel);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
    const panelRoot = createRoot(panel);
    panelRoot.render(React.createElement(EmbedEditor));
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const panelChips = () => [...panel.querySelectorAll('.embed-editor_selector-chip')];
    const panelSpinner = () => panel.querySelector('.embed-editor_selector-loading');

    await wait(200);
    check('the panel mounts', panel.querySelector('.embed-editor_selector-well') != null);
    check('a project with no stylesheets to read settles empty', panelChips().length === 0, `${panelChips().length} chips`);
    check('and does not pretend to be waiting', panelSpinner() == null);

    setHost({ files: [SHEET] });
    await wait(60);
    check('the well waits on stylesheets it has just been offered', panelSpinner() != null);
    check('with nothing in it yet', panelChips().length === 0, `${panelChips().length} chips`);

    await wait(READ_MS + 400);
    check('the rule in the late stylesheet reaches the well', panelChips().length === 1, panelChips().map((c) => c.textContent).join(','));
    check('as the selector that stylesheet holds', panelChips()[0]?.textContent === 'section', panelChips()[0]?.textContent ?? undefined);
    check('and the spinner goes with it', panelSpinner() == null);

    setCanvasFrame({ postMessage() {} });
    setHost({ selectedId: 'n2' });
    await wait(120);
    check('picking another element empties the well', panelChips().length === 0, `${panelChips().length} chips`);
    check('and it spins while the canvas is asked', panelSpinner() != null);

    await wait(2000);
    check('the well fills once the answer (or its absence) lands', panelChips().length === 1, panelChips().map((c) => c.textContent).join(','));
    check('and stops spinning', panelSpinner() == null);

    {
      const css = fs.readFileSync(
        path.join(__dirname, '..', 'src', 'style-panel', 'embed-editor.css'),
        'utf8'
      );
      const chipHeight = /--embed-editor_chip-h:/.test(css);
      check('a chip row has one stated height', chipHeight);
      const loading = css.slice(css.indexOf('.embed-editor_selector-loading {'));
      check(
        'the spinner row is exactly that tall',
        /min-height: var\(--embed-editor_chip-h\)/.test(loading.slice(0, loading.indexOf('}'))),
        loading.slice(0, loading.indexOf('}'))
      );
      const src = fs.readFileSync(
        path.join(__dirname, '..', 'src', 'style-panel', 'EmbedEditor.tsx'),
        'utf8'
      );
      const check_ = src.slice(src.indexOf('embed-editor_globals-check'));
      check(
        'the globals checkbox is not conditional on having any',
        !/\{globals\.length \? \(/.test(src),
        'it still renders only when there are globals'
      );
      check(
        'it disables itself instead when there are none',
        /disabled=\{busy \|\| !globals\.length\}/.test(check_)
      );
    }

    panelRoot.unmount();
    panel.remove();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  }, 15000);
});
