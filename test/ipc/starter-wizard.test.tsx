// @vitest-environment jsdom
// StarterWizard — start-from-starter flow on the welcome screen (#270).
//
// Seam: public props (parentPath / onClose / onDone) plus welcomeBridge calls.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';

const createStarterProject = vi.fn();
const subscribeCreateLog = vi.fn();

vi.mock('../../electron-renderer/platform/welcomeBridge.ts', () => ({
  createStarterProject: (...args: unknown[]) => createStarterProject(...args),
  subscribeCreateLog: (...args: unknown[]) => subscribeCreateLog(...args),
}));

import StarterWizard from '../../electron-renderer/app/welcome/StarterWizard.tsx';

const settle = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function setValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('StarterWizard', () => {
  let host: HTMLDivElement;
  let root: Root;
  let logCb: ((chunk: string) => void) | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    createStarterProject.mockReset();
    subscribeCreateLog.mockReset();
    logCb = null;
    subscribeCreateLog.mockImplementation((cb: (chunk: string) => void) => {
      logCb = cb;
      return () => {
        logCb = null;
      };
    });
    createStarterProject.mockResolvedValue({ projectPath: '/tmp/sites/my-site' });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  async function mount(opts: {
    parentPath?: string;
    onClose?: () => void;
    onDone?: (dir: string) => void;
  } = {}) {
    const onClose = opts.onClose ?? vi.fn();
    const onDone = opts.onDone ?? vi.fn();
    await act(async () => {
      root.render(
        React.createElement(StarterWizard, {
          parentPath: opts.parentPath ?? '/tmp/sites',
          onClose,
          onDone,
        }),
      );
    });
    return { onClose, onDone };
  }

  function nameInput() {
    return host.querySelector<HTMLInputElement>('input')!;
  }

  function primary() {
    const found = [...host.querySelectorAll<HTMLButtonElement>('.modal-footer button')].find((b) =>
      b.classList.contains('primary'),
    );
    return found;
  }

  test('validates the site name and updates the resolved path live', async () => {
    await mount({ parentPath: '/tmp/sites' });
    expect(host.textContent).toContain('/tmp/sites/my-site');

    await act(async () => {
      setValue(nameInput(), 'bad name!');
    });
    expect(primary()?.disabled).toBe(true);
    expect(host.textContent).toContain('/tmp/sites/bad name!');

    await act(async () => {
      setValue(nameInput(), 'ok-site');
    });
    expect(primary()?.disabled).toBe(false);
    expect(host.textContent).toContain('/tmp/sites/ok-site');
  });

  test('Enter in the name field triggers create when the name is valid', async () => {
    const { onDone } = await mount({ parentPath: '/tmp/sites' });

    await act(async () => {
      setValue(nameInput(), 'from-enter');
      nameInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(10);
    });

    expect(createStarterProject).toHaveBeenCalledWith('/tmp/sites', 'from-enter');
    expect(onDone).toHaveBeenCalledWith('/tmp/sites/my-site');
  });

  test('Enter does nothing when the name is invalid', async () => {
    await mount();

    await act(async () => {
      setValue(nameInput(), 'no spaces');
      nameInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(10);
    });

    expect(createStarterProject).not.toHaveBeenCalled();
  });

  test('streams a capped create log while running', async () => {
    let createResolve!: (value: unknown) => void;
    createStarterProject.mockImplementation(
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

    const pre = host.querySelector<HTMLPreElement>('pre.create-log')!;
    await act(async () => {
      logCb?.('x'.repeat(25000));
      await settle(5);
    });
    expect(pre.textContent!.length).toBe(20000);

    await act(async () => {
      createResolve({ projectPath: '/tmp/sites/my-site' });
      await settle(5);
    });
  });

  test('on failure shows the error and Try again re-enables the form', async () => {
    createStarterProject.mockRejectedValueOnce(new Error('starter failed'));
    await mount();

    await act(async () => {
      primary()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(10);
    });

    expect(host.querySelector('.error-text')?.textContent).toMatch(/starter failed/);
    expect(primary()?.textContent?.trim()).toBe('Try again');

    await act(async () => {
      primary()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(5);
    });

    expect(nameInput().disabled).toBe(false);
    expect(primary()?.textContent?.trim()).toBe('Create site');
    expect(createStarterProject).toHaveBeenCalledTimes(1);
  });

  test('disables all controls while creation is running', async () => {
    let createResolve!: (value: unknown) => void;
    createStarterProject.mockImplementation(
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

    expect(nameInput().disabled).toBe(true);
    for (const button of host.querySelectorAll<HTMLButtonElement>('.modal-footer button')) {
      expect(button.disabled).toBe(true);
    }

    await act(async () => {
      createResolve({ projectPath: '/tmp/sites/my-site' });
      await settle(5);
    });
  });
});
