// @vitest-environment jsdom
// Prop Schema left-rail tab gate (#393). Seam: PanelRail + shortcut registry.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import PanelRail from '../src/ui/PanelRail.tsx';
import { AppModeContext } from '../src/shortcuts/appModeContext.ts';
import { BY_ID } from '../shared/shortcuts/registry.ts';

function settle(ms = 0) {
  return new Promise((r) => setTimeout(r, ms));
}

describe('Prop Schema rail (#393)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('avb', { platform: 'darwin' });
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

  async function mount(definitionOpen: boolean, onSelect: (id: string) => void) {
    await act(async () => {
      root.render(
        React.createElement(
          AppModeContext.Provider,
          {
            value: {
              preview: false,
              cms: false,
              codeDock: false,
              codeFullscreen: false,
              drilledIn: definitionOpen,
            },
          },
          React.createElement(PanelRail, {
            active: 'navigator',
            definitionOpen,
            onSelect,
            shortcutsOpen: false,
            onToggleShortcuts: () => {},
          }),
        ),
      );
      await settle(0);
    });
  }

  test('togglePropSchemaPanel is a leftRail command on K', () => {
    expect(BY_ID.togglePropSchemaPanel.category).toBe('leftRail');
    expect(BY_ID.togglePropSchemaPanel.keys[0]).toBe('K');
    expect(BY_ID.togglePropSchemaPanel.label).toBe('Component Props');
    expect(BY_ID.togglePropSchemaPanel.description).toMatch(/Component Props/);
    expect(BY_ID.togglePropSchemaPanel.scope).toEqual(
      expect.arrayContaining(['not-in-text-field', 'not-in-code-editor']),
    );
  });

  test('Prop Schema tab is absent until a definition is open', async () => {
    const selected: string[] = [];
    await mount(false, (id) => selected.push(id));
    const tabs = [...host.querySelectorAll('.rail-btn[data-tab]')].map((b) =>
      b.getAttribute('data-tab'),
    );
    expect(tabs).toEqual([
      'pages',
      'navigator',
      'layouts',
      'components',
      'templates',
      'framework',
      'variables',
      'assets',
      'cms',
      'history',
    ]);
    expect(tabs).not.toContain('prop-schema');

    const e = new KeyboardEvent('keydown', {
      key: 'k',
      code: 'KeyK',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(e);
    expect(selected).toEqual([]);
  });

  test('Prop Schema sits in its own group between Navigator and Layouts', async () => {
    const selected: string[] = [];
    await mount(true, (id) => selected.push(id));
    const tabs = [...host.querySelectorAll('.rail-btn[data-tab]')].map((b) =>
      b.getAttribute('data-tab'),
    );
    expect(tabs).toEqual([
      'pages',
      'navigator',
      'prop-schema',
      'layouts',
      'components',
      'templates',
      'framework',
      'variables',
      'assets',
      'cms',
      'history',
    ]);
    // Own group between Navigator and Layouts: one more inter-group divider
    // than the closed rail (4 → 5), plus the foot divider above Shortcuts (6).
    expect(host.querySelectorAll('.rail-divider').length).toBe(6);
    const propBtn = host.querySelector<HTMLElement>('[data-tab="prop-schema"]')!;
    expect(propBtn).toBeTruthy();
    propBtn.click();
    expect(selected).toEqual(['prop-schema']);
  });

  test('K toggles Prop Schema while a definition is open', async () => {
    const selected: string[] = [];
    await mount(true, (id) => selected.push(id));
    const e = new KeyboardEvent('keydown', {
      key: 'k',
      code: 'KeyK',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(e);
    expect(selected).toEqual(['prop-schema']);
  });
});
