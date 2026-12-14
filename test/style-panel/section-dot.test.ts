// A section header says what is inside it.
// Ported from test/section-dot.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { afterEach, vi } from 'vitest';
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('section-dot — orange vs blue, right edge, closed only', () => {
  afterEach(() => vi.unstubAllGlobals());
  test('a collapsed section carries a dot for what is inside it', async () => {
    const CSS = `
    div { align-self: center }
    .card { order: 3 }
    .plain { color: red }
  `;
    const SHEET = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 };
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [SHEET] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async () => ({ css: CSS }),
    });

    const NODES = [
      { id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } } },
      { id: 'n2', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'plain' } } },
    ];

    const panel = document.createElement('div');
    document.body.appendChild(panel);
    const root = createRoot(panel);

    const select = async (id: string) => {
      useStyleStore.getState().setHostData({ projectPath: '/p', nodes: NODES, selectedId: id, files: [SHEET], astroFiles: [], renderedClasses: [] });
      useStyleStore.getState().setHostCallbacks({ pathOf: () => '0.1' });
      await act(async () => {
        root.render(React.createElement(EmbedEditor));
        await wait(400);
      });
    };

    const sectionNamed = (label: string) =>
      [...panel.querySelectorAll('.section-block')].find(
        (b) => b.querySelector('.section-block-title')?.textContent?.trim() === label
      );
    const collapsed = (label: string) => !!sectionNamed(label)?.classList.contains('is-collapsed');
    const dotOf = (label: string) => {
      const dot = sectionNamed(label)?.querySelector('.section-block-dot');
      if (!dot) return 'none';
      return dot.classList.contains('is-own') ? 'blue' : 'orange';
    };

    await select('n1');
    const cardChip = [...panel.querySelectorAll<HTMLButtonElement>('.embed-editor_selector-chip')].find((el) => el.textContent === '.card');
    await act(async () => {
      cardChip?.click();
      await wait(120);
    });
    expect(!!sectionNamed('Flex/Grid Child'), ['the panel mounts with its sections', [...panel.querySelectorAll('.section-block-title')].map((t) => t.textContent).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(collapsed('Flex/Grid Child'), ['and Flex/Grid Child starts collapsed', 'it is open, so the collapsed case is not being tested'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(dotOf('Flex/Grid Child') === 'blue', ['a section your own selector styles is blue', dotOf('Flex/Grid Child')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const toggle = sectionNamed('Flex/Grid Child')!.querySelector('.section-block-toggle')!;
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(120);
    });
    expect(!collapsed('Flex/Grid Child'), 'and the section really opens').toBe(true);
    expect(dotOf('Flex/Grid Child') === 'none', ['opening it puts the dot away', dotOf('Flex/Grid Child')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(120);
    });
    expect(dotOf('Flex/Grid Child') === 'blue', ['closing it brings the dot back', dotOf('Flex/Grid Child')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const header = sectionNamed('Flex/Grid Child')!.querySelector('.section-block-header')!;
    const kids = [...header.children];
    const dotAt = kids.findIndex((el) => el.classList.contains('section-block-dot'));
    const chevronAt = kids.findIndex((el) => el.classList.contains('section-block-chevron-btn'));
    const titleAt = kids.findIndex((el) => el.classList.contains('section-block-toggle'));
    expect(dotAt > titleAt, ['the dot sits after the label', `dot ${dotAt}, label ${titleAt}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chevronAt === dotAt + 1, ['and immediately before the chevron', `dot ${dotAt}, chevron ${chevronAt}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await select('n2');
    expect(dotOf('Flex/Grid Child') === 'orange', ['a section styled only from elsewhere is orange', dotOf('Flex/Grid Child')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const openIt = sectionNamed('Flex/Grid Child')!.querySelector('.section-block-toggle')!;
    await act(async () => {
      openIt.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(150);
    });
    const body = sectionNamed('Flex/Grid Child')?.textContent ?? '';
    expect(body.length > 'Flex/Grid Child'.length, ['because the section is not empty for it', body.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => {
      openIt.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(120);
    });

    const empties = ['Backgrounds', 'Effects', 'Borders'];
    expect(empties.every((l) => !!sectionNamed(l)), ['the empty sections are on screen to be checked', [...panel.querySelectorAll('.section-block-title')].map((t) => t.textContent!.trim()).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const bare = empties.map((l) => [l, dotOf(l)]).filter(([, d]) => d !== 'none');
    expect(bare.length === 0, ['a section nothing styles has no dot', JSON.stringify(bare)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { root.unmount(); });
    panel.remove();
  });
});
