// @vitest-environment jsdom
// Panel compound component (#434/#435). Seam: Panel root + Panel.View + Panel.Foot + panel store.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Panel, { usePanelViewHead } from '../src/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../src/workspace/useWorkspaceStore.ts';

function settle(ms = 0) {
  return new Promise((r) => setTimeout(r, ms));
}

describe('Panel root (#426/#434)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: null }, inspector: { view: null } });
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

  async function mountPanel(name: 'manager' | 'inspector', available: boolean, content?: React.ReactNode) {
    await act(async () => {
      root.render(
        React.createElement(Panel, { name, available }, content),
      );
      await settle(0);
    });
  }

  test('data-panel reflects the name prop', async () => {
    await mountPanel('manager', true);
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel')).toBe('manager');
  });

  test('data-panel-state is "active" when available=true', async () => {
    await mountPanel('manager', true);
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel-state')).toBe('active');
  });

  test('data-panel-state is "inactive" when available=false', async () => {
    await mountPanel('inspector', false);
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel-state')).toBe('inactive');
  });

  test('data-panel-state defaults to "active" when available is omitted', async () => {
    await act(async () => {
      root.render(React.createElement(Panel, { name: 'manager' }));
      await settle(0);
    });
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('data-panel-state')).toBe('active');
  });

  test('panel root carries role="region"', async () => {
    await mountPanel('manager', true);
    const el = host.querySelector('.panel');
    expect(el?.getAttribute('role')).toBe('region');
  });

  test('panel__head and panel__body are rendered by the Panel root', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(Panel.View, { id: 'pages', title: 'Pages' }, 'body'),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__head')).toBeTruthy();
    expect(host.querySelector('.panel__body')).toBeTruthy();
  });
});

describe('Panel.View (#426/#434/#435)', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: null }, inspector: { view: null } });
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

  async function mountWithView(viewId: string | null) {
    usePanelStore.setState({ manager: { view: viewId } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages', title: 'Pages' },
            React.createElement('span', null, 'pages content'),
          ),
          React.createElement(
            Panel.View,
            { id: 'navigator', title: 'Navigator' },
            React.createElement('span', null, 'nav content'),
          ),
        ),
      );
      await settle(0);
    });
  }

  test('active view is visible; inactive views stay mounted with [hidden]', async () => {
    await mountWithView('pages');
    const pages = host.querySelector('[data-panel-view="pages"]');
    const navigator = host.querySelector('[data-panel-view="navigator"]');
    expect(pages).toBeTruthy();
    expect(navigator).toBeTruthy();
    expect(pages?.hasAttribute('hidden')).toBe(false);
    expect(navigator?.hasAttribute('hidden')).toBe(true);
    expect(host.textContent).toContain('pages content');
    expect(host.textContent).toContain('nav content');
  });

  test('all views mount with [hidden] when store view is null', async () => {
    await mountWithView(null);
    const views = host.querySelectorAll('[data-panel-view]');
    expect(views.length).toBe(2);
    for (const view of views) {
      expect(view.hasAttribute('hidden')).toBe(true);
    }
  });

  test('panel__main is collapsed when store view is null', async () => {
    await mountWithView(null);
    const main = host.querySelector('.panel__main');
    expect(main).toBeTruthy();
    expect(main?.classList.contains('is-collapsed')).toBe(true);
    expect(main?.getAttribute('aria-hidden')).toBe('true');
  });

  test('panel__main is expanded when a view is active', async () => {
    await mountWithView('pages');
    const main = host.querySelector('.panel__main');
    expect(main?.classList.contains('is-collapsed')).toBe(false);
    expect(main?.hasAttribute('aria-hidden')).toBe(false);
  });

  test('data-panel-view reflects each view id; active view has no hidden', async () => {
    await mountWithView('navigator');
    const active = host.querySelector('[data-panel-view="navigator"]');
    expect(active).toBeTruthy();
    expect(active?.hasAttribute('hidden')).toBe(false);
  });

  test('active view title appears in panel__head after registration settles', async () => {
    await mountWithView('pages');
    const head = host.querySelector('.panel__head');
    expect(head?.textContent).toContain('Pages');
  });

  test('active view actions appear in panel__head__actions', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            {
              id: 'pages',
              title: 'Pages',
              actions: React.createElement('button', { type: 'button' }, 'Add'),
            },
            'body',
          ),
        ),
      );
      await settle(0);
    });
    const actions = host.querySelector('.panel__head__actions');
    expect(actions?.textContent).toContain('Add');
  });

  test('switching active view updates panel__head content', async () => {
    await mountWithView('pages');
    expect(host.querySelector('.panel__head')?.textContent).toContain('Pages');

    await act(async () => {
      usePanelStore.setState({ manager: { view: 'navigator' } });
      await settle(0);
    });
    expect(host.querySelector('.panel__head')?.textContent).toContain('Navigator');
    expect(host.querySelector('.panel__head')?.textContent).not.toContain('Pages');
  });

  test('panel__foot is absent when neither Panel.Foot nor view foot provides content', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(Panel.View, { id: 'pages', title: 'Pages' }, 'body'),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__foot')).toBeNull();
  });

  test('Panel.Foot children appear in panel__foot', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(Panel.View, { id: 'pages', title: 'Pages' }, 'body'),
          React.createElement(Panel.Foot, null, React.createElement('span', null, 'static foot')),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__foot')?.textContent).toContain('static foot');
  });

  test('view-declared foot appears in panel__foot', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages', title: 'Pages', foot: React.createElement('span', null, 'view foot') },
            'body',
          ),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__foot')?.textContent).toContain('view foot');
  });

  test('view-declared foot takes priority over Panel.Foot', async () => {
    usePanelStore.setState({ manager: { view: 'pages' } });
    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages', title: 'Pages', foot: React.createElement('span', null, 'view foot') },
            'body',
          ),
          React.createElement(Panel.Foot, null, React.createElement('span', null, 'static foot')),
        ),
      );
      await settle(0);
    });
    const foot = host.querySelector('.panel__foot');
    expect(foot?.textContent).toContain('view foot');
    expect(foot?.textContent).not.toContain('static foot');
  });
});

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
    const retryBtn = host.querySelector('.panel__view-error button') as HTMLButtonElement;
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

describe('usePanelViewHead (#434)', () => {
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

  test('dynamic head content updates panel__head', async () => {
    function DynamicTitle({ label }: { label: string }) {
      usePanelViewHead(label);
      return React.createElement('span', null, 'body');
    }

    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages' },
            React.createElement(DynamicTitle, { label: 'Frontmatter' }),
          ),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__head')?.textContent).toContain('Frontmatter');

    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'pages' },
            React.createElement(DynamicTitle, { label: 'Expression' }),
          ),
        ),
      );
      await settle(0);
    });
    expect(host.querySelector('.panel__head')?.textContent).toContain('Expression');
  });
});
