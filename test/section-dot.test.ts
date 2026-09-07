// A section header says what is inside it.
// Ported from test/section-dot.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import EmbedEditor from '../src/style-panel/EmbedEditor.tsx';
import { setHost } from '../src/style-panel/lib/host.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('section-dot — orange vs blue, right edge, closed only', () => {
  test('a collapsed section carries a dot for what is inside it', async () => {
    const CSS = `
    div { align-self: center }
    .card { order: 3 }
    .plain { color: red }
  `;
    const SHEET = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 };
    (window as any).avb = {
      listStyleFiles: async () => ({ files: [SHEET] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async () => ({ css: CSS }),
    };

    const NODES = [
      { id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } } },
      { id: 'n2', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'plain' } } },
    ];

    const panel = document.createElement('div');
    document.body.appendChild(panel);
    const root = createRoot(panel);

    const select = async (id: string) => {
      setHost({ projectPath: '/p', nodes: NODES, selectedId: id, files: [SHEET], astroFiles: [], renderedClasses: [], pathOf: () => '0.1' });
      await act(async () => {
        root.render(React.createElement(EmbedEditor));
        await wait(400);
      });
    };

    const sectionNamed = (label: string) =>
      [...panel.querySelectorAll('.embed-editor_section-block')].find(
        (b) => b.querySelector('.embed-editor_section-title')?.textContent?.trim() === label
      );
    const collapsed = (label: string) => !!sectionNamed(label)?.classList.contains('is-collapsed');
    const dotOf = (label: string) => {
      const dot = sectionNamed(label)?.querySelector('.embed-editor_section-dot');
      if (!dot) return 'none';
      return dot.classList.contains('is-own') ? 'blue' : 'orange';
    };

    await select('n1');
    check('the panel mounts with its sections', !!sectionNamed('Flex/Grid Child'), [...panel.querySelectorAll('.embed-editor_section-title')].map((t) => t.textContent).join(' | '));
    check('and Flex/Grid Child starts collapsed', collapsed('Flex/Grid Child'), 'it is open, so the collapsed case is not being tested');

    check('a section your own selector styles is blue', dotOf('Flex/Grid Child') === 'blue', dotOf('Flex/Grid Child'));

    const toggle = sectionNamed('Flex/Grid Child')!.querySelector('.embed-editor_section-toggle')!;
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(120);
    });
    check('and the section really opens', !collapsed('Flex/Grid Child'));
    check('opening it puts the dot away', dotOf('Flex/Grid Child') === 'none', dotOf('Flex/Grid Child'));
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(120);
    });
    check('closing it brings the dot back', dotOf('Flex/Grid Child') === 'blue', dotOf('Flex/Grid Child'));

    const header = sectionNamed('Flex/Grid Child')!.querySelector('.embed-editor_section-header')!;
    const kids = [...header.children];
    const dotAt = kids.findIndex((el) => el.classList.contains('embed-editor_section-dot'));
    const chevronAt = kids.findIndex((el) => el.classList.contains('embed-editor_section-chevron-btn'));
    const titleAt = kids.findIndex((el) => el.classList.contains('embed-editor_section-toggle'));
    check('the dot sits after the label', dotAt > titleAt, `dot ${dotAt}, label ${titleAt}`);
    check('and immediately before the chevron', chevronAt === dotAt + 1, `dot ${dotAt}, chevron ${chevronAt}`);

    await select('n2');
    check('a section styled only from elsewhere is orange', dotOf('Flex/Grid Child') === 'orange', dotOf('Flex/Grid Child'));
    const openIt = sectionNamed('Flex/Grid Child')!.querySelector('.embed-editor_section-toggle')!;
    await act(async () => {
      openIt.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(150);
    });
    const body = sectionNamed('Flex/Grid Child')?.textContent ?? '';
    check('because the section is not empty for it', body.length > 'Flex/Grid Child'.length, body.slice(0, 120));
    await act(async () => {
      openIt.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await wait(120);
    });

    const empties = ['Backgrounds', 'Effects', 'Borders'];
    check(
      'the empty sections are on screen to be checked',
      empties.every((l) => !!sectionNamed(l)),
      [...panel.querySelectorAll('.embed-editor_section-title')].map((t) => t.textContent!.trim()).join(' | ')
    );
    const bare = empties.map((l) => [l, dotOf(l)]).filter(([, d]) => d !== 'none');
    check('a section nothing styles has no dot', bare.length === 0, JSON.stringify(bare));

    await act(async () => { root.unmount(); });
    panel.remove();
  });
});
