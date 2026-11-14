// @vitest-environment jsdom
// Seam: the title-bar home button. A 28px ghost square with a 14px home icon
// sits leftmost, before the Visual / Code toggle and the project name. It runs
// Close Project (flush, then leave, no confirm) in Visual and IDE mode, and
// the welcome screen does not show it.

import React from 'react';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EditorTitlebar } from '../../src/shell/EditorTitlebar.tsx';
import { TOOLTIP_OPEN_DELAY } from '../../src/shortcuts/tooltipTimings.ts';

const closed: unknown[] = [];
const steps: string[] = [];
let releaseFlush: (() => void) | null = null;

beforeEach(() => {
  closed.length = 0;
  steps.length = 0;
  releaseFlush = null;
  vi.stubGlobal(
    'bridge',
    new Proxy(
      {
        platform: 'darwin',
        closeProject: async (next: unknown) => {
          steps.push('close');
          closed.push(next ?? null);
          return { ok: true };
        },
      },
      {
        get(target, prop) {
          if (typeof prop === 'string' && prop in target) return target[prop as keyof typeof target];
          if (typeof prop === 'string' && prop.startsWith('on')) return () => () => {};
          return async () => null;
        },
      },
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderBar(ideMode: boolean) {
  let resolveFlush: () => void = () => {};
  const flushSave = () =>
    new Promise<void>((resolve) => {
      steps.push('flush');
      resolveFlush = resolve;
      releaseFlush = resolve;
    });
  render(
    <EditorTitlebar
      project={{ path: '/proj', name: 'Site' }}
      editorMode={ideMode ? 'ide' : 'visual'}
      ideMode={ideMode}
      requestEditorMode={async () => {}}
      selectPage={async () => {}}
      closeComponent={async () => {}}
      liveUrl={null}
      goToUrl={() => {}}
      patternRoute={null}
      enterPreview={() => {}}
      exitPreview={() => {}}
      exitCommitPreview={() => {}}
      showToast={() => {}}
      flushSave={flushSave}
      reloadFromDisk={async () => {}}
    />,
  );
  return { resolveFlush };
}

describe('title-bar home button', () => {
  test('is a 28px ghost square with a 14px home icon, leftmost before the mode toggle and the project name', () => {
    renderBar(false);
    const home = screen.getByRole('button', { name: 'Close Project' });
    expect(home.classList.contains('titlebar-btn')).toBe(true);
    expect(home.classList.contains('home-btn')).toBe(true);
    const icon = home.querySelector('svg');
    expect(icon?.getAttribute('width')).toBe('14');
    expect(icon?.getAttribute('height')).toBe('14');
    expect(icon?.querySelector('path')).not.toBeNull();

    const titlebar = document.querySelector('.titlebar');
    const order = [...(titlebar?.querySelectorAll('.home-btn, .mode-toggle, .app-title') ?? [])].map((el) =>
      el.classList.contains('home-btn') ? 'home' : el.classList.contains('mode-toggle') ? 'mode' : 'title',
    );
    expect(order.slice(0, 3)).toEqual(['home', 'mode', 'title']);
    expect(titlebar?.querySelector('.app-title')?.textContent).toBe('Site');

    const css = readFileSync('src/styles.css', 'utf8');
    const square = css.match(/\.titlebar-btn\.home-btn \{[^}]*\}/)?.[0] ?? '';
    expect(square).toContain('width: 28px');
    expect(square).toContain('height: 28px');
    const ghost = css.match(/\.titlebar-btn \{[^}]*\}/)?.[0] ?? '';
    expect(ghost).toContain('background: transparent');
    expect(ghost).toContain('border: 1px solid transparent');
  });

  test('stays in IDE mode', () => {
    renderBar(true);
    expect(screen.getByRole('button', { name: 'Close Project' })).toBeTruthy();
    expect(document.querySelector('.mode-toggle')).not.toBeNull();
    expect(document.querySelector('.app-title')?.textContent).toBe('Site');
  });

  test('flushes unsaved work and closes the project without a confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderBar(false);
    fireEvent.click(screen.getByRole('button', { name: 'Close Project' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(steps).toEqual(['flush']);
    expect(closed).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(confirm).not.toHaveBeenCalled();

    await act(async () => {
      releaseFlush?.();
      await Promise.resolve();
    });
    expect(steps).toEqual(['flush', 'close']);
    expect(closed).toEqual([null]);
    confirm.mockRestore();
  });

  test('tooltip says Close Project and shows the Close Project shortcut', async () => {
    vi.useFakeTimers();
    renderBar(false);
    const home = screen.getByRole('button', { name: 'Close Project' });
    await act(async () => {
      home.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY);
    });
    expect(document.querySelector('.s-tooltip-label')?.textContent).toBe('Close Project');
    const keys = [...document.querySelectorAll('.keycap')].map((el) => el.textContent);
    expect(keys).toEqual(['⇧', '⌘', 'W']);
  });

  test('is absent on the welcome screen', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const welcome = app.slice(app.indexOf('welcome-mode'), app.indexOf('<EditorLayout'));
    expect(welcome).not.toContain('Close Project');
    expect(welcome).not.toContain('home-btn');
    expect(welcome).not.toContain('HomeIcon');
  });
});
