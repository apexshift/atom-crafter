// @vitest-environment jsdom
// Phase A chrome-hitch proof (#685 mop-up): toast / class-report / structure
// hover must not re-render a parent that only uses compositor selectors —
// those updates live on hitch islands (Toast, StaleClassesGuard, panels).

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test, beforeEach, afterEach } from 'vitest';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { selectAnchorId, useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import { useCanvasStore } from '../../electron-renderer/client/canvas/useCanvasStore.ts';
import { usePageStore, selectProject, selectCurrentPage } from '../../electron-renderer/client/page/usePageStore.ts';
import { useGitStore } from '../../electron-renderer/client/git/useGitStore.ts';
import { Toast, StaleClassesGuard } from '../../electron-renderer/workspace/WorkspaceOverlays.tsx';

/** Same store fields App.tsx (the compositor) subscribes to — not toast/hover/tick. */
function CompositorStandIn({ onRender }: { onRender: () => void }) {
  onRender();
  useSelectionStore(selectAnchorId);
  useCanvasStore((s) => s.refreshKey);
  useWorkspaceStore((s) => s.devUrl);
  useWorkspaceStore((s) => s.trailingSlash);
  useWorkspaceStore((s) => s.devStatus);
  usePageStore(selectProject);
  usePageStore(selectCurrentPage);
  usePageStore((s) => s.scan);
  useGitStore((s) => s.previewInfo);
  return <div data-testid="compositor-stand-in" />;
}

function IslandHost({ onCompositorRender }: { onCompositorRender: () => void }) {
  return (
    <>
      <CompositorStandIn onRender={onCompositorRender} />
      <Toast />
      <StaleClassesGuard />
    </>
  );
}

describe('compositor hitch isolation (Phase A)', () => {
  let host: HTMLDivElement;
  let root: Root;
  let renders: number;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    renders = 0;
    useWorkspaceStore.setState({ toast: null, busy: null });
    useSelectionStore.setState({
      selectedIds: [],
      selectedClasses: [],
      classesTick: 0,
      hoverNodeId: null,
      _classesForId: null,
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  async function mount() {
    await act(async () => {
      root.render(<IslandHost onCompositorRender={() => { renders += 1; }} />);
    });
  }

  test('showing a toast does not re-render the compositor stand-in', async () => {
    await mount();
    const afterMount = renders;
    await act(async () => {
      useWorkspaceStore.getState().setToast({ msg: 'Saved', kind: 'success' });
    });
    expect(renders - afterMount).toBe(0);
    expect(host.textContent).toContain('Saved');
  });

  test('a class report (classesTick) does not re-render the compositor stand-in', async () => {
    await mount();
    const afterMount = renders;
    await act(async () => {
      useSelectionStore.getState().receiveClasses(['hero']);
    });
    expect(renders - afterMount).toBe(0);
    expect(useSelectionStore.getState().classesTick).toBeGreaterThan(0);
  });

  test('structure hover id does not re-render the compositor stand-in', async () => {
    await mount();
    const afterMount = renders;
    await act(async () => {
      useSelectionStore.getState().setHoverNodeId('0.1');
    });
    expect(renders - afterMount).toBe(0);
    expect(useSelectionStore.getState().hoverNodeId).toBe('0.1');
  });

  test('App.tsx does not subscribe to toast, classesTick, or hoverNodeId', () => {
    const app = readFileSync(path.join(__dirname, '../../electron-renderer/app/App.tsx'), 'utf8');
    expect(app).not.toMatch(/useWorkspaceStore\(\s*selectToast/);
    expect(app).not.toMatch(/useWorkspaceStore\(\s*\(s\)\s*=>\s*s\.toast/);
    expect(app).not.toMatch(/useSelectionStore\(\s*selectClassesTick/);
    expect(app).not.toMatch(/useSelectionStore\(\s*\(s\)\s*=>\s*s\.classesTick/);
    expect(app).not.toMatch(/useSelectionStore\(\s*selectHoverNodeId/);
    expect(app).not.toMatch(/useSelectionStore\(\s*\(s\)\s*=>\s*s\.hoverNodeId/);
  });
});
