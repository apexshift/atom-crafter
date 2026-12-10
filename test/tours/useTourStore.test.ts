// Unit tests for useTourStore — open/close, start/finish/dismiss, step navigation, reset.

import { beforeEach, describe, test, expect, vi } from 'vitest';
import { useTourStore, _tourCompletionStore } from '../../electron-renderer/client/tours/useTourStore.ts';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';

function reset() {
  _tourCompletionStore.resetAll();
  useTourStore.setState({
    completedTourIds: new Set(),
    tourRunning: false,
    activeTourId: null,
    tourStepIndex: 0,
    tourDomTick: 0,
    tourResolved: null,
  });
  useWorkspaceStore.setState({ manager: { view: 'structure' } });
}

beforeEach(reset);

describe('useTourStore — completed tours', () => {
  test('reloadCompleted reads ids from the completion store', () => {
    _tourCompletionStore.markComplete('gettingStarted');
    useTourStore.getState().reloadCompleted();
    expect(useTourStore.getState().completedTourIds.has('gettingStarted')).toBe(true);
  });
});

describe('useTourStore — startTour / finishTour / dismissTour', () => {
  test('initial tourRunning is false', () => {
    expect(useTourStore.getState().tourRunning).toBe(false);
  });

  test('startTour sets tourRunning and leaves the manager view open', () => {
    useWorkspaceStore.getState().setView('manager', 'tours');
    useTourStore.getState().startTour('gettingStarted');
    const s = useTourStore.getState();
    expect(s.tourRunning).toBe(true);
    expect(s.activeTourId).toBe('gettingStarted');
    expect(s.tourStepIndex).toBe(0);
    expect(useWorkspaceStore.getState().manager.view).toBe('tours');
  });

  test('finishTour clears running state and reloads completedTourIds', () => {
    useTourStore.getState().startTour('gettingStarted');
    useTourStore.getState().finishTour();
    const s = useTourStore.getState();
    expect(s.tourRunning).toBe(false);
    expect(s.activeTourId).toBeNull();
    expect(s.tourStepIndex).toBe(0);
    expect(s.completedTourIds).toBeInstanceOf(Set);
  });

  test('dismissTour clears running state without updating completedTourIds', () => {
    useTourStore.getState().startTour('gettingStarted');
    useTourStore.setState({ completedTourIds: new Set(['gettingStarted']) });
    useTourStore.getState().dismissTour();
    const s = useTourStore.getState();
    expect(s.tourRunning).toBe(false);
    expect(s.activeTourId).toBeNull();
    expect(s.tourStepIndex).toBe(0);
    // completedTourIds unchanged by dismiss
    expect(s.completedTourIds.has('gettingStarted')).toBe(true);
  });
});

describe('useTourStore — step navigation', () => {
  test('handleTourPrev decrements step index, min 0', () => {
    useTourStore.setState({ tourRunning: true, activeTourId: 'gettingStarted', tourStepIndex: 2 });
    useTourStore.getState().handleTourPrev();
    expect(useTourStore.getState().tourStepIndex).toBe(1);
  });

  test('handleTourPrev does not go below 0', () => {
    useTourStore.setState({ tourRunning: true, activeTourId: 'gettingStarted', tourStepIndex: 0 });
    useTourStore.getState().handleTourPrev();
    expect(useTourStore.getState().tourStepIndex).toBe(0);
  });

  test('bumpTourDomTick increments on each call', () => {
    useTourStore.getState().bumpTourDomTick();
    useTourStore.getState().bumpTourDomTick();
    expect(useTourStore.getState().tourDomTick).toBe(2);
  });

  test('handleTourNext with no active tour is a no-op', () => {
    const queryFn = vi.fn(() => null);
    useTourStore.getState().handleTourNext(queryFn);
    expect(useTourStore.getState().tourStepIndex).toBe(0);
  });
});

describe('useTourStore — resetTours', () => {
  test('resetTours clears completedTourIds', () => {
    useTourStore.setState({ completedTourIds: new Set(['gettingStarted']) });
    useTourStore.getState().resetTours();
    expect(useTourStore.getState().completedTourIds.size).toBe(0);
  });
});

describe('useTourStore — setTourResolved', () => {
  test('initial tourResolved is null', () => {
    expect(useTourStore.getState().tourResolved).toBeNull();
  });

  test('setTourResolved can clear to null', () => {
    useTourStore.getState().setTourResolved(null);
    expect(useTourStore.getState().tourResolved).toBeNull();
  });
});
