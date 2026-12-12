// @vitest-environment jsdom
// Seam: the manager rail footer and the Tours view.
// The compass is a footer tab above Keyboard Shortcuts. Selecting it shows the
// tour list; reset sits in the panel footer; starting a tour leaves the view
// open. Show Tours toggles that view, including while typing and while a
// dialog is open. Keyboard Shortcuts still opens its overlay.

import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { CompassIcon, PagePanelIcon } from '../../electron-renderer/primitives/icons/index.ts';
import { railFooter, railGroups } from '../../electron-renderer/primitives/ui/managerGroups.ts';
import { ManagerRail } from '../../electron-renderer/app/ManagerRail.tsx';
import { ToursPanel } from '../../electron-renderer/features/tours/ToursPanel.tsx';
import { useTourStore, _tourCompletionStore } from '../../electron-renderer/client/tours/useTourStore.ts';
import { useTourSync } from '../../electron-renderer/features/tours/useTourSync.ts';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { invoke } from '../../electron-renderer/app/shortcuts/commandRegistry.ts';
import { registerWaveOneHandlers } from '../../electron-renderer/app/shortcuts/waveOneHandlers.ts';
import type { RailTab } from '../../electron-renderer/primitives/ui/Rail.tsx';

const PAGES: RailTab = { id: 'pages', commandId: 'togglePagesPanel', Icon: PagePanelIcon };
const TOURS: RailTab = { id: 'tours', commandId: 'showTours', Icon: CompassIcon };

function Manager() {
  return (
    <>
      <ManagerRail groups={[[PAGES]]} footerTabs={[TOURS]}>
        <Panel.View id="tours" title={<h2>Tours</h2>}>
          <ToursPanel />
        </Panel.View>
      </ManagerRail>
      <input aria-label="Notes" />
    </>
  );
}

function pressShowTours(target: Element | Window = window) {
  fireEvent.keyDown(target, { key: 'T', code: 'KeyT', shiftKey: true, metaKey: true });
}

