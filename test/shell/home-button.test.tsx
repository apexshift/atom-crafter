// @vitest-environment jsdom
// Seam: the title-bar home button. A 28px square with a 14px home icon
// sits in the leading group, before the centered project name. It runs
// Close Project (flush, then leave, no confirm) in Visual and IDE mode, and
// the welcome screen does not show it.

import React from 'react';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EditorTitlebar } from '../../electron-renderer/app/EditorTitlebar.tsx';
import { TOOLTIP_OPEN_DELAY } from '../../electron-renderer/primitives/ui/tooltipTimings.ts';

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
  const flushSave = () =>
    new Promise<void>((resolve) => {
      steps.push('flush');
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
}

describe('title-bar home button', () => {
  test('is a 28px square with a 14px home icon, in the leading group before the project name', () => {
    renderBar(false);
    const home = screen.getByRole('button', { name: 'Close Project' });
    expect(home.classList.contains('titlebar__home')).toBe(true);
    const icon = home.querySelector('svg');
    expect(icon?.getAttribute('width')).toBe('14');
    expect(icon?.getAttribute('height')).toBe('14');
    expect(icon?.querySelector('path')).not.toBeNull();

    const leading = document.querySelector('.titlebar__leading');
    const place = document.querySelector('.titlebar__place');
    const title = leading?.querySelector('.titlebar__title');
    expect(leading?.contains(home)).toBe(true);
    expect(place?.contains(home)).toBe(false);
    expect(title?.textContent).toBe('Site');
    expect(home.compareDocumentPosition(title!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(place?.nextElementSibling?.querySelector('.mode-toggle')).not.toBeNull();

    const css = readFileSync('electron-renderer/app/styles.css', 'utf8');
    const square = css.match(/\.titlebar__home \{[^}]*\}/)?.[0] ?? '';
    expect(square).toContain('width: 28px');
    expect(square).toContain('height: 28px');
    expect(square).toContain('background: transparent');
    expect(square).toContain('border: 1px solid var(--color-border-control)');
  });

  test('stays in IDE mode', () => {
    renderBar(true);
    expect(screen.getByRole('button', { name: 'Close Project' })).toBeTruthy();
    expect(document.querySelector('.mode-toggle')).not.toBeNull();
    expect(document.querySelector('.titlebar__title')?.textContent).toBe('Site');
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
    const app = readFileSync('electron-renderer/app/App.tsx', 'utf8');
    const welcome = app.slice(app.indexOf('welcome-mode'), app.indexOf('<EditorLayout'));
    expect(welcome).not.toContain('Close Project');
    expect(welcome).not.toContain('home-btn');
    expect(welcome).not.toContain('HomeIcon');
  });
});
