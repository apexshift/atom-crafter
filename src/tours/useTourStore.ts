// consumer: tour state — open/close, step lifecycle, DOM-tick, resolved step target.
import { create } from 'zustand';
import { TOURS, BY_ID as TOUR_BY_ID, type TourStep } from '../../shared/tours/tours.ts';
import { resolveStep, type QueryFn } from './tourEngine.ts';
import { localTourCompletionStore } from './tourCompletion.ts';

// Module-level persistence store — no React deps, safe to create once.
export const _tourCompletionStore = localTourCompletionStore();

function loadCompletedIds(): ReadonlySet<string> {
  return new Set(TOURS.filter((t) => _tourCompletionStore.hasCompleted(t.id)).map((t) => t.id));
}

export type TourResolved = {
  step: TourStep;
  stepIndex: number;
  totalSteps: number;
  element: Element;
  ringElement: Element;
  hint?: string;
};

interface TourStore {
  toursOpen: boolean;
  completedTourIds: ReadonlySet<string>;
  tourRunning: boolean;
  activeTourId: string | null;
  tourStepIndex: number;
  tourDomTick: number;
  tourResolved: TourResolved | null;

  openTours: () => void;
  closeTours: () => void;
  startTour: (tourId: string) => void;
  finishTour: () => void;
  dismissTour: () => void;
  resetTours: () => void;
  handleTourNext: (queryFn: QueryFn) => void;
  handleTourPrev: () => void;
  bumpTourDomTick: () => void;
  setTourResolved: (resolved: TourResolved | null) => void;
}

export const useTourStore = create<TourStore>((set, get) => ({
  toursOpen: false,
  completedTourIds: new Set(),
  tourRunning: false,
  activeTourId: null,
  tourStepIndex: 0,
  tourDomTick: 0,
  tourResolved: null,

  openTours: () => set({ toursOpen: true, completedTourIds: loadCompletedIds() }),
  closeTours: () => set({ toursOpen: false }),

  startTour: (tourId) => set({
    activeTourId: tourId,
    tourStepIndex: 0,
    tourRunning: true,
    toursOpen: false,
  }),

  finishTour: () => set({
    tourRunning: false,
    activeTourId: null,
    tourStepIndex: 0,
    completedTourIds: loadCompletedIds(),
  }),

  dismissTour: () => set({
    tourRunning: false,
    activeTourId: null,
    tourStepIndex: 0,
  }),

  resetTours: () => {
    _tourCompletionStore.resetAll();
    set({ completedTourIds: new Set() });
  },

  handleTourNext: (queryFn) => {
    const { activeTourId, tourStepIndex, finishTour } = get();
    if (!activeTourId) return;
    const tour = TOUR_BY_ID[activeTourId];
    if (!tour) return;
    const nextIndex = tourStepIndex + 1;
    const resolution = resolveStep(tour, nextIndex, queryFn, _tourCompletionStore);
    if (resolution.kind === 'complete') {
      finishTour();
    } else {
      set({ tourStepIndex: nextIndex });
    }
  },

  handleTourPrev: () => set((s) => ({ tourStepIndex: Math.max(0, s.tourStepIndex - 1) })),

  bumpTourDomTick: () => set((s) => ({ tourDomTick: s.tourDomTick + 1 })),

  setTourResolved: (resolved) => set({ tourResolved: resolved }),
}));
