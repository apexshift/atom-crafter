import { BY_ID, type Tour, type TourStep } from '../shared/tours/tours.ts';
import { type TourCompletionStore } from './tourCompletion.ts';

export type QueryFn = (selector: string) => Element | null;

export type StepResolution =
  | { kind: 'anchored'; step: TourStep; element: Element }
  | { kind: 'unanchored'; step: TourStep; message: string }
  | { kind: 'complete' };

export function resolveStep(
  tour: Tour,
  index: number,
  queryFn: QueryFn,
  store: TourCompletionStore,
): StepResolution {
  if (index >= tour.steps.length) {
    store.markComplete(tour.id);
    return { kind: 'complete' };
  }

  const step = tour.steps[index];
  const element = queryFn(`[data-tour="${step.target}"]`);

  if (element) {
    return { kind: 'anchored', step, element };
  }

  if (step.fallback !== undefined) {
    return { kind: 'unanchored', step, message: step.fallback };
  }

  return resolveStep(tour, index + 1, queryFn, store);
}

export function isFirstLaunch(store: TourCompletionStore): boolean {
  return !store.hasCompleted(BY_ID['gettingStarted'].id);
}