describe('Tours manager view', () => {
  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin', onMenu: () => () => {} });
    _tourCompletionStore.resetAll();
    useWorkspaceStore.setState({
      manager: { view: null },
      inspector: { view: null },
      shortcutsOpen: false,
    });
    useTourStore.setState({
      completedTourIds: new Set(),
      tourRunning: false,
      activeTourId: null,
      tourStepIndex: 0,
      tourResolved: null,
    });
  });

  afterEach(() => {
    cleanup();
    _tourCompletionStore.resetAll();
    vi.unstubAllGlobals();
  });

  test('the compass is the last rail tab, directly above Keyboard Shortcuts, and is not a rail group', () => {
    render(<Manager />);
    const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
    const compass = screen.getByRole('tab', { name: 'Tours' });
    const shortcuts = screen.getByRole('button', { name: 'Keyboard Shortcuts' });
    expect(tabs.at(-1)).toBe(compass);
    expect(compass.compareDocumentPosition(shortcuts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(shortcuts.getAttribute('role')).toBeNull();
    expect(railGroups(true, true).flat().map((tab) => tab.id)).not.toContain('tours');
    expect(railFooter(false).map((tab) => tab.commandId)).toEqual(['showTours']);
  });

  test('selecting the compass shows each tour, keeps stubs disabled, and puts reset in the panel footer', () => {
    _tourCompletionStore.markComplete('gettingStarted');
    render(<Manager />);
    expect(screen.queryByRole('button', { name: /Getting Started/ })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Tours' }));

    expect(screen.getByRole('heading', { name: 'Tours' })).toBeTruthy();
    const started = screen.getByRole('button', { name: /Getting Started/ });
    expect(started.textContent).toContain('A guided introduction to the core editing loop.');
    expect(started.textContent).toContain('✓');
    const stub = screen.getByRole('button', { name: /Styling & Design Tokens/ });
    expect(stub.textContent).toContain('Colours, spacing, typography, and design tokens.');
    expect(stub).toHaveProperty('disabled', true);
    const foot = document.querySelector('.panel__foot');
    expect(foot?.textContent).toContain('Reset all tours');
    expect(document.querySelector('.tours-list')!.contains(foot)).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Reset all tours' }));
    expect(screen.getByRole('button', { name: /Getting Started/ }).textContent).not.toContain('✓');
  });

  test('choosing a tour starts it and leaves Tours open', () => {
    render(<Manager />);
    fireEvent.click(screen.getByRole('tab', { name: 'Tours' }));
    fireEvent.click(screen.getByRole('button', { name: /Getting Started/ }));
    expect(useTourStore.getState().tourRunning).toBe(true);
    expect(useTourStore.getState().activeTourId).toBe('gettingStarted');
    expect(useWorkspaceStore.getState().manager.view).toBe('tours');
    expect(screen.getByRole('tab', { name: 'Tours' }).classList.contains('is-active')).toBe(true);
  });

  test('opening Tours shows a tour completed since the view was last open as complete', () => {
    render(<Manager />);
    fireEvent.click(screen.getByRole('tab', { name: 'Tours' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Tours' }));
    _tourCompletionStore.markComplete('gettingStarted');
    fireEvent.click(screen.getByRole('tab', { name: 'Tours' }));
    expect(useTourStore.getState().completedTourIds.has('gettingStarted')).toBe(true);
    expect(screen.getByRole('button', { name: /Getting Started/ }).classList.contains('is-complete')).toBe(true);
  });

  test('the compass is lit only while Tours is the open view, including while a tour is running', () => {
    render(<Manager />);
    const compass = screen.getByRole('tab', { name: 'Tours' });
    fireEvent.click(compass);
    expect(compass.classList.contains('is-active')).toBe(true);

    act(() => {
      useTourStore.setState({ tourRunning: true, activeTourId: 'gettingStarted' });
      useWorkspaceStore.getState().setView('manager', 'pages');
    });
    expect(screen.getByRole('tab', { name: 'Tours' }).classList.contains('is-active')).toBe(false);
    expect(useTourStore.getState().tourRunning).toBe(true);
  });

  test('Show Tours toggles the view while typing and while a dialog is open, and collapses it when it is already open', () => {
    render(<Manager />);
    const notes = screen.getByRole('textbox', { name: 'Notes' });
    notes.focus();
    pressShowTours(notes);
    expect(useWorkspaceStore.getState().manager.view).toBe('tours');

    pressShowTours(notes);
    expect(useWorkspaceStore.getState().manager.view).toBeNull();

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    document.body.appendChild(dialog);
    pressShowTours(dialog);
    expect(useWorkspaceStore.getState().manager.view).toBe('tours');
    dialog.remove();
  });

  test('Code and Terminal are their own group above Tours and Keyboard Shortcuts', () => {
    useWorkspaceStore.setState({ codeOpen: false, termOpen: false });
    render(<Manager />);
    const code = screen.getByRole('button', { name: 'Show Code' });
    const terminal = screen.getByRole('button', { name: 'Show Terminal' });
    const tours = screen.getByRole('tab', { name: 'Tours' });
    const shortcuts = screen.getByRole('button', { name: 'Keyboard Shortcuts' });
    expect(code.getAttribute('data-tour')).toBe('code-dock-trigger');
    expect(code.compareDocumentPosition(terminal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(terminal.compareDocumentPosition(tours) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tours.compareDocumentPosition(shortcuts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const dividerBetween = [...document.querySelectorAll('.rail-divider')].filter(
      (divider) =>
        (terminal.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
        (divider.compareDocumentPosition(tours) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    );
    expect(dividerBetween).toHaveLength(1);
    expect(
      [...document.querySelectorAll('.rail-divider')].some(
        (divider) =>
          (tours.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
          (divider.compareDocumentPosition(shortcuts) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ),
    ).toBe(false);

    fireEvent.click(code);
    expect(useWorkspaceStore.getState().codeOpen).toBe(true);
    expect(screen.getByRole('button', { name: 'Hide Code' }).classList.contains('is-active')).toBe(true);
    fireEvent.click(terminal);
    expect(useWorkspaceStore.getState().termOpen).toBe(true);
    expect(useWorkspaceStore.getState().manager.view).toBeNull();
  });

  test('Keyboard Shortcuts opens its overlay and does not select a manager view', () => {
    render(<Manager />);
    fireEvent.click(screen.getByRole('tab', { name: 'Tours' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard Shortcuts' }));
    expect(useWorkspaceStore.getState().shortcutsOpen).toBe(true);
    expect(useWorkspaceStore.getState().manager.view).toBe('tours');
    expect(screen.getByRole('button', { name: 'Keyboard Shortcuts' }).classList.contains('is-active')).toBe(true);
  });
});

describe('Show Tours from the menu and the command palette', () => {
  let menuShowTours: (() => void) | undefined;

  beforeEach(() => {
    menuShowTours = undefined;
    _tourCompletionStore.markComplete('gettingStarted');
    useWorkspaceStore.setState({ manager: { view: 'structure' }, shortcutsOpen: false });
    useTourStore.setState({ tourRunning: false, activeTourId: null, tourStepIndex: 0, tourResolved: null });
    vi.stubGlobal('bridge', {
      platform: 'darwin',
      onMenu: (channel: string, cb: () => void) => {
        if (channel === 'showTours') menuShowTours = cb;
        return () => {};
      },
    });
  });

  afterEach(() => {
    cleanup();
    _tourCompletionStore.resetAll();
    vi.unstubAllGlobals();
  });

  test('the Help menu item toggles the Tours view', () => {
    function Host() {
      useTourSync({ insertOpen: false });
      return null;
    }
    render(<Host />);
    expect(menuShowTours).toBeTypeOf('function');
    menuShowTours!();
    expect(useWorkspaceStore.getState().manager.view).toBe('tours');
    menuShowTours!();
    expect(useWorkspaceStore.getState().manager.view).toBeNull();
  });

  test('the command toggles the Tours view', () => {
    registerWaveOneHandlers();
    invoke('showTours');
    expect(useWorkspaceStore.getState().manager.view).toBe('tours');
    invoke('showTours');
    expect(useWorkspaceStore.getState().manager.view).toBeNull();
  });
});
