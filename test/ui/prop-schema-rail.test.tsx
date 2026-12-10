// @vitest-environment jsdom
// Prop Schema left-rail tab gate (#393). Seam: Panel.Rail + panel store + shortcut registry.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { AppModeContext } from '../../electron-renderer/shortcuts/appModeContext.ts';
import { BY_ID } from '../../shared/shortcuts/registry.ts';
import { railGroups } from '../../electron-renderer/primitives/ui/managerGroups.ts';

function settle(ms = 0) {
  return new Promise((r) => setTimeout(r, ms));
}

describe('Prop Schema rail (#393)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'structure' }, inspector: { view: null } });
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

  async function mount(definitionOpen: boolean) {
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
          React.createElement(
            Panel,
            { name: 'manager', available: true },
            React.createElement(Panel.Rail, { groups: railGroups(definitionOpen) }),
          ),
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
    await mount(false);
    const tabs = [...host.querySelectorAll('[role="tab"][data-tab]')].map((b) =>
      b.getAttribute('data-tab'),
    );
    expect(tabs).toEqual([
      'structure',
      'pages',
      'layouts',
      'components',
      'assets',
      'variables',
      'cms',
      'data-sources',
      'history',
    ]);
    expect(tabs).not.toContain('integrations');
    expect(tabs).not.toContain('sitemap');
    expect(tabs).not.toContain('prop-schema');
    expect(tabs).not.toContain('templates');

    const e = new KeyboardEvent('keydown', {
      key: 'k',
      code: 'KeyK',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(e);
    expect(usePanelStore.getState().manager.view).toBe('structure');
  });

  test('Prop Schema leads the definition group at the top of the rail', async () => {
    await mount(true);
    const tabs = [...host.querySelectorAll('[role="tab"][data-tab]')].map((b) =>
      b.getAttribute('data-tab'),
    );
    expect(tabs).toEqual([
      'prop-schema',
      'structure',
      'pages',
      'layouts',
      'components',
      'assets',
      'variables',
      'cms',
      'data-sources',
      'history',
    ]);
    expect(tabs).not.toContain('integrations');
    expect(tabs).not.toContain('sitemap');
    // Prop Schema leads the definition group, then library, design, data, and history — 5 groups, 4 dividers.
    expect(host.querySelectorAll('.rail-divider').length).toBe(4);
    const propBtn = host.querySelector<HTMLElement>('[data-tab="prop-schema"]')!;
    expect(propBtn).toBeTruthy();
    await act(async () => {
      propBtn.click();
    });
    expect(usePanelStore.getState().manager.view).toBe('prop-schema');
  });

  test('K toggles Prop Schema while a definition is open', async () => {
    await mount(true);
    await act(async () => {
      const e = new KeyboardEvent('keydown', {
        key: 'k',
        code: 'KeyK',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(e);
    });
    expect(usePanelStore.getState().manager.view).toBe('prop-schema');
  });
});
