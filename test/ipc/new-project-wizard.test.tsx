// @vitest-environment jsdom
// NewProjectWizard — Astro scaffold choices on the welcome screen (#270).
//
// Seam: public props (dir / onClose / onDone) plus welcomeBridge calls.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';

const createAstroProject = vi.fn();
const subscribeCreateLog = vi.fn();

vi.mock('../../electron-renderer/platform/welcomeBridge.ts', () => ({
  createAstroProject: (...args: unknown[]) => createAstroProject(...args),
  subscribeCreateLog: (...args: unknown[]) => subscribeCreateLog(...args),
}));

import NewProjectWizard from '../../electron-renderer/app/welcome/NewProjectWizard.tsx';

const settle = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe('NewProjectWizard', () => {
  let host: HTMLDivElement;
  let root: Root;
  let logCb: ((chunk: string) => void) | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    createAstroProject.mockReset();
    subscribeCreateLog.mockReset();
    logCb = null;
    subscribeCreateLog.mockImplementation((cb: (chunk: string) => void) => {
      logCb = cb;
      return () => {
        logCb = null;
      };
    });
    createAstroProject.mockResolvedValue({ ok: true, installed: true });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  async function mount(opts: {
    directory?: string;
    onClose?: () => void;
    onDone?: (dir: string) => void;
  } = {}) {
    const onClose = opts.onClose ?? vi.fn();
    const onDone = opts.onDone ?? vi.fn();
    await act(async () => {
      root.render(
        React.createElement(NewProjectWizard, {
          directory: opts.directory ?? '/tmp/new-app',
          onClose,
          onDone,
        }),
      );
    });
    return { onClose, onDone };
  }

  function dialog() {
    return host.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  }

  function templates() {
    return [...host.querySelectorAll<HTMLElement>('.template-option')];
  }

  function checks() {
    return [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  }

  function primary() {
    return [...host.querySelectorAll<HTMLButtonElement>('.modal-footer button')].find((b) =>
      b.classList.contains('primary'),
    );
  }

  test('shows the four templates as selectable cards with labels and hints', async () => {
    await mount();
    const cards = templates();
    expect(cards.map((c) => c.querySelector('.template-name')?.textContent)).toEqual([
      'Basics',
      'Blog',
      'Docs (Starlight)',
      'Empty',
    ]);
    expect(cards.map((c) => c.querySelector('.template-hint')?.textContent)).toEqual([
      'A basic, helpful starter project',
      'Content collections and post routing',
      "Astro's documentation theme",
      'Nothing but the essentials',
    ]);
    expect(cards[0].classList.contains('on')).toBe(true);

    await act(async () => {
      cards[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(cards[1].classList.contains('on')).toBe(true);
    expect(cards[0].classList.contains('on')).toBe(false);
  });

  test('checkboxes default to install on, git on, ai off and toggle', async () => {
    await mount();
    const [install, git, ai] = checks();
    expect(install.checked).toBe(true);
    expect(git.checked).toBe(true);
    expect(ai.checked).toBe(false);

    await act(async () => {
      install.click();
      ai.click();
    });
    expect(install.checked).toBe(false);
    expect(ai.checked).toBe(true);
  });

  test('shows the resolved directory path', async () => {
    await mount({ directory: '/Users/me/Sites/demo' });
    expect(dialog()?.textContent).toContain('/Users/me/Sites/demo');
  });

  test('Create fires createAstroProject with the wizard payload and calls onDone', async () => {
    const { onDone } = await mount({ directory: '/tmp/new-app' });

    await act(async () => {
      templates()[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      checks()[0].click();
      checks()[2].click();
    });

    await act(async () => {
      primary()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(10);
    });

    expect(createAstroProject).toHaveBeenCalledWith({
      directory: '/tmp/new-app',
      template: 'starlight',
      install: false,
      git: true,
      ai: true,
    });
    expect(onDone).toHaveBeenCalledWith('/tmp/new-app');
  });

  test('streams create log into a capped auto-scrolling pre', async () => {
    await mount();

    let createResolve!: (value: unknown) => void;
    createAstroProject.mockImplementation(
      () =>
        new Promise((resolve) => {
          createResolve = resolve;
        }),
    );

    await act(async () => {
      primary()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(5);
    });

    const pre = host.querySelector<HTMLPreElement>('pre.create-log')!;
    expect(pre).toBeTruthy();

    Object.defineProperty(pre, 'scrollHeight', { configurable: true, get: () => 999 });
    let scrollTop = 0;
    Object.defineProperty(pre, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (v: number) => {
        scrollTop = v;
      },
    });

    await act(async () => {
      logCb?.('a'.repeat(25000));
      logCb?.('b'.repeat(10000));
      await settle(5);
    });

    expect(pre.textContent!.length).toBe(20000);
    expect(pre.textContent!.startsWith('a')).toBe(true);
    expect(pre.textContent!.endsWith('b'.repeat(10000))).toBe(true);
    expect(scrollTop).toBe(999);

    await act(async () => {
      createResolve({ ok: true, installed: true });
      await settle(5);
    });
  });

  test('on failure shows the error and Try again re-enables the form', async () => {
    createAstroProject.mockRejectedValueOnce(new Error('scaffold blew up'));
    await mount();

    await act(async () => {
      primary()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(10);
    });

    expect(host.querySelector('.error-text')?.textContent).toMatch(/scaffold blew up/);
    expect(primary()?.textContent?.trim()).toBe('Try again');
    expect(primary()?.disabled).toBe(false);

    await act(async () => {
      primary()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(5);
    });

    expect(host.querySelectorAll('.template-option').length).toBe(4);
    expect(checks().length).toBe(3);
    expect(primary()?.textContent?.trim()).toBe('Create Project');
  });

  test('disables all controls while creation is running', async () => {
    let createResolve!: (value: unknown) => void;
    createAstroProject.mockImplementation(
      () =>
        new Promise((resolve) => {
          createResolve = resolve;
        }),
    );
    await mount();

    await act(async () => {
      primary()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(5);
    });

    for (const button of host.querySelectorAll<HTMLButtonElement>('.modal-footer button')) {
      expect(button.disabled).toBe(true);
    }
    expect(host.querySelectorAll('.template-option').length).toBe(0);
    expect(checks().length).toBe(0);

    await act(async () => {
      createResolve({ ok: true, installed: true });
      await settle(5);
    });
  });
});
