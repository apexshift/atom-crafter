// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../electron-renderer/platform/ipc', () => ({
  ipc: { platform: 'darwin', menu: { on: () => () => {} } },
}));

import { useTourSync } from '../../electron-renderer/features/tours/useTourSync.ts';
import { useTourStore, _tourCompletionStore } from '../../electron-renderer/client/tours/useTourStore.ts';
import { usePageStore } from '../../electron-renderer/client/page/usePageStore.ts';

function mountTourSync() {
  function Harness() {
    useTourSync({ insertOpen: false });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => {
    root.render(React.createElement(Harness));
  });
  return () => act(() => root.unmount());
}

beforeEach(() => {
  _tourCompletionStore.resetAll();
  usePageStore.setState({ currentPage: null });
  useTourStore.getState().dismissTour();
});

afterEach(() => {
  _tourCompletionStore.resetAll();
});

test('Getting Started waits on the welcome screen and starts once a page opens', () => {
  const unmount = mountTourSync();

  expect(useTourStore.getState().tourRunning).toBe(false);
  expect(_tourCompletionStore.hasCompleted('gettingStarted')).toBe(false);

  act(() => {
    usePageStore.setState({ currentPage: { kind: 'route', name: 'index', route: '/' } });
  });

  expect(useTourStore.getState().tourRunning).toBe(true);
  expect(useTourStore.getState().activeTourId).toBe('gettingStarted');
  unmount();
});

test('a completed Getting Started does not restart when a page opens', () => {
  _tourCompletionStore.markComplete('gettingStarted');
  const unmount = mountTourSync();

  act(() => {
    usePageStore.setState({ currentPage: { kind: 'route', name: 'index', route: '/' } });
  });

  expect(useTourStore.getState().tourRunning).toBe(false);
  unmount();
});
