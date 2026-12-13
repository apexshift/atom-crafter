// @vitest-environment jsdom
// Interaction: the canvas toolbar lets the previewed page receive the pointer.
// Rings hide, the selection stays, and closing the project turns it off.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import PreviewPane from '../../electron-renderer/app/canvas/PreviewPane.jsx';
import { AppModeContext } from '../../electron-renderer/app/shortcuts/appModeContext.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import { MSG } from '../../shared/canvasProtocol.ts';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { leaveProject } from '../../electron-renderer/features/pages/use-cases/projectLifecycle.ts';
import { useEditorShortcuts } from '../../electron-renderer/app/useEditorShortcuts.ts';
import { useUndoShortcuts } from '../../electron-renderer/features/pages/useUndoShortcuts.ts';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import { SHORTCUTS } from '../../shared/shortcuts/registry.ts';
import { bp } from '../helpers/breakpoints';
import type { ActiveBreakpoint } from '../../electron-renderer/app/canvas/activeBreakpoint.ts';
import { designHash, loadPreload, stubRects } from '../loadPreload.ts';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const overlayInfo = () => ({ label: 'h1', kind: 'element', tag: 'h1', nodeKind: 'element' });

function makeBridgeProxy() {
  const base: Record<string, unknown> = {
    platform: 'darwin',
    closeProject: async () => ({ ok: true }),
  };
  return new Proxy(base, {
    get(t, p) {
      if (typeof p === 'string') {
        if (p in t) return t[p];
        if (p.startsWith('on')) return () => () => {};
      }
      return async () => null;
    },
  });
}

function Host({
  props,
  followActiveBreakpoint,
}: {
  props: Partial<React.ComponentProps<typeof PreviewPane>>;
  followActiveBreakpoint: boolean;
}) {
  const [activeBreakpoint, setActiveBreakpoint] = React.useState<ActiveBreakpoint>(
    props.activeBreakpoint ?? bp('desktop'),
  );
  return (
    <AppModeContext.Provider value={{ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false, designSystem: false }}>
      <CanvasKeys />
      <PreviewPane
        spacingHover={null}
        devUrl="http://localhost:4321"
        devStatus="on"
        devLog={[]}
        devDiag={null}
        pathScope=""
        route="/"
        refreshKey={0}
        crumbs={[]}
        onCrumb={() => {}}
        onRefresh={() => {}}
        onRestart={() => {}}
        selPath="0"
        navHoverPath="1"
        overlayInfo={overlayInfo}
        onSelectPath={() => {}}
        onOpenPath={() => {}}
        onSelectedClasses={() => {}}
        onRenderedPaths={() => {}}
        onNodeStates={() => {}}
        onNodeClasses={() => {}}
        focusPath={null}
        focusOcc={null}
        focusWhole={false}
        breakpoints={DEFAULT_BREAKPOINTS}
        onBreakpointsChange={() => {}}
        onBreakpointSetBase={() => {}}
        onBreakpointPause={() => {}}
        onBreakpointDelete={() => {}}
        {...props}
        activeBreakpoint={followActiveBreakpoint ? activeBreakpoint : (props.activeBreakpoint ?? bp('desktop'))}
        onActiveBreakpointChange={followActiveBreakpoint ? setActiveBreakpoint : (props.onActiveBreakpointChange ?? (() => {}))}
      />
    </AppModeContext.Provider>
  );
}

function render(
  root: Root,
  props: Partial<React.ComponentProps<typeof PreviewPane>> = {},
  options: { followActiveBreakpoint?: boolean } = {},
) {
  return act(async () => {
    root.render(
      <Host props={props} followActiveBreakpoint={options.followActiveBreakpoint ?? false} />,
    );
    await settle(30);
  });
}

const appMode = {
  preview: false,
  cms: false,
  codeDock: false,
  codeFullscreen: false,
  drilledIn: false,
  designSystem: false,
};
const editorCalls = { closeComponent: 0, exitPreview: 0 };

