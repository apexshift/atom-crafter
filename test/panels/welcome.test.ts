// The start screen's project cards.
// Ported from test/welcome.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import WelcomeScreen from '../../electron-renderer/app/welcome/WelcomeScreen.jsx';

const WpWizard = () => null;
import { atomDesignSystemBundle } from '../../electron-renderer/app/welcome/atomDesignSystemBundle.ts';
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
          WpWizard,
        })
      );
      await settle(30);
    });

  test('every recent project gets a card', async () => {
    await mount();
    expect(all('.recent-card').length === 4, ['every recent project gets a card', `${all('.recent-card').length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the Start face is Atom Design System', async () => {
    const open = container.querySelector('[data-split="open"] > button');
    const face = container.querySelector('[data-split="start"] > button');
    expect(open?.textContent?.trim()).toBe('Open Project…');
    expect(open?.classList.contains('primary')).toBe(false);
    expect(face?.textContent?.trim()).toBe('Atom Design System');
    expect(face?.classList.contains('primary')).toBe(true);
    expect(container.textContent ?? '').not.toContain('Tokens and type');

    await act(async () => {
      container.querySelector('[data-split="start"] .welcome-split-more')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    const items = [...container.querySelectorAll('[data-split="start"] .welcome-split-menu [role="menuitem"]')].map((b) => b.textContent?.trim());
    expect(items).toEqual(['Atom Design System', 'Start from Lumos', 'WordPress Headless', 'Empty Astro']);
    expect(container.querySelector('[data-split="start"] .welcome-split-menu [aria-current="true"]')?.textContent?.trim()).toBe('Atom Design System');
    await act(async () => {
      container.querySelector('[data-split="start"] .welcome-split-more')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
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

    await act(async () => {
      container.querySelector('[data-split="start"] .welcome-split-more')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    const lumos = [...container.querySelectorAll('.welcome-split-menu [role="menuitem"]')].find((b) => b.textContent?.trim() === 'Start from Lumos');
    await act(async () => { lumos?.dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(40); });
    expect(folderAsked, 'choosing it asks where the site should go').toBe(true);
    const wizard = document.querySelector('.new-project-modal');
    expect(!!wizard, ['and then asks what it is called', 'no wizard appeared after the folder was chosen'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/Start from Lumos/.test(wizard?.textContent || ''), ['naming it Lumos', wizard?.textContent?.slice(0, 80)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!wizard?.querySelector('input') && /\/tmp\/sites\/my-site/.test(wizard?.textContent || ''), ['with a name to edit and where it will land', wizard?.textContent?.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { wizard?.querySelector<HTMLElement>('.modal-footer .ghost')?.click(); await settle(20); });
    expect(!document.querySelector('.new-project-modal'), 'cancelling closes it').toBe(true);

    bridge().parentDialog = async () => ({ canceled: true });
    await act(async () => {
      container.querySelector('[data-split="start"] .welcome-split-more')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    const lumosAgain = [...container.querySelectorAll('.welcome-split-menu [role="menuitem"]')].find((b) => b.textContent?.trim() === 'Start from Lumos');
    await act(async () => { lumosAgain?.dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(30); });
    expect(!document.querySelector('.new-project-modal'), 'and cancelling the folder shows nothing').toBe(true);
  });

  test('the Start face creates an Atom Design System project', async () => {
    const created: { payload: { parentPath?: string; name?: string; settings?: unknown; css?: string } | null } = { payload: null };
    const opened: string[] = [];
    bridge().parentDialog = async () => ({ canceled: false, parentPath: '/tmp/sites' });
    bridge().onCreateLog = () => () => {};
    bridge().createAtomDesignSystem = async (payload: { parentPath?: string; name?: string; settings?: unknown; css?: string }) => {
      created.payload = payload;
      return { projectPath: '/tmp/sites/my-site' };
    };
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, {
        onOpen: (dir: string) => opened.push(dir),
        setBusy: () => {},
        showToast: () => {},
        WpWizard,
      }));
      await settle(30);
    });
    await act(async () => {
      container.querySelector('[data-split="start"] > button')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(30);
    });
    const wizard = document.querySelector('.new-project-modal');
    expect(wizard?.getAttribute('aria-label')).toBe('Atom Design System');
    await act(async () => {
      wizard?.querySelector<HTMLElement>('.modal-footer .primary')?.click();
      await settle(30);
    });
    const bundle = atomDesignSystemBundle();
    expect(created.payload?.parentPath).toBe('/tmp/sites');
    expect(created.payload?.name).toBe('my-site');
    expect(created.payload?.settings).toEqual(bundle.settings);
    expect(created.payload?.css).toBe(bundle.css);
    expect(opened).toEqual(['/tmp/sites/my-site']);
  });

  test('with no projects, starting a site leads', async () => {
    bridge().listRecents = async () => [];
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, { onOpen: () => {}, setBusy: () => {}, showToast: () => {}, WpWizard }));
      await settle(40);
    });
    const face = container.querySelector('[data-split="start"] > button');
    expect(face?.classList.contains('primary'), 'starting a site leads').toBe(true);
    expect(face?.textContent?.trim()).toBe('Atom Design System');
    expect(!container.querySelector('[data-split="open"] > button')?.classList.contains('primary'), 'and opening one does not').toBe(true);
  });

  test('Open Project… still opens a local folder', async () => {
    const opened: string[] = [];
    let asked = false;
    bridge().openProjectDialog = async () => {
      asked = true;
      return { canceled: false, projectPath: '/tmp/sites/local' };
    };
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, {
        onOpen: (dir: string) => opened.push(dir),
        setBusy: () => {},
        showToast: () => {},
        WpWizard,
      }));
      await settle(30);
    });
    await act(async () => {
      container.querySelector('[data-split="open"] > button')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(30);
    });
    expect(asked).toBe(true);
    expect(opened).toEqual(['/tmp/sites/local']);
  });

  test('Open from GitHub lists a repository and a pasted URL, then clones into the chosen folder', async () => {
    const opened: string[] = [];
    const cloned: { parentPath?: string; repo?: string }[] = [];
    bridge().listGithubRepos = async () => ({ ok: true, repos: [{ nameWithOwner: 'apexshift/atom-crafter' }] });
    bridge().parentDialog = async () => ({ canceled: false, parentPath: '/tmp/sites' });
    bridge().cloneGithub = async (payload: { parentPath?: string; repo?: string }) => {
      cloned.push(payload);
      return { projectPath: '/tmp/sites/atom-crafter' };
    };
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, {
        onOpen: (dir: string) => opened.push(dir),
        setBusy: () => {},
        showToast: () => {},
        WpWizard,
      }));
      await settle(30);
    });
    await act(async () => {
      container.querySelector('[data-split="open"] .welcome-split-more')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    const item = [...container.querySelectorAll('[data-split="open"] [role="menuitem"]')].find((b) => b.textContent?.trim() === 'Open from GitHub');
    expect(item?.textContent?.trim()).toBe('Open from GitHub');
    await act(async () => { item?.dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(40); });
    const dialog = document.querySelector('[aria-label="Open from GitHub"]');
    const repo = dialog?.querySelector('select');
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setValue?.call(repo, 'apexshift/atom-crafter');
      repo?.dispatchEvent(new Event('change', { bubbles: true }));
      await settle(20);
    });
    await act(async () => {
      dialog?.querySelector<HTMLElement>('.modal-footer .primary')?.click();
      await settle(40);
    });
    expect(cloned).toEqual([{ parentPath: '/tmp/sites', repo: 'apexshift/atom-crafter' }]);
    expect(opened).toEqual(['/tmp/sites/atom-crafter']);

    cloned.length = 0;
    opened.length = 0;
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, {
        onOpen: (dir: string) => opened.push(dir),
        setBusy: () => {},
        showToast: () => {},
        WpWizard,
      }));
      await settle(30);
    });
    await act(async () => {
      container.querySelector('[data-split="open"] .welcome-split-more')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    const again = [...container.querySelectorAll('[data-split="open"] [role="menuitem"]')].find((b) => b.textContent?.trim() === 'Open from GitHub');
    await act(async () => { again?.dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(40); });
    const pasteDialog = document.querySelector('[aria-label="Open from GitHub"]');
    const input = pasteDialog?.querySelector('input');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setValue?.call(input, 'https://github.com/apexshift/atom-crafter.git');
      input?.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(20);
    });
    await act(async () => {
      pasteDialog?.querySelector<HTMLElement>('.modal-footer .primary')?.click();
      await settle(40);
    });
    expect(cloned).toEqual([{ parentPath: '/tmp/sites', repo: 'https://github.com/apexshift/atom-crafter.git' }]);
    expect(opened).toEqual(['/tmp/sites/atom-crafter']);
  });

  test('Open from GitHub stays available when gh is missing and points at gh auth login', async () => {
    bridge().listGithubRepos = async () => ({
      ok: false,
      message: 'GitHub CLI (gh) isn’t installed. Install it, then run gh auth login.',
    });
    await act(async () => { reactRoot.unmount(); await settle(10); });
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(WelcomeScreen, { onOpen: () => {}, setBusy: () => {}, showToast: () => {}, WpWizard }));
      await settle(30);
    });
    await act(async () => {
      container.querySelector('[data-split="open"] .welcome-split-more')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    const item = [...container.querySelectorAll('[data-split="open"] [role="menuitem"]')].find((b) => b.textContent?.trim() === 'Open from GitHub');
    expect(item?.textContent?.trim()).toBe('Open from GitHub');
    await act(async () => { item?.dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(40); });
    const dialog = document.querySelector('[aria-label="Open from GitHub"]');
    expect(dialog?.textContent ?? '').toContain('gh auth login');
    expect(dialog?.querySelector('input')).toBeNull();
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
