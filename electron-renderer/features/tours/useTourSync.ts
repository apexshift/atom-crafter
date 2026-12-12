// consumer: tour DOM resolution and IPC/keyboard effects, mounted once by App.tsx.
import { useCallback, useMemo } from 'react';
import { useBeforePaint, useExternalSync, useSubscription } from '../../framework/index.ts';
import { ipc } from '../../platform/ipc.ts';
import { BY_ID as TOUR_BY_ID } from '../../../shared/tours/tours.ts';
import { BY_ID as SHORTCUTS_BY_ID } from '../../../shared/shortcuts/registry.ts';
import { resolveStep, isFirstLaunch } from './tourEngine.ts';
import { useTourStore, _tourCompletionStore } from '../../client/tours/useTourStore.ts';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore.ts';
import { usePageStore } from '../../client/page/usePageStore.ts';
import { TOURS_TAB } from '../../primitives/ui/managerViewIds.ts';

export type TourSyncDeps = {
  insertOpen: boolean;
};

export function useTourSync({ insertOpen }: TourSyncDeps) {
  const {
    tourRunning,
    activeTourId,
    tourStepIndex,
    tourDomTick,
    setTourResolved,
    bumpTourDomTick,
  } = useTourStore();

  // DOM-visible query — only counts elements with non-zero layout.
  const tourQueryFn = useCallback((selector: string): Element | null => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return (rect.width > 0 && rect.height > 0) ? el : null;
  }, []);

  // Menu item. The key (⇧⌘T) is owned by Panel.Rail, like the other manager
  // tabs, so it toggles while typing and while a dialog is open.
  useSubscription(
    () =>
      ipc.menu.on('showTours', () => {
        useWorkspaceStore.getState().toggleView('manager', TOURS_TAB);
      }),
    [],
  );

  // Auto-start Getting Started tour on first launch.
  useSubscription(() => {
    const startOnFirstLaunch = () => {
      if (isFirstLaunch(_tourCompletionStore)) useTourStore.getState().startTour('gettingStarted');
    };
    if (usePageStore.getState().currentPage !== null) startOnFirstLaunch();
    return usePageStore.subscribe((s, prev) => {
      if (s.currentPage !== null && prev.currentPage === null) startOnFirstLaunch();
    });
  }, []);

  // When a step resolves to its altTarget (panel is closed), fire the step's
  // shortcut so the panel opens and the card can re-anchor on the next render.
  useExternalSync(() => {
    if (!tourRunning || !activeTourId) return;
    const tour = TOUR_BY_ID[activeTourId];
    if (!tour || tourStepIndex >= tour.steps.length) return;
    const currentStep = tour.steps[tourStepIndex];
    const resolution = resolveStep(tour, tourStepIndex, tourQueryFn, _tourCompletionStore);
    if (resolution.kind !== 'anchored' || !resolution.hint) return;
    const shortcutId = currentStep?.shortcutId;
    if (!shortcutId || shortcutId === 'insert') return;
    const entry = SHORTCUTS_BY_ID[shortcutId];
    const keyStr = entry?.keys[0];
    if (!keyStr) return;
    const parts = keyStr.split('+');
    const rawKey = parts[parts.length - 1] ?? '';
    const mods = parts.slice(0, -1);
    const isMac = ipc.platform === 'darwin';
    const keyValue = rawKey.length === 1 ? rawKey.toLowerCase() : rawKey;
    window.dispatchEvent(new KeyboardEvent('keydown', {
      ...(keyValue && { key: keyValue }),
      bubbles: true,
      cancelable: true,
      metaKey: mods.some((m) => m === 'Cmd' || (m === 'CmdOrCtrl' && isMac)),
      ctrlKey: mods.some((m) => m === 'Ctrl' || (m === 'CmdOrCtrl' && !isMac)),
      shiftKey: mods.includes('Shift'),
      altKey: mods.includes('Alt'),
    }));
    bumpTourDomTick();
  }, [tourRunning, activeTourId, tourStepIndex, tourQueryFn, bumpTourDomTick]);

  // Resolve the active tour step post-commit so DOM queries see dynamically-
  // mounted elements (e.g. the insert palette). insertOpen in deps ensures we
  // re-resolve once the palette is in the DOM.
  useBeforePaint(() => {
    if (!tourRunning || !activeTourId) { setTourResolved(null); return; }
    const tour = TOUR_BY_ID[activeTourId];
    if (!tour || tourStepIndex >= tour.steps.length) { setTourResolved(null); return; }
    const resolution = resolveStep(tour, tourStepIndex, tourQueryFn, _tourCompletionStore);
    if (resolution.kind === 'complete') { setTourResolved(null); return; }
    const resolvedIndex = tour.steps.indexOf(resolution.step);
    const ringEl = resolution.step.ringTarget
      ? (tourQueryFn(resolution.step.ringTarget) ?? resolution.element)
      : resolution.element;
    setTourResolved({
      step: resolution.step,
      stepIndex: resolvedIndex >= 0 ? resolvedIndex : tourStepIndex,
      totalSteps: tour.steps.length,
      element: resolution.element,
      ringElement: ringEl,
      ...(resolution.hint !== undefined && { hint: resolution.hint }),
    });
  }, [tourRunning, activeTourId, tourStepIndex, tourQueryFn, insertOpen, tourDomTick, setTourResolved]);

  const handleTourNext = useMemo(
    () => () => useTourStore.getState().handleTourNext(tourQueryFn),
    [tourQueryFn],
  );

  return { tourQueryFn, handleTourNext };
}
