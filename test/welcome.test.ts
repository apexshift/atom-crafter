// The start screen's project cards.
// Ported from test/welcome.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import WelcomeScreen from '../src/panels/WelcomeScreen.jsx';
const settle = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function bridge(): Record<string, unknown> {
  const a: unknown = window.bridge;
  if (typeof a !== 'object') throw new Error('no bridge');
  if (a === null) throw new Error('null bridge');
  return a as Record<string, unknown>;
}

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
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => null,
    });
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});

    vi.stubGlobal('bridge', {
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
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
  });

  afterAll(async () => {
    await act(async () => { reactRoot.unmount(); await settle(10); });
    container.remove();
    vi.unstubAllGlobals();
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
    expect(all('.recent-card').length === 4, ['every recent project gets a card', `${all('.recent-card').length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('actions read in order', () => {
    const actions = all('.actions button').map((b) => b.textContent?.trim());
    expect(actions.join(' | ') === 'Open Project… | Start from Lumos… | WordPress Headless… | Empty Astro project…', ['the actions read in that order', actions.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.actions button')[0].classList.contains('primary'), ['with projects to return to, opening one leads', all('.actions button').map((b) => b.className).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.actions button')[2].classList.contains('quiet'), 'and WordPress Headless is the quiet third').toBe(true);
  });

  test('nothing announces a stale picture', () => {
    expect(!/out of date/i.test(container.textContent ?? ''), ['nothing tells the user a picture is old', container.textContent ?? ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.recent-refresh').length === 0, 'and nothing offers to fix it').toBe(true);
  });

  test('refresh queue: stale first, one at a time', async () => {
    expect(asked[0] === '/p/stale', ['the first stale project is being re-rendered', JSON.stringify(asked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(maxInFlight === 1, ['one at a time', `${maxInFlight} at once`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!asked.includes('/p/fresh'), 'a card that is up to date is left alone').toBe(true);

    await act(async () => { release?.(); await settle(30); });
    expect(asked[1] === '/p/never', ['then the one with no picture at all', JSON.stringify(asked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { release?.(); await settle(30); });
    expect(!asked.includes('/p/nodeps'), ['a project with no dependencies is never asked for', JSON.stringify(asked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(asked.length === 2, ['so the queue ends', JSON.stringify(asked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(toasts.length === 0, ['quietly', JSON.stringify(toasts)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('Start from Lumos — folder picker then wizard', async () => {
    let folderAsked = false;
    bridge().parentDialog = async () => {
      folderAsked = true;
      return { canceled: false, parentPath: '/tmp/sites' };
    };
    bridge().onCreateLog = () => () => {};

    await act(async () => { all('.actions button')[1].dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(40); });
    expect(folderAsked, 'choosing it asks where the site should go').toBe(true);
    const wizard = document.querySelector('.new-project-modal');
    expect(!!wizard, ['and then asks what it is called', 'no wizard appeared after the folder was chosen'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/Start from Lumos/.test(wizard?.textContent || ''), ['naming it Lumos', wizard?.textContent?.slice(0, 80)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!wizard?.querySelector('input') && /\/tmp\/sites\/my-site/.test(wizard?.textContent || ''), ['with a name to edit and where it will land', wizard?.textContent?.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { wizard?.querySelector<HTMLElement>('.modal-footer .ghost')?.click(); await settle(20); });
    expect(!document.querySelector('.new-project-modal'), 'cancelling closes it').toBe(true);

    bridge().parentDialog = async () => ({ canceled: true });
    await act(async () => { all('.actions button')[1].dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(30); });
    expect(!document.querySelector('.new-project-modal'), 'and cancelling the folder shows nothing').toBe(true);
  });

  test('with no projects, starting from Lumos leads', async () => {
    bridge().listRecents = async () => [];
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, { onOpen: () => {}, setBusy: () => {}, showToast: () => {} }));
      await settle(40);
    });
    const buttons = all('.actions button');
    expect(buttons[1]?.classList.contains('primary'), ['with no projects, starting from Lumos leads', buttons.map((b) => b.className).join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!buttons[0]?.classList.contains('primary'), 'and opening one does not').toBe(true);
  });

  test('nothing carries on after the screen closes', async () => {
    const stopped: string[] = [];
    bridge().refreshThumb = async (projectPath: string) => {
      stopped.push(projectPath);
      return { ok: true, thumb: PIXEL, stale: false };
    };
    await act(async () => { reactRoot.unmount(); await settle(40); });
    expect(stopped.length === 0, ['nothing carries on after the screen closes', JSON.stringify(stopped)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
