// consumer: editor session — guided tours state and the chrome they open (#706)
//
// Wraps the tour store with the side effects a running tour needs: a step
// that teaches Insert or the code dock opens it, and leaving the tour closes
// whatever the steps opened.

import { useEffect, useRef } from "react";
import { BY_ID as TOUR_BY_ID } from "../../shared/tours/tours.ts";
import { resolveStep } from "./tourEngine.ts";
import { useTourStore, _tourCompletionStore } from "./useTourStore.ts";
import { useTourSync } from "./useTourSync.ts";
import { useWorkspaceStore } from "../workspace/useWorkspaceStore.ts";
import type { AppMode } from "../shortcuts/matcher";

export function useTourSession(appMode: AppMode) {
  const tours = useTourStore();
  const { tourRunning, activeTourId, tourStepIndex } = tours;
  const compassButtonRef = useRef<HTMLButtonElement>(null);

  const { tourQueryFn, handleTourNext } = useTourSync({
    appMode,
    insertOpen: useWorkspaceStore.getState().insertOpen,
  });

  useEffect(() => {
    if (tourRunning) return;
    useWorkspaceStore.getState().setInsertOpen(false);
    useWorkspaceStore.getState().closeCode();
  }, [tourRunning]);

  useEffect(() => {
    if (!tourRunning || !activeTourId) return;
    const tour = TOUR_BY_ID[activeTourId];
    if (!tour || tourStepIndex >= tour.steps.length) return;
    const currentStep = tour.steps[tourStepIndex];
    if (currentStep?.shortcutId !== "insert") useWorkspaceStore.getState().setInsertOpen(false);
    if (currentStep?.shortcutId !== "toggleCodeDock") useWorkspaceStore.getState().closeCode();
    if (currentStep?.shortcutId === "toggleCodeDock") {
      useWorkspaceStore.getState().openCode();
      return;
    }
    const resolution = resolveStep(tour, tourStepIndex, tourQueryFn, _tourCompletionStore);
    if (resolution.kind !== "anchored" || !resolution.hint) return;
    if (resolution.step.shortcutId === "insert") useWorkspaceStore.getState().setInsertOpen(true);
  }, [tourRunning, activeTourId, tourStepIndex, tourQueryFn]);

  return {
    toursOpen: tours.toursOpen,
    completedTourIds: tours.completedTourIds,
    tourRunning,
    activeTourId,
    tourStepIndex,
    tourResolved: tours.tourResolved,
    openTours: tours.openTours,
    closeTours: tours.closeTours,
    startTour: tours.startTour,
    dismissTour: tours.dismissTour,
    handleTourPrev: tours.handleTourPrev,
    handleTourNext,
    resetTours: tours.resetTours,
    compassButtonRef,
  };
}

export type TourSession = ReturnType<typeof useTourSession>;
