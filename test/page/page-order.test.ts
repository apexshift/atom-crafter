// Where a site's front door sits in the list.
// Ported from test/page-order.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { applyPageOrder, comparePageNames, leadsFolders, pageRank, splicePageOrder } from '../../electron-renderer/page/pageOrder.js';
import PagesPanel from '../../electron-renderer/features/pages/PagesPanel.jsx';
type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }
describe('page-order — the front door is not filed under the furniture', () => {
  test('the rule', () => {
    expect(leadsFolders('index.astro') === true, 'the folder’s own page leads').toBe(true);
    expect(leadsFolders('index') === true && leadsFolders('Index.astro') === true, 'however it is spelled').toBe(true);
    expect(leadsFolders('index.mdx') === true, 'an .mdx one too').toBe(true);
    expect(leadsFolders('index-old.astro') === false, 'a page merely starting with the word does not').toBe(true);
    expect(leadsFolders('about.astro') === false && leadsFolders('404.astro') === false, 'nor does anything else').toBe(true);
    expect(['story.astro', 'index.astro', '404.astro'].sort(comparePageNames)[0] === 'index.astro', 'and among pages it still sorts first').toBe(true);
    expect(['story.astro', '404.astro'].sort(comparePageNames)[1] === '404.astro', 'with the numbered ones last').toBe(true);
    expect(['page-10.astro', 'page-2.astro'].sort(comparePageNames)[0] === 'page-2.astro', 'naturally, not asciibetically').toBe(true);
    expect(pageRank('index.astro') === 0 && pageRank('about.astro') === 1, 'the rank is what says so').toBe(true);
  });

  test('a stored order overrides the index-first sort inside a folder', () => {
    const pages = [
      { name: 'about/story.astro' },
      { name: 'about/index.astro' },
      { name: 'about/404.astro' },
    ];
    expect(applyPageOrder(pages, []).map((p) => p.name)).toEqual([
      'about/index.astro',
      'about/story.astro',
      'about/404.astro',
    ]);
    expect(applyPageOrder(pages, ['about/404.astro', 'about/index.astro']).map((p) => p.name)).toEqual([
      'about/404.astro',
      'about/index.astro',
      'about/story.astro',
    ]);
    expect(splicePageOrder(
      ['about/story.astro', 'index.astro', 'about/index.astro'],
      ['about/index.astro', 'about/story.astro'],
    )).toEqual(['about/index.astro', 'about/story.astro', 'index.astro']);
  });

  test('the panel that draws it', async () => {
    const page = (name: string) => ({
      path: `/p/src/pages/${name}`,
      name,
      route: '/' + name.replace(/(index)?\.astro$/, ''),
    });
    const scan = {
      pages: [
        page('about/beliefs.astro'),
        page('about/index.astro'),
        page('about/story.astro'),
        page('care/baptism.astro'),
        page('index.astro'),
        page('branding.astro'),
        page('404.astro'),
      ],
      pageFolders: ['about', 'care'],
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(asLoose(PagesPanel), {
          scan,
          currentPage: null,
          injectedRoutes: [],
          onSelectRoute: () => {},
          onSelect: () => {},
          onCreate: () => {},
          onDelete: () => {},
          onRescan: () => {},
          onMovePage: () => {},
          onCreateFolder: () => {},
          onRenameFolder: () => {},
          onDeleteFolder: () => {},
        })
      );
      await new Promise((r) => setTimeout(r, 30));
    });

    const listed = () =>
      [...container.querySelectorAll('.list-item')]
        .filter((el) => !el.classList.contains('pages-injected-head'))
        .map((el) => {
          const label = el.querySelector('.label')?.textContent?.trim() || '';
          return el.classList.contains('folder') ? `${label}/` : label;
        })
        .filter(Boolean);

    const order = listed();
    expect(order[0] === 'index', ['the site’s own page is the first thing in the list', order.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(order.indexOf('index') < order.indexOf('about/'), ['above every folder', order.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(order.indexOf('about/') < order.indexOf('care/'), ['the folders are still together, in order', order.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(order.indexOf('branding') > order.indexOf('care/'), ['and the other root pages are still below them', order.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(order[order.length - 1] === '404', ['a numbered page is still last', order.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(order.length === 9, ['nothing was lost on the way', order.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const inFolder = order.slice(order.indexOf('about/') + 1, order.indexOf('care/'));
    expect(inFolder[0] === 'index', ['a folder’s own page leads what is inside it', order.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(inFolder.join() === 'index,beliefs,story', ['with the rest of the folder after it', inFolder.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      [...container.querySelectorAll('.list-item.folder')]
        .find((el) => el.textContent?.includes('about'))
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const closed = listed();
    expect(closed.filter((r) => r === 'index').length === 1, ['closing the folder puts its own page away too', closed.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(closed[0] === 'index' && closed[1] === 'about/', ['and the site’s page is still at the top', closed.join(' · ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { root.unmount(); });
    container.remove();
  });
});
