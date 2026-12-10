// @vitest-environment jsdom
// PanelErrorBoundary (#516): a view that throws is contained by its panel —
// fallback shown, shell survives, retry re-renders. Panel structure: panel.test.tsx.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';

function settle(ms = 0) {
  return new Promise((r) => setTimeout(r, ms));
}

describe('PanelErrorBoundary (#516)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'pages' }, inspector: { view: null } });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  });

  function Bomb(): React.JSX.Element {
    throw new Error('panel-view-bomb');
  }

  test('a throwing child is contained — fallback shows and panel shell survives', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages', title: 'Pages' },
            React.createElement(Bomb),
          ),
        ),
      );
      await settle(0);
    });
    consoleError.mockRestore();

    expect(host.querySelector('.panel__view-error')).toBeTruthy();
    expect(host.querySelector('.panel__view-error')?.getAttribute('role')).toBe('alert');
    expect(host.querySelector('.panel')).toBeTruthy();
    expect(host.querySelector('[data-panel-view="pages"]')).toBeTruthy();
  });

  test('retry resets the boundary so children can re-render', async () => {
    let shouldThrow = true;
    function MaybeThrow(): React.JSX.Element {
      if (shouldThrow) throw new Error('retry-bomb');
      return React.createElement('span', null, 'recovered');
    }

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages', title: 'Pages' },
            React.createElement(MaybeThrow),
          ),
        ),
      );
      await settle(0);
    });
    consoleError.mockRestore();

    expect(host.querySelector('.panel__view-error')).toBeTruthy();

    shouldThrow = false;
    const retryBtn = host.querySelector('.panel__view-error button');
    if (!(retryBtn instanceof HTMLButtonElement)) throw new Error('expected a retry button');
    const consoleError2 = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      retryBtn.click();
      await settle(0);
    });
    consoleError2.mockRestore();

    expect(host.querySelector('.panel__view-error')).toBeNull();
    expect(host.textContent).toContain('recovered');
  });
});
