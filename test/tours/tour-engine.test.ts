// @vitest-environment node
// Tests for the tour engine (#410). Injects a mock DOM query function and a
// mock in-memory completion store — no real DOM or localStorage dependency.

import { describe, expect, test } from 'vitest';
import { type TourCompletionStore } from '../../electron-renderer/features/tours/tourCompletion.ts';
import { resolveStep, isFirstLaunch, type QueryFn } from '../../electron-renderer/features/tours/tourEngine.ts';
import { type Tour } from '../../shared/tours/tours.ts';

function memoryStore(): TourCompletionStore {
  const completed = new Set<string>();
  return {
    markComplete: (id) => completed.add(id),
    hasCompleted: (id) => completed.has(id),
    resetAll: () => completed.clear(),
  };
}

// Accepts data-tour names (e.g. 'step-a') and raw selectors (e.g. '[data-tab="pages"]').
function mockQuery(present: string[]): QueryFn {
  return (selector: string) => {
    // eslint-disable-next-line local/no-unvalidated-assertion
    if (present.includes(selector)) return {} as Element;
    const tourMatch = selector.match(/\[data-tour="([^"]+)"\]/);
    // eslint-disable-next-line local/no-unvalidated-assertion
    if (tourMatch && present.includes(tourMatch[1])) return {} as Element;
    return null;
  };
}

const tour: Tour = {
  id: 'testTour',
  label: 'Test Tour',
  steps: [
    { target: 'step-a', title: 'Step A', body: 'First step.' },
    { target: 'step-b', altTarget: '[data-tab="step-b-btn"]', title: 'Step B', body: 'Second step.', fallback: 'Step B fallback.' },
    { target: 'step-c', title: 'Step C', body: 'Third step.' },
  ],
};

describe('resolveStep', () => {
  test('returns anchored result when target element is found', () => {
    const store = memoryStore();
    const result = resolveStep(tour, 0, mockQuery(['step-a']), store);
    expect(result.kind).toBe('anchored');
    if (result.kind === 'anchored') {
      expect(result.step).toBe(tour.steps[0]);
      expect(result.element).toBeTruthy();
      expect(result.hint).toBeUndefined();
    }
  });

  test('target-absent + altTarget-present returns anchored to altTarget with hint', () => {
    const store = memoryStore();
    const result = resolveStep(tour, 1, mockQuery(['[data-tab="step-b-btn"]']), store);
    expect(result.kind).toBe('anchored');
    if (result.kind === 'anchored') {
      expect(result.step).toBe(tour.steps[1]);
      expect(result.element).toBeTruthy();
      expect(result.hint).toBe('Step B fallback.');
    }
  });

  test('target-absent + altTarget-absent skips the step', () => {
    const store = memoryStore();
    // step-b primary and altTarget both absent → skips to step-c
    const result = resolveStep(tour, 1, mockQuery(['step-c']), store);
    expect(result.kind).toBe('anchored');
    if (result.kind === 'anchored') {
      expect(result.step).toBe(tour.steps[2]);
    }
  });

  test('target-absent + no altTarget + no fallback skips the step and advances to next', () => {
    const store = memoryStore();
    // step-a target absent, no altTarget → skip to step 1
    // step-b target present
    const result = resolveStep(tour, 0, mockQuery(['step-b', 'step-c']), store);
    expect(result.kind).toBe('anchored');
    if (result.kind === 'anchored') {
      expect(result.step).toBe(tour.steps[1]);
    }
  });

  test('skips multiple consecutive steps without targets or altTargets', () => {
    const skipTour: Tour = {
      id: 'skipTour',
      label: 'Skip Tour',
      steps: [
        { target: 'gone-1', title: 'Gone 1', body: 'No fallback.' },
        { target: 'gone-2', title: 'Gone 2', body: 'No fallback either.' },
        { target: 'present', title: 'Present', body: 'I exist.' },
      ],
    };
    const store = memoryStore();
    const result = resolveStep(skipTour, 0, mockQuery(['present']), store);
    expect(result.kind).toBe('anchored');
    if (result.kind === 'anchored') {
      expect(result.step).toBe(skipTour.steps[2]);
    }
  });

  test('completing the final step marks the tour complete via the store', () => {
    const store = memoryStore();
    const allGoneTour: Tour = {
      id: 'allGoneTour',
      label: 'All Gone',
      steps: [
        { target: 'gone', title: 'Gone', body: 'No fallback.' },
      ],
    };
    const result = resolveStep(allGoneTour, 0, mockQuery([]), store);
    expect(result.kind).toBe('complete');
    expect(store.hasCompleted('allGoneTour')).toBe(true);
  });

  test('advancing past the final step marks the tour complete', () => {
    const store = memoryStore();
    const result = resolveStep(tour, 2, mockQuery(['step-c']), store);
    expect(result.kind).toBe('anchored');
    expect(store.hasCompleted('testTour')).toBe(false);

    const done = resolveStep(tour, 3, mockQuery(['step-c']), store);
    expect(done.kind).toBe('complete');
    expect(store.hasCompleted('testTour')).toBe(true);
  });

  test('resolveStep uses the data-tour attribute selector format', () => {
    const store = memoryStore();
    const capturedSelectors: string[] = [];
    const spyQuery: QueryFn = (sel) => {
      capturedSelectors.push(sel);
      return null;
    };
    resolveStep(tour, 0, spyQuery, store);
    expect(capturedSelectors[0]).toBe('[data-tour="step-a"]');
  });
});

describe('isFirstLaunch', () => {
  test('returns true when Getting Started tour is not completed', () => {
    const store = memoryStore();
    expect(isFirstLaunch(store)).toBe(true);
  });

  test('returns false when Getting Started tour is completed', () => {
    const store = memoryStore();
    store.markComplete('gettingStarted');
    expect(isFirstLaunch(store)).toBe(false);
  });
});
