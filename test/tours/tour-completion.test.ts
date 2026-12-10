// @vitest-environment node
// Contract tests for the tour completion store (#409). Inject a mock
// in-memory store — no localStorage dependency.

import { describe, expect, test } from 'vitest';
import { type TourCompletionStore } from '../../electron-renderer/features/tours/tourCompletion.ts';

function memoryStore(): TourCompletionStore {
  const completed = new Set<string>();
  return {
    markComplete: (id) => completed.add(id),
    hasCompleted: (id) => completed.has(id),
    resetAll: () => completed.clear(),
  };
}

describe('tour completion store', () => {
  test('hasCompleted returns false before any tour is marked', () => {
    const store = memoryStore();
    expect(store.hasCompleted('gettingStarted')).toBe(false);
  });

  test('markComplete makes hasCompleted return true', () => {
    const store = memoryStore();
    store.markComplete('gettingStarted');
    expect(store.hasCompleted('gettingStarted')).toBe(true);
  });

  test('markComplete does not affect other tour ids', () => {
    const store = memoryStore();
    store.markComplete('gettingStarted');
    expect(store.hasCompleted('stylingAndDesignTokens')).toBe(false);
  });

  test('markComplete is idempotent', () => {
    const store = memoryStore();
    store.markComplete('gettingStarted');
    store.markComplete('gettingStarted');
    expect(store.hasCompleted('gettingStarted')).toBe(true);
  });

  test('resetAll clears all completed tours', () => {
    const store = memoryStore();
    store.markComplete('gettingStarted');
    store.markComplete('stylingAndDesignTokens');
    store.resetAll();
    expect(store.hasCompleted('gettingStarted')).toBe(false);
    expect(store.hasCompleted('stylingAndDesignTokens')).toBe(false);
  });

  test('multiple tours can be completed independently', () => {
    const store = memoryStore();
    store.markComplete('gettingStarted');
    store.markComplete('codeAndCustomisation');
    expect(store.hasCompleted('gettingStarted')).toBe(true);
    expect(store.hasCompleted('codeAndCustomisation')).toBe(true);
    expect(store.hasCompleted('contentAndCms')).toBe(false);
  });
});
