// The selector well while it is still filling.
// Ported from test/selector-well.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { vi } from 'vitest';
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx';
import { SelectorPicker } from '../../electron-renderer/features/style-panel/SelectorPicker.tsx';
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts';
import { setCanvasFrame } from '../../electron-renderer/app/canvas/canvasQuery.js';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (C == null) throw new Error('expected component'); if (typeof C !== 'function' && typeof C !== 'object') throw new Error('expected component'); return C as LooseComponent; }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
          React.createElement(asLoose(SelectorPicker), {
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
    expect(spinner() != null, 'an empty well says it is still counting').toBe(true);
    expect(/finding/i.test(spinner()?.textContent || ''), ['and says so in words, for a screen reader', spinner()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chips() === 0, ['with no chips beside it', `${chips()} chips`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await show({ loading: true, selectors: CHIPS });
    expect(spinner() == null && chips() === 2, ['chips that have arrived show without a spinner', `${chips()} chips`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await show({ loading: false, selectors: [] });
    expect(spinner() == null && chips() === 0, 'a finished scan with no selectors shows an empty well').toBe(true);

    await show({ loading: false, selectors: CHIPS });
    expect(spinner() == null && chips() === 2, ['and a finished one with selectors shows them', `${chips()} chips`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await show({ loading: false, selectors: [{ key: 'g', text: ':focus-visible' }] });
    expect(spinner() == null && chips() === 0, ['a folded-away global leaves the well quiet', `${chips()} chips`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => reactRoot.unmount());
    host.remove();

    const READ_MS = 250;
    const SHEET = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 };
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: () =>
        new Promise((r) => setTimeout(() => r({ css: 'section { margin: 0 } .card { color: red }' }), READ_MS)),
    });

    const NODES: HostNode[] = [
      { id: 'n1', kind: 'element', name: 'section', props: {} },
      { id: 'n2', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } } },
    ];
    useStyleStore.getState().setHostData({
      projectPath: '/p',
      nodes: NODES,
      selectedId: 'n1',
      files: [],
      astroFiles: [],
      renderedClasses: [],
    });
    useStyleStore.getState().setHostCallbacks({ pathOf: () => '0.1' });

    const panel = document.createElement('div');
    document.body.appendChild(panel);
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
    const panelRoot = createRoot(panel);
    panelRoot.render(React.createElement(EmbedEditor));
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const panelChips = () => [...panel.querySelectorAll('.embed-editor_selector-chip')];
    const panelSpinner = () => panel.querySelector('.embed-editor_selector-loading');

    const chipNames = () => panelChips().map((chip) => chip.textContent?.replace(/\s+/g, ' ').trim());
    await wait(200);
    expect(panel.querySelector('.embed-editor_selector-well') != null, 'the panel mounts').toBe(true);
    expect(chipNames()[0] === 'element', ['the element chip is up before any stylesheet', chipNames().join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chipNames().includes('section'), 'and the tag chip follows it').toBe(true);
    expect(panelSpinner() == null, 'and does not pretend to be waiting').toBe(true);

    useStyleStore.getState().setHostData({ files: [SHEET] });
    await wait(60);
    expect(chipNames()[0] === 'element', ['the element chip stays while the file is read', chipNames().join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(panelSpinner() == null, 'the empty-well spinner stays hidden because that chip is already the answer').toBe(true);

    await wait(READ_MS + 400);
    expect(chipNames().includes('section'), ['the rule in the late stylesheet reaches the well', chipNames().join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(panelSpinner() == null, 'and the spinner goes with it').toBe(true);

    const fakeFrame: Pick<Window, 'postMessage'> = { postMessage() {} };
    setCanvasFrame(fakeFrame);
    useStyleStore.getState().setHostData({ selectedId: 'n2' });
    await wait(120);
    expect(chipNames()[0] === 'element', ['picking another element keeps its element chip', chipNames().join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(panelSpinner() == null, 'switching elements does not show the empty-well spinner over that chip').toBe(true);

    await wait(2000);
    expect(chipNames().includes('.card'), ['the well fills once the answer (or its absence) lands', chipNames().join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(panelSpinner() == null, 'and stops spinning').toBe(true);

    {
      const css = fs.readFileSync(
        path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'style-panel', 'embed-editor.css'),
        'utf8'
      );
      const chipHeight = /--embed-editor_chip-h:/.test(css);
      expect(chipHeight, 'a chip row has one stated height').toBe(true);
      const loading = css.slice(css.indexOf('.embed-editor_selector-loading {'));
      expect(/min-height:\s*var\(\s*--embed-editor_chip-h\s*\)/.test(loading.slice(0, loading.indexOf('}'))), ['the spinner row is exactly that tall', loading.slice(0, loading.indexOf('}'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const src = fs.readFileSync(
        path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'style-panel', 'SelectorPicker.tsx'),
        'utf8'
      );
      const check_ = src.slice(src.indexOf('embed-editor_globals-check'));
      expect(!/\{globals\.length \? \(/.test(src), ['the globals checkbox is not conditional on having any', 'it still renders only when there are globals'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/disabled=\{busy \|\| !globals\.length\}/.test(check_), 'it disables itself instead when there are none').toBe(true);
    }

    panelRoot.unmount();
    panel.remove();
    vi.unstubAllGlobals();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  }, 15000);
});
