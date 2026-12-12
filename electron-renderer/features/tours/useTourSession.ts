// consumer: editor session — guided tours state and the chrome they open (#706)
//
// Wraps the tour store with the side effects a running tour needs: a step
// that teaches Insert or the code dock opens it, and leaving the tour closes
// whatever the steps opened.

import { useExternalSync, useSubscription } from "../../framework/index.ts";
import { BY_ID as TOUR_BY_ID } from "../../../shared/tours/tours.ts";
import { resolveStep } from "./tourEngine.ts";
import { useTourStore, _tourCompletionStore } from "../../client/tours/useTourStore.ts";
import { useTourSync } from "./useTourSync.ts";
import { useWorkspaceStore } from "../../client/workspace/useWorkspaceStore.ts";

export function useTourSession() {
  const tours = useTourStore();
  const { tourRunning, activeTourId, tourStepIndex } = tours;

  const { tourQueryFn, handleTourNext } = useTourSync({
    insertOpen: useWorkspaceStore.getState().insertOpen,
  });

  useSubscription(() => {
    const closeTourChrome = () => {
      useWorkspaceStore.getState().setInsertOpen(false);
      useWorkspaceStore.getState().closeCode();
    };
    if (!useTourStore.getState().tourRunning) closeTourChrome();
    return useTourStore.subscribe((s, prev) => {
      if (prev.tourRunning && !s.tourRunning) closeTourChrome();
    });
  }, []);

  useExternalSync(() => {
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
    tourResolved: tours.tourResolved,
    dismissTour: tours.dismissTour,
    handleTourPrev: tours.handleTourPrev,
    handleTourNext,
  };
}

export type TourSession = ReturnType<typeof useTourSession>;
