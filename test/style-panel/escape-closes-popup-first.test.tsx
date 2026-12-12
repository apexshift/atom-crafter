// @vitest-environment jsdom

import React, { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useEditorShortcuts } from '../../electron-renderer/app/useEditorShortcuts.ts';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import { StyleHonestyLegend } from '../../electron-renderer/features/style-panel/StyleHonestyLegend.tsx';
import LayerPopover from '../../electron-renderer/features/style-panel/LayerPopover.tsx';
import BreakpointManagerPopover from '../../electron-renderer/features/style-panel/BreakpointManagerPopover.tsx';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';

const appMode = { preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false, designSystem: false };

function bridge() {
  return new Proxy<Record<string, unknown>>({}, {
    get(_t, p) {
      if (typeof p === 'string' && p.startsWith('on')) return () => () => {};
      return async () => ({ ok: false });
    },
  });
}

function Shortcuts({ drilledIn = false, closeComponent = async () => {} }: { drilledIn?: boolean; closeComponent?: () => Promise<void> }) {
  useEditorShortcuts({
    appModeRef: useRef({ ...appMode, drilledIn }),
    pageStateRef: useRef({ pageState: null }),
    ideController: { getMode: () => 'visual', getPanelOpen: () => false, setPanelOpen: () => {} },
    toggleIdeMode: async () => {},
    saveIdeBuffer: async () => {},
    enterPreview: () => {},
    exitPreview: () => {},
    exitCommitPreview: () => {},
    liveUrlRef: useRef(null),
    closeComponent,
  });
  return null;
}

type Popup = (props: { anchor: HTMLElement; onClose: () => void }) => React.ReactNode;

const POPUPS: Record<string, Popup> = {
  'the Signals legend': ({ onClose }) => <StyleHonestyLegend open onToggle={onClose} />,
  'a layer popover': ({ anchor, onClose }) => (
    <LayerPopover anchorEl={anchor} onClose={onClose} ariaLabel="Transition">row</LayerPopover>
  ),
  'the breakpoint manager': ({ anchor, onClose }) => (
    <BreakpointManagerPopover anchorEl={anchor} breakpoints={DEFAULT_BREAKPOINTS} onChange={() => {}} onClose={onClose} />
  ),
};

function Editor({ anchor, popup: Popup, drilledIn = false, closeComponent = async () => {} }: {
  anchor: HTMLElement;
  popup: Popup;
  drilledIn?: boolean;
  closeComponent?: () => Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Shortcuts drilledIn={drilledIn} closeComponent={closeComponent} />
      {open ? <Popup anchor={anchor} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const pressEscape = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });

const selected = () => useSelectionStore.getState().selectedIds;

describe('Escape with a Style panel popup open', () => {
  let anchor: HTMLButtonElement;
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('bridge', bridge());
    anchor = document.createElement('button');
    host = document.createElement('div');
    document.body.append(anchor, host);
    root = createRoot(host);
    useSelectionStore.getState().setSelectedId('verify');
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    anchor.remove();
    useSelectionStore.getState().setSelectedId(null);
    vi.unstubAllGlobals();
  });

  test.each(Object.keys(POPUPS))('closes %s first and deselects on the next press', (name) => {
    const popup = POPUPS[name];
    if (!popup) throw new Error(name);
    act(() => root.render(<Editor anchor={anchor} popup={popup} />));
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    pressEscape();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(selected()).toEqual(['verify']);

    pressEscape();
    expect(selected()).toEqual([]);
  });

  test.each(Object.keys(POPUPS))('inside a component, closes %s first and steps out on the next press', (name) => {
    const popup = POPUPS[name];
    if (!popup) throw new Error(name);
    const closeComponent = vi.fn(async () => {});
    act(() => root.render(<Editor anchor={anchor} popup={popup} drilledIn closeComponent={closeComponent} />));

    pressEscape();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(closeComponent).not.toHaveBeenCalled();

    pressEscape();
    expect(closeComponent).toHaveBeenCalledTimes(1);
  });

  test('a modal that leaves the page during the same press still keeps the selection', () => {
    act(() => root.render(<Shortcuts />));
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.append(modal);
    const close = (e: Event) => { if (e instanceof KeyboardEvent && e.key === 'Escape') modal.remove(); };
    document.addEventListener('keydown', close);

    pressEscape();
    document.removeEventListener('keydown', close);
    expect(modal.isConnected).toBe(false);
    expect(selected()).toEqual(['verify']);

    pressEscape();
    expect(selected()).toEqual([]);
  });

  test('Escape with no popup open deselects', () => {
    act(() => root.render(<Shortcuts />));
    pressEscape();
    expect(selected()).toEqual([]);
  });
});
