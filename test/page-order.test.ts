// Where a site's front door sits in the list.
// Ported from test/page-order.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { comparePageNames, leadsFolders, pageRank } from '../src/pageOrder.js';
import PagesPanel from '../src/panels/PagesPanel.jsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('page-order — the front door is not filed under the furniture', () => {
  test('the rule', () => {
    check('the folder’s own page leads', leadsFolders('index.astro') === true);
    check('however it is spelled', leadsFolders('index') === true && leadsFolders('Index.astro') === true);
    check('an .mdx one too', leadsFolders('index.mdx') === true);
    check('a page merely starting with the word does not', leadsFolders('index-old.astro') === false);
    check('nor does anything else', leadsFolders('about.astro') === false && leadsFolders('404.astro') === false);
    check(
      'and among pages it still sorts first',
      ['story.astro', 'index.astro', '404.astro'].sort(comparePageNames)[0] === 'index.astro'
    );
    check('with the numbered ones last', ['story.astro', '404.astro'].sort(comparePageNames)[1] === '404.astro');
    check('naturally, not asciibetically', ['page-10.astro', 'page-2.astro'].sort(comparePageNames)[0] === 'page-2.astro');
    check('the rank is what says so', pageRank('index.astro') === 0 && pageRank('about.astro') === 1);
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
        React.createElement(PagesPanel as any, {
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
    check('the site’s own page is the first thing in the list', order[0] === 'index', order.join(' · '));
    check('above every folder', order.indexOf('index') < order.indexOf('about/'), order.join(' · '));
    check('the folders are still together, in order', order.indexOf('about/') < order.indexOf('care/'), order.join(' · '));
    check('and the other root pages are still below them', order.indexOf('branding') > order.indexOf('care/'), order.join(' · '));
    check('a numbered page is still last', order[order.length - 1] === '404', order.join(' · '));
    check('nothing was lost on the way', order.length === 9, order.join(' · '));

    const inFolder = order.slice(order.indexOf('about/') + 1, order.indexOf('care/'));
    check('a folder’s own page leads what is inside it', inFolder[0] === 'index', order.join(' · '));
    check('with the rest of the folder after it', inFolder.join() === 'index,beliefs,story', inFolder.join());

    await act(async () => {
      [...container.querySelectorAll('.list-item.folder')]
        .find((el) => el.textContent?.includes('about'))
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const closed = listed();
    check('closing the folder puts its own page away too', closed.filter((r) => r === 'index').length === 1, closed.join(' · '));
    check('and the site’s page is still at the top', closed[0] === 'index' && closed[1] === 'about/', closed.join(' · '));

    await act(async () => { root.unmount(); });
    container.remove();
  });
});
