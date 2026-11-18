// @vitest-environment node
// Contract tests for the tour data module (#408). Verifies data invariants
// without counting tours or steps — adding a tour or step never requires a
// test edit.

import { describe, expect, test } from 'vitest';
import { BY_ID, TOURS } from '../../shared/tours/tours.ts';

describe('the tour registry', () => {
  test('every tour carries the required schema fields', () => {
    expect(TOURS.length).toBeGreaterThan(0);
    for (const tour of TOURS) {
      expect(typeof tour.id, tour.id).toBe('string');
      expect(tour.id, 'id must be non-empty').toBeTruthy();
      expect(typeof tour.label, tour.id).toBe('string');
      expect(tour.label, `${tour.id} label must be non-empty`).toBeTruthy();
      expect(Array.isArray(tour.steps), tour.id).toBe(true);
    }
  });

  test('tour ids are unique', () => {
    const ids = TOURS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('BY_ID resolves every tour by its own id', () => {
    for (const tour of TOURS) {
      expect(BY_ID[tour.id]).toBe(tour);
    }
  });

  test('every tour step carries the required schema fields', () => {
    for (const tour of TOURS) {
      for (const step of tour.steps) {
        expect(typeof step.target, `${tour.id} step target`).toBe('string');
        expect(step.target, `${tour.id} step target must be non-empty`).toBeTruthy();
        expect(typeof step.title, `${tour.id} step title`).toBe('string');
        expect(step.title, `${tour.id} step title must be non-empty`).toBeTruthy();
        expect(typeof step.body, `${tour.id} step body`).toBe('string');
        expect(step.body, `${tour.id} step body must be non-empty`).toBeTruthy();
      }
    }
  });

  test('optional fallback, when present, is a non-empty string', () => {
    for (const tour of TOURS) {
      for (const step of tour.steps) {
        if ('fallback' in step) {
          expect(typeof step.fallback, `${tour.id} step fallback`).toBe('string');
          expect(step.fallback, `${tour.id} step fallback must be non-empty`).toBeTruthy();
        }
      }
    }
  });

  test('optional description, when present, is a non-empty string', () => {
    for (const tour of TOURS) {
      if ('description' in tour) {
        expect(typeof tour.description, `${tour.id} description`).toBe('string');
        expect(tour.description, `${tour.id} description must be non-empty`).toBeTruthy();
      }
    }
  });
});
