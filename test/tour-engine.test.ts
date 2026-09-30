// @vitest-environment node
// Tests for the tour engine (#410). Injects a mock DOM query function and a
// mock in-memory completion store — no real DOM or localStorage dependency.

import { describe, expect, test } from 'vitest';
import { type TourCompletionStore } from '../src/tourCompletion.ts';
import { resolveStep, isFirstLaunch, type QueryFn } from '../src/tourEngine.ts';
import { type Tour } from '../shared/tours/tours.ts';

function memoryStore(): TourCompletionStore {
  const completed = new Set<string>();
  return {
    markComplete: (id) => completed.add(id),
    hasCompleted: (id) => completed.has(id),
    resetAll: () => completed.clear(),
  };
}

function mockQuery(present: string[]): QueryFn {
  return (selector: string) => {
    const match = selector.match(/\[data-tour="([^"]+)"\]/);
    if (match && present.includes(match[1])) return {} as Element;
    return null;
  };
}

const tour: Tour = {
  id: 'testTour',
  label: 'Test Tour',
  steps: [
    { target: 'step-a', title: 'Step A', body: 'First step.' },
    { target: 'step-b', title: 'Step B', body: 'Second step.', fallback: 'Step B fallback.' },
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
    }
  });

  test('target-absent + fallback-present returns unanchored with fallback message', () => {
    const store = memoryStore();
    const result = resolveStep(tour, 1, mockQuery([]), store);
    expect(result.kind).toBe('unanchored');
    if (result.kind === 'unanchored') {
      expect(result.step).toBe(tour.steps[1]);
      expect(result.message).toBe('Step B fallback.');
    }
  });

  test('target-absent + no fallback skips the step and advances to next', () => {
    const store = memoryStore();
    // step-a target absent, no fallback → skip to step 1
    // step-b target present
    const result = resolveStep(tour, 0, mockQuery(['step-b', 'step-c']), store);
    expect(result.kind).toBe('anchored');
    if (result.kind === 'anchored') {
      expect(result.step).toBe(tour.steps[1]);
    }
  });

  test('skips multiple consecutive steps without targets or fallbacks', () => {
    const skipTour: Tour = {
      id: 'skipTour',
      label: 'Skip Tour',
      steps: [
        { target: 'gone-1', title: 'Gone 1', body: 'No fallback.' },
        { target: 'gone-2', title: 'Gone 2', body: 'No fallback either.' },
        { target: 'present', title: 'Present', body: 'I exist.', fallback: 'fallback' },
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
    // All targets absent, no fallbacks → skips all → complete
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
    // step-c is the last step and its target is present
    const result = resolveStep(tour, 2, mockQuery(['step-c']), store);
    // step 2 is anchored; no completion yet
    expect(result.kind).toBe('anchored');
    expect(store.hasCompleted('testTour')).toBe(false);

    // Now advance past the end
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