function CanvasKeys() {
  const appModeRef = React.useRef(appMode);
  appModeRef.current = appMode;
  const pageStateRef = React.useRef({ pageState: null });
  useEditorShortcuts({
    appModeRef,
    pageStateRef,
    ideController: { getMode: () => 'visual', getPanelOpen: () => false, setPanelOpen: () => {} },
    toggleIdeMode: async () => {},
    saveIdeBuffer: async () => {},
    enterPreview: () => {},
    exitPreview: () => { editorCalls.exitPreview += 1; },
    exitCommitPreview: () => {},
    liveUrlRef: React.useRef(null),
    closeComponent: async () => { editorCalls.closeComponent += 1; },
  });
  return null;
}

function post(container: HTMLElement, data: unknown) {
  const frame = container.querySelector('iframe');
  if (!frame?.contentWindow) throw new Error('canvas iframe not found');
  window.dispatchEvent(new MessageEvent('message', { data, source: frame.contentWindow }));
}

describe('Interaction on the editing canvas', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    useWorkspaceStore.setState({ interaction: false });
    appMode.preview = false;
    appMode.drilledIn = false;
    editorCalls.closeComponent = 0;
    editorCalls.exitPreview = 0;
    vi.stubGlobal('bridge', makeBridgeProxy());
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    useWorkspaceStore.setState({ interaction: false });
    vi.unstubAllGlobals();
  });

  test('the toolbar turns Interaction on and off, and it starts off', async () => {
    await render(root);
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    expect(control?.getAttribute('aria-pressed')).toBe('false');
    expect(control?.querySelector('svg')).not.toBeNull();
    await act(async () => { control?.click(); });
    expect(control?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => { control?.click(); });
    expect(control?.getAttribute('aria-pressed')).toBe('false');
  });

  test('rings hide while the selection stays, and a click does not select', async () => {
    const selected: Array<string | null> = [];
    await render(root, {
      spacingHover: { kind: 'padding', sides: ['top'] },
      onSelectPath: (path) => { selected.push(path); },
    });
    const box = { x: 10, y: 30, w: 80, h: 24 };
    await act(async () => {
      post(container, {
        type: MSG.rects,
        rects: { '0': [box], '1': [{ x: 10, y: 70, w: 80, h: 24 }] },
        spacing: { '0': [{ padding: { top: 8, right: 0, bottom: 0, left: 0 } }] },
      });
      await settle(20);
    });
    expect(container.querySelector('.node-outline.sel')).not.toBeNull();
    expect(container.querySelector('.node-outline.hover')).not.toBeNull();
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    await act(async () => { control?.click(); await settle(20); });
    expect(container.querySelector('.node-outline')).toBeNull();
    expect(container.querySelector('.spacing-band')).not.toBeNull();
    await act(async () => {
      post(container, { type: MSG.clickNode, path: '1', occurrence: 0, outside: false });
      post(container, { type: MSG.hoverNode, path: '1', occurrence: 0 });
      await settle(20);
    });
    expect(selected).toEqual([]);
    expect(container.querySelector('.node-outline')).toBeNull();
    await act(async () => { control?.click(); await settle(20); });
    await act(async () => {
      post(container, {
        type: MSG.rects,
        rects: { '0': [box], '1': [{ x: 10, y: 70, w: 80, h: 24 }] },
        spacing: { '0': [{ padding: { top: 8, right: 0, bottom: 0, left: 0 } }] },
      });
      await settle(20);
    });
    expect(container.querySelector('.node-outline.sel')).not.toBeNull();
  });

  test('I toggles Interaction unless a text field, the code editor, or an inline edit has it', async () => {
    await render(root);
    const press = (target: EventTarget) => {
      const event = new KeyboardEvent('keydown', { key: 'i', bubbles: true, cancelable: true });
      Object.defineProperty(event, 'target', { value: target });
      target.dispatchEvent(event);
      return event;
    };
    press(document.body);
    expect(useWorkspaceStore.getState().interaction).toBe(true);
    press(document.body);
    expect(useWorkspaceStore.getState().interaction).toBe(false);

    const field = document.createElement('input');
    document.body.appendChild(field);
    const typed = press(field);
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(typed.defaultPrevented).toBe(false);
    field.remove();

    const editor = document.createElement('div');
    editor.className = 'code-editor';
    const caret = document.createElement('div');
    editor.appendChild(caret);
    document.body.appendChild(editor);
    const coded = press(caret);
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(coded.defaultPrevented).toBe(false);
    editor.remove();

    await act(async () => {
      post(container, { type: MSG.textEditStart, path: '0' });
      await settle(20);
    });
    expect(container.querySelector('.edit-mode-banner')).not.toBeNull();
    const duringEdit = press(document.body);
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(duringEdit.defaultPrevented).toBe(false);
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    await act(async () => { control?.click(); });
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(container.querySelector('.edit-mode-banner')).not.toBeNull();
    await act(async () => {
      post(container, { type: MSG.textEditCancel, path: '0' });
      await settle(20);
    });
    expect(container.querySelector('.edit-mode-banner')).toBeNull();
  });

  test('I toggles Interaction when the canvas has keyboard focus', async () => {
    await render(root);
    const frame = container.querySelector('iframe');
    if (!frame?.contentWindow) throw new Error('canvas iframe not found');
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: MSG.keydown, key: 'i', code: 'KeyI' },
      source: frame.contentWindow,
    }));
    expect(useWorkspaceStore.getState().interaction).toBe(true);
  });

  test('Escape turns Interaction off and the next Escape steps back', async () => {
    appMode.drilledIn = true;
    useWorkspaceStore.setState({ interaction: true });
    await render(root);
    const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    escape();
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(editorCalls.closeComponent).toBe(0);
    escape();
    expect(editorCalls.closeComponent).toBe(1);
  });

  test('Escape still leaves the full-site preview', async () => {
    appMode.preview = true;
    useWorkspaceStore.setState({ interaction: true });
    await render(root);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(editorCalls.exitPreview).toBe(1);
    expect(editorCalls.closeComponent).toBe(0);
    expect(useWorkspaceStore.getState().interaction).toBe(true);
  });

  test('Escape commands stay on separate scopes', () => {
    const bound = SHORTCUTS.filter((s) => s.keys.some((k) => k === 'Escape' || k.endsWith('+Escape')));
    expect(bound.map((s) => s.id)).toEqual([
      'backOutOfComponent',
      'clearSelection',
      'exitCodeFullscreen',
      'exitPreview',
    ]);
    for (let i = 0; i < bound.length; i++) {
      for (let j = i + 1; j < bound.length; j++) {
        const left = new Set(bound[i]?.scope ?? []);
        const separated = (bound[j]?.scope ?? []).some((term) => {
          const opposite = term.startsWith('!') ? term.slice(1) : `!${term}`;
          return left.has(opposite);
        });
        expect(separated, `${bound[i]?.id} and ${bound[j]?.id}`).toBe(true);
      }
    }
  });

  test('turning Interaction off shows the open page, not the visited one', async () => {
    await render(root);
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    await act(async () => { control?.click(); });
    const frame = container.querySelector('iframe');
    if (!frame) throw new Error('canvas iframe not found');
    await act(async () => {
      post(container, { type: MSG.navigated, path: '/visited' });
      await settle(20);
    });
    expect(frame.getAttribute('src')).toContain('/#atom-design');
    frame.src = 'http://localhost:4321/visited';
    await act(async () => { control?.click(); });
    const shown = container.querySelector('iframe')?.src ?? '';
    expect(shown).toContain('/#atom-design');
    expect(shown).not.toContain('/visited');
  });

  test('changing page turns Interaction off and shows that page', async () => {
    await render(root);
    const control = container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    await act(async () => { control?.click(); });
    expect(useWorkspaceStore.getState().interaction).toBe(true);
    await render(root, { route: '/about' });
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(container.querySelector('iframe')?.src ?? '').toContain('/about');
  });

  test('Delete, Backspace, and Duplicate do nothing while Interaction is on', async () => {
    const removeNodes = vi.fn();
    const duplicateNode = vi.fn();
    useSelectionStore.setState({ selectedIds: ['node-1'] });
    function Harness() {
      useUndoShortcuts({
        undo: () => {},
        redo: () => {},
        removeNodes,
        duplicateNode,
        copyNode: () => {},
        pasteNode: () => {},
        flushSave: async () => {},
        showToast: () => {},
        pageStateRef: { current: { pageState: { editable: true }, currentPage: null } },
        selectedIdRef: { current: 'node-1' },
        appModeRef: { current: appMode },
        nodeClipboardRef: { current: null },
        cmsOpenRef: { current: false },
        selectionKeysRef: { current: [] },
        projectRef: { current: null },
        setInsertOpen: () => {},
        requestConvertRef: { current: () => {} },
        canUnlinkNodeRef: { current: () => false },
        unlinkNodeRef: { current: async () => {} },
        openCodeDockRef: { current: null },
      });
      return null;
    }
    await act(async () => { root.render(<Harness />); });
    const press = (key: string, metaKey = false) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey, bubbles: true, cancelable: true }));
    };
    useWorkspaceStore.setState({ interaction: true });
    press('Delete');
    press('Backspace');
    press('d', true);
    expect(removeNodes).not.toHaveBeenCalled();
    expect(duplicateNode).not.toHaveBeenCalled();
    useWorkspaceStore.setState({ interaction: false });
    press('Delete');
    press('Backspace');
    press('d', true);
    expect(removeNodes).toHaveBeenCalledTimes(2);
    expect(duplicateNode).toHaveBeenCalledTimes(1);
  });

  test('All turns Interaction off and disables the control; a project breakpoint or a custom width leaves it on', async () => {
    await render(root, {}, { followActiveBreakpoint: true });
    const control = () => container.querySelector<HTMLButtonElement>('button[aria-label="Interaction"]');
    const click = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click();
    await act(async () => { control()?.click(); });
    expect(control()?.disabled).toBe(false);
    expect(useWorkspaceStore.getState().interaction).toBe(true);

    await act(async () => { click('Tablet portrait'); });
    expect(useWorkspaceStore.getState().interaction).toBe(true);
    expect(control()?.getAttribute('aria-pressed')).toBe('true');

    const width = container.querySelector<HTMLInputElement>('input[aria-label="Width"]');
    await act(async () => {
      if (!width) throw new Error('width field missing');
      width.value = '700';
      width.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(useWorkspaceStore.getState().interaction).toBe(true);
    expect(control()?.disabled).toBe(false);

    await act(async () => { click('All Breakpoints'); });
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(control()?.disabled).toBe(true);
    expect(control()?.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.canvas-frame-cover')).toHaveLength(DEFAULT_BREAKPOINTS.length);
    expect(container.querySelector('button[title="Fit all breakpoints"]')).not.toBeNull();

    const duringAll = new KeyboardEvent('keydown', { key: 'i', bubbles: true, cancelable: true });
    document.body.dispatchEvent(duringAll);
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(duringAll.defaultPrevented).toBe(false);

    await act(async () => { click('Desktop'); });
    expect(useWorkspaceStore.getState().interaction).toBe(false);
    expect(control()?.disabled).toBe(false);
    expect(control()?.getAttribute('aria-pressed')).toBe('false');
  });

  test('closing the project turns Interaction off', async () => {
    useWorkspaceStore.setState({ interaction: true });
    await leaveProject(null, { flushSave: async () => {} });
    expect(useWorkspaceStore.getState().interaction).toBe(false);
  });
});

describe('the previewed page receives the pointer', () => {
  test('a link click and a form submit are left to the page', async () => {
    document.body.innerHTML = '<!--atom-start:0--><a id="next" data-box="next" href="#next">Next</a><form id="join"></form><!--atom-end:0-->';
    stubRects(window, { next: [0, 0, 80, 24] });
    designHash();
    const loaded = loadPreload();
    await settle(50);
    try {
      loaded.post({ type: MSG.track, paths: ['0'] });
      loaded.post({ type: MSG.interaction, on: true });
      const link = document.getElementById('next');
      if (!link) throw new Error('link missing');
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      link.dispatchEvent(click);
      expect(click.defaultPrevented).toBe(false);
      expect(loaded.sent.some((m) => m.type === MSG.clickNode)).toBe(false);

      const form = document.getElementById('join');
      if (!form) throw new Error('form missing');
      const submit = new Event('submit', { bubbles: true, cancelable: true });
      form.dispatchEvent(submit);
      expect(submit.defaultPrevented).toBe(false);

      loaded.post({ type: MSG.interaction, on: false });
      const again = new MouseEvent('click', { bubbles: true, cancelable: true });
      link.dispatchEvent(again);
      expect(again.defaultPrevented).toBe(true);
      expect(loaded.sent.some((m) => m.type === MSG.clickNode)).toBe(true);
    } finally {
      loaded.restore();
      document.body.innerHTML = '';
    }
  });
});
