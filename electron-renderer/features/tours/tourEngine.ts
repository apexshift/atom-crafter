import { BY_ID, type Tour, type TourStep } from '../../../shared/tours/tours.ts';
import { type TourCompletionStore } from './tourCompletion.ts';

export type QueryFn = (selector: string) => Element | null;

export type StepResolution =
  | { kind: 'anchored'; step: TourStep; element: Element; hint?: string }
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

  // Primary not found — try the persistent UI control (rail button etc.)
  if (step.altTarget !== undefined) {
    const altElement = queryFn(step.altTarget);
    if (altElement) {
      return { kind: 'anchored', step, element: altElement, hint: step.fallback };
    }
  }

  // Neither target nor altTarget in DOM — skip this step silently
  return resolveStep(tour, index + 1, queryFn, store);
}

export function isFirstLaunch(store: TourCompletionStore): boolean {
  return !store.hasCompleted(BY_ID['gettingStarted'].id);
}
