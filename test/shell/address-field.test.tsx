// @vitest-environment jsdom
// Seam: the title-bar address field. Status, Reload, the address, Preview the
// site, and Open in Browser are one control. The dynamic-route picker sits
// with the project name and page switcher. The title-bar action cluster no
// longer holds those view controls.

import React from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Titlebar } from '../../electron-renderer/app/Titlebar.tsx';
import { EditorTitlebar } from '../../electron-renderer/app/EditorTitlebar.tsx';
import { usePageStore } from '../../electron-renderer/client/page/usePageStore.ts';
import { useGitStore } from '../../electron-renderer/client/git/useGitStore.ts';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';

const openExternal = vi.fn(async () => undefined);

beforeEach(() => {
  openExternal.mockClear();
  useWorkspaceStore.setState({ devUrl: 'http://localhost:4321', inPreview: false, devStatus: 'on', urlDraft: null });
  useGitStore.setState({ previewRef: null });
  vi.stubGlobal(
    'bridge',
    new Proxy(
      { platform: 'darwin', openExternal },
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
  vi.unstubAllGlobals();
});

function renderField(overrides: Partial<React.ComponentProps<typeof Titlebar>> = {}) {
  const props: React.ComponentProps<typeof Titlebar> = {
    liveUrl: 'http://localhost:4321/about',
    onGoToUrl: () => {},
    onRefresh: () => {},
    devUrl: 'http://localhost:4321',
    inPreview: false,
    previewRef: null,
    onEnterPreview: () => {},
    onExitPreview: () => {},
    onExitCommitPreview: () => {},
    ...overrides,
  };
  return render(<Titlebar {...props} />);
}

function namesInside(field: Element): string[] {
  return [...field.querySelectorAll('button')].map((button) => button.getAttribute('aria-label') ?? '');
}

describe('address field', () => {
  test('holds status, reload, the address, preview, and open-in-browser', () => {
    renderField();
    const field = document.querySelector('.titlebar__field');
    expect(field).not.toBeNull();
    const reload = screen.getByRole('button', { name: 'Reload Preview' });
    const input = screen.getByRole('textbox');
    const preview = screen.getByRole('button', { name: 'Preview the site' });
    const open = screen.getByRole('button', { name: 'Open in Browser' });
    const dot = field!.querySelector('.titlebar__status');
    expect(dot).not.toBeNull();
    expect(namesInside(field!)).toEqual(['Reload Preview', 'Preview the site', 'Open in Browser']);
    expect(field!.contains(dot)).toBe(true);
    expect(field!.contains(reload)).toBe(true);
    expect(field!.contains(input)).toBe(true);
    expect(field!.contains(preview)).toBe(true);
    expect(field!.contains(open)).toBe(true);
    expect(dot!.compareDocumentPosition(reload) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reload.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(input.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(preview.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('.route-picker')).toBeNull();
    expect(screen.queryByText('No paths')).toBeNull();
  });

  test('preview enters, leaves, and returns to now, and only the icon is marked on', () => {
    const onEnterPreview = vi.fn();
    const onExitPreview = vi.fn();
    const onExitCommitPreview = vi.fn();
    const { rerender } = renderField({ onEnterPreview, onExitPreview, onExitCommitPreview });

    fireEvent.click(screen.getByRole('button', { name: 'Preview the site' }));
    expect(onEnterPreview).toHaveBeenCalledOnce();

    rerender(
      <Titlebar
        liveUrl="http://localhost:4321/about"
        onGoToUrl={() => {}}
        onRefresh={() => {}}
        devUrl="http://localhost:4321"
        inPreview
        previewRef={null}
        onEnterPreview={onEnterPreview}
        onExitPreview={onExitPreview}
        onExitCommitPreview={onExitCommitPreview}
      />,
    );
    const exit = screen.getByRole('button', { name: 'Exit preview' });
    expect(exit.classList.contains('is-on')).toBe(true);
    expect(exit.classList.contains('on')).toBe(false);
    fireEvent.click(exit);
    expect(onExitPreview).toHaveBeenCalledOnce();

    rerender(
      <Titlebar
        liveUrl="http://localhost:4321/about"
        onGoToUrl={() => {}}
        onRefresh={() => {}}
        devUrl="http://localhost:4321"
        inPreview={false}
        previewRef="abc123"
        onEnterPreview={onEnterPreview}
        onExitPreview={onExitPreview}
        onExitCommitPreview={onExitCommitPreview}
      />,
    );
    const back = screen.getByRole('button', { name: 'Back to now' });
    expect(back.classList.contains('is-on')).toBe(true);
    expect(back.classList.contains('on')).toBe(false);
    fireEvent.click(back);
    expect(onExitCommitPreview).toHaveBeenCalledOnce();
  });

  test('reload and open in browser stay disabled until a page is showing, and preview stays disabled until the dev server is up', () => {
    const onRefresh = vi.fn();
    renderField({ liveUrl: null, devUrl: null, onRefresh });
    expect(screen.getByRole('button', { name: 'Reload Preview' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Open in Browser' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Preview the site' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Reload Preview' }));
    expect(onRefresh).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });

  test('reload reloads and open in browser opens the live address', () => {
    const onRefresh = vi.fn();
    renderField({ onRefresh });
    fireEvent.click(screen.getByRole('button', { name: 'Reload Preview' }));
    expect(onRefresh).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Open in Browser' }));
    expect(openExternal).toHaveBeenCalledWith('http://localhost:4321/about');
  });
});

function EditorHarness() {
  return (
    <EditorTitlebar
      project={{ path: '/proj', name: 'Site' }}
      editorMode="visual"
      ideMode={false}
      requestEditorMode={async () => {}}
      selectPage={async () => {}}
      closeComponent={async () => {}}
      liveUrl="http://localhost:4321/"
      goToUrl={() => {}}
      patternRoute={null}
      enterPreview={() => {}}
      exitPreview={() => {}}
      exitCommitPreview={() => {}}
      showToast={() => {}}
      flushSave={async () => {}}
      reloadFromDisk={async () => {}}
    />
  );
}

describe('title-bar action cluster', () => {
  test('holds no dock buttons — Code and Terminal live on the manager rail, and preview stays in the address field', () => {
    render(<EditorHarness />);
    expect(document.querySelector('.titlebar-actions')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show Code' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show Terminal' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview the site' })).toBeTruthy();
    expect(document.querySelector('.titlebar__field')!.contains(screen.getByRole('button', { name: 'Preview the site' }))).toBe(true);
  });

  test('has no Tours compass', () => {
    render(<EditorHarness />);
    expect(screen.queryByRole('button', { name: 'Tours' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Tours' })).toBeNull();
  });
});

function follows(earlier: Element, later: Element) {
  expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

function renderPlacedTitlebar(ideMode: boolean) {
  vi.stubGlobal(
    'bridge',
    new Proxy(
      {
        platform: 'darwin',
        openExternal,
        gitInfo: async () => ({
          isRepo: true,
          branch: 'main',
          branches: ['main'],
          dirty: false,
          ahead: 0,
          hasUpstream: true,
        }),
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
  return render(
    <EditorTitlebar
      project={{ path: '/proj', name: 'Site' }}
      editorMode={ideMode ? 'ide' : 'visual'}
      ideMode={ideMode}
      requestEditorMode={async () => {}}
      selectPage={async () => {}}
      closeComponent={async () => {}}
      liveUrl="http://localhost:4321/posts/hello"
      goToUrl={() => {}}
      patternRoute={ideMode ? null : '/posts/[slug]'}
      enterPreview={() => {}}
      exitPreview={() => {}}
      exitCommitPreview={() => {}}
      showToast={() => {}}
      flushSave={async () => {}}
      reloadFromDisk={async () => {}}
    />,
  );
}

describe('address group beside the git chip', () => {
  test('in Visual mode puts the project name, page switcher, and route picker in the leading group, and the address field in the center', async () => {
    usePageStore.setState({
      dynamicPaths: [{ label: 'hello', route: '/posts/hello' }],
      dynamicIndex: 0,
      dynamicError: null,
    });
    renderPlacedTitlebar(false);
    const leading = document.querySelector('.titlebar__leading');
    const place = document.querySelector('.titlebar__place');
    const field = document.querySelector('.titlebar__field');
    const git = await screen.findByRole('button', { name: 'main' });
    expect(leading).not.toBeNull();
    expect(place).not.toBeNull();
    expect(field).not.toBeNull();
    const mark = (el: Element) =>
      el.querySelector('.titlebar__home') ? 'titlebar__home' : el.classList.item(0);
    expect([...leading!.children].map(mark)).toEqual([
      'titlebar__home',
      'titlebar__title',
      'titlebar__settings',
      'page-switch-btn',
      'route-picker',
    ]);
    expect([...place!.children].map((el) => el.classList.item(0))).toEqual([
      'titlebar__field',
    ]);
    expect(leading!.querySelector('.titlebar__title')?.textContent).toBe('Site');
    const css = readFileSync('electron-renderer/app/styles.css', 'utf8');
    const bar = document.querySelector('.titlebar--editor');
    expect([...bar!.children].map((el) => el.classList.item(0))).toEqual([
      'titlebar__leading',
      'titlebar__place',
      'titlebar__trailing',
    ]);
    expect(bar!.querySelector('.titlebar__trailing .mode-toggle')).not.toBeNull();
    expect(bar!.querySelector('.titlebar-actions')).toBeNull();
    follows(field!, git);
    expect(field!.contains(place!.querySelector('.route-picker'))).toBe(false);
    const block = css.match(/\.titlebar__field \{[^}]*\}/)?.[0] ?? '';
    expect(block).toContain('width: min(300px, 21vw)');
    const columns = css.match(/\.titlebar--editor \{[^}]*\}/)?.[0] ?? '';
    expect(columns).toContain('grid-template-columns: auto 1fr auto');
  });

  test('IDE mode has no address field', async () => {
    renderPlacedTitlebar(true);
    await screen.findByRole('button', { name: 'main' });
    expect(document.querySelector('.titlebar__field')).toBeNull();
    expect(document.querySelector('.route-picker')).toBeNull();
    expect(document.querySelector('.route-chip')).toBeNull();
    expect(screen.queryByRole('button', { name: 'No page' })).toBeNull();
    expect(document.querySelector('.titlebar__title')?.textContent).toBe('Site');
  });
});
