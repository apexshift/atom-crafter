// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../electron-renderer/platform/ipc', () => ({
  ipc: { platform: 'darwin', menu: { on: () => () => {} } },
}));

import { useTourSession } from '../../electron-renderer/features/tours/useTourSession.ts';
import { useTourStore, _tourCompletionStore } from '../../electron-renderer/client/tours/useTourStore.ts';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { BY_ID as TOUR_BY_ID } from '../../shared/tours/tours.ts';
import { usePageStore } from '../../electron-renderer/client/page/usePageStore.ts';

function mountTourSession() {
  function Harness() {
    useTourSession();
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => {
    root.render(React.createElement(Harness));
  });
  return () => act(() => root.unmount());
}

beforeEach(() => {
  _tourCompletionStore.markComplete('gettingStarted');
  usePageStore.setState({ currentPage: null });
  useTourStore.getState().dismissTour();
  useWorkspaceStore.setState({ insertOpen: false, codeOpen: false });
});

afterEach(() => {
  _tourCompletionStore.resetAll();
});

test('leaving a tour closes the Insert palette and the code dock its steps opened', () => {
  const unmount = mountTourSession();
  act(() => {
    useTourStore.getState().startTour('gettingStarted');
  });
  act(() => {
    useWorkspaceStore.setState({ insertOpen: true, codeOpen: true });
  });

  act(() => {
    useTourStore.getState().dismissTour();
  });

  expect(useWorkspaceStore.getState().insertOpen).toBe(false);
  expect(useWorkspaceStore.getState().codeOpen).toBe(false);
  unmount();
});

test('a step that teaches the code dock opens it, and the next step closes it again', () => {
  const steps = TOUR_BY_ID['gettingStarted']!.steps;
  const codeStep = steps.findIndex((step) => step.shortcutId === 'toggleCodeDock');
  const unmount = mountTourSession();

  act(() => {
    useTourStore.setState({ tourRunning: true, activeTourId: 'gettingStarted', tourStepIndex: codeStep });
  });
  expect(useWorkspaceStore.getState().codeOpen).toBe(true);

  act(() => {
    useTourStore.setState({ tourStepIndex: codeStep - 1 });
  });
  expect(useWorkspaceStore.getState().codeOpen).toBe(false);
  unmount();
});
