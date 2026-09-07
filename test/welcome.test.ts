// The start screen's project cards.
// Ported from test/welcome.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import WelcomeScreen from '../src/panels/WelcomeScreen.jsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const settle = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('welcome — project cards and refresh queue', () => {
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  const asked: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  let release: (() => void) | null = null;
  const toasts: string[] = [];

  const recents = [
    { path: '/p/fresh', name: 'fresh', thumb: PIXEL, stale: false, canRefresh: true },
    { path: '/p/stale', name: 'stale', thumb: PIXEL, stale: true, canRefresh: true },
    { path: '/p/never', name: 'never', thumb: null, stale: true, canRefresh: true },
    { path: '/p/nodeps', name: 'nodeps', thumb: null, stale: true, canRefresh: false },
  ];

  beforeAll(() => {
    (HTMLCanvasElement.prototype as any).getContext = () => null;
    (window as any).WebGLRenderingContext = function WebGLRenderingContext() {};

    (window as any).avb = {
      listRecents: async () => recents.map((r) => ({ ...r })),
      removeRecent: async () => ({ ok: true }),
      refreshThumb: async (projectPath: string) => {
        asked.push(projectPath);
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise<void>((resolve) => { release = () => { release = null; resolve(); }; });
        inFlight--;
        return { ok: true, thumb: PIXEL, stale: false };
      },
    };

    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); await settle(10); });
    container.remove();
    delete (window as any).avb;
    delete (window as any).WebGLRenderingContext;
  });

  const all = (selector: string) => [...container.querySelectorAll(selector)];

  const mount = async () =>
    act(async () => {
      reactRoot.render(
        React.createElement(WelcomeScreen, {
          onOpen: () => {},
          setBusy: () => {},
          showToast: (message: string) => toasts.push(message),
        })
      );
      await settle(30);
    });

  test('every recent project gets a card', async () => {
    await mount();
    check('every recent project gets a card', all('.recent-card').length === 4, `${all('.recent-card').length}`);
  });

  test('actions read in order', () => {
    const actions = all('.actions button').map((b) => b.textContent?.trim());
    check('the actions read in that order', actions.join(' | ') === 'Open Project… | Start from Lumos… | Empty Astro project…', actions.join(' | '));
    check('with projects to return to, opening one leads', all('.actions button')[0].classList.contains('primary'), all('.actions button').map((b) => b.className).join(' | '));
    check('and the blank one is the quiet third', all('.actions button')[2].classList.contains('quiet'));
  });

  test('nothing announces a stale picture', () => {
    check('nothing tells the user a picture is old', !/out of date/i.test(container.textContent ?? ''), container.textContent ?? '');
    check('and nothing offers to fix it', all('.recent-refresh').length === 0);
  });

  test('refresh queue: stale first, one at a time', async () => {
    check('the first stale project is being re-rendered', asked[0] === '/p/stale', JSON.stringify(asked));
    check('one at a time', maxInFlight === 1, `${maxInFlight} at once`);
    check('a card that is up to date is left alone', !asked.includes('/p/fresh'));

    await act(async () => { release?.(); await settle(30); });
    check('then the one with no picture at all', asked[1] === '/p/never', JSON.stringify(asked));

    await act(async () => { release?.(); await settle(30); });
    check('a project with no dependencies is never asked for', !asked.includes('/p/nodeps'), JSON.stringify(asked));
    check('so the queue ends', asked.length === 2, JSON.stringify(asked));
    check('quietly', toasts.length === 0, JSON.stringify(toasts));
  });

  test('Start from Lumos — folder picker then wizard', async () => {
    let folderAsked = false;
    (window as any).avb.parentDialog = async () => {
      folderAsked = true;
      return { canceled: false, parentPath: '/tmp/sites' };
    };
    (window as any).avb.onCreateLog = () => () => {};

    await act(async () => { all('.actions button')[1].dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(40); });
    check('choosing it asks where the site should go', folderAsked);
    const wizard = document.querySelector('.new-project-modal');
    check('and then asks what it is called', !!wizard, 'no wizard appeared after the folder was chosen');
    check('naming it Lumos', /Start from Lumos/.test(wizard?.textContent || ''), wizard?.textContent?.slice(0, 80));
    check('with a name to edit and where it will land', !!wizard?.querySelector('input') && /\/tmp\/sites\/my-site/.test(wizard?.textContent || ''), wizard?.textContent?.slice(0, 200));

    await act(async () => { (wizard?.querySelector('.modal-footer .ghost') as HTMLElement)?.click(); await settle(20); });
    check('cancelling closes it', !document.querySelector('.new-project-modal'));

    (window as any).avb.parentDialog = async () => ({ canceled: true });
    await act(async () => { all('.actions button')[1].dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(30); });
    check('and cancelling the folder shows nothing', !document.querySelector('.new-project-modal'));
  });

  test('with no projects, starting from Lumos leads', async () => {
    (window as any).avb.listRecents = async () => [];
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, { onOpen: () => {}, setBusy: () => {}, showToast: () => {} }));
      await settle(40);
    });
    const buttons = all('.actions button');
    check('with no projects, starting from Lumos leads', buttons[1]?.classList.contains('primary'), buttons.map((b) => b.className).join(' | '));
    check('and opening one does not', !buttons[0]?.classList.contains('primary'));
  });

  test('nothing carries on after the screen closes', async () => {
    const stopped: string[] = [];
    (window as any).avb.refreshThumb = async (projectPath: string) => {
      stopped.push(projectPath);
      return { ok: true, thumb: PIXEL, stale: false };
    };
    await act(async () => { reactRoot.unmount(); await settle(40); });
    check('nothing carries on after the screen closes', stopped.length === 0, JSON.stringify(stopped));
  });
});
