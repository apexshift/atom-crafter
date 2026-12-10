// consumer: manager Tours view — tour list in the body, reset in the panel footer
import { useEffect } from 'react';
import { TOURS } from '../../../shared/tours/tours.ts';
import Button from '../../primitives/ui/Button.tsx';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { TOURS_TAB } from '../../primitives/ui/managerViewIds.ts';
import { useTourStore } from '../../client/tours/useTourStore.ts';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore.ts';

export function ToursPanel() {
  const completedIds = useTourStore((s) => s.completedTourIds);
  const view = useWorkspaceStore((s) => s.manager.view);
  const startTour = useTourStore((s) => s.startTour);
  const resetTours = useTourStore((s) => s.resetTours);

  useEffect(() => {
    if (view === TOURS_TAB) useTourStore.getState().reloadCompleted();
  }, [view]);

  usePanelViewHead(
    undefined,
    undefined,
    <div className="tours-foot">
      <Button data-tours-reset onClick={() => resetTours()}>
        Reset all tours
      </Button>
    </div>,
  );

  return (
    <ul className="tours-list">
      {TOURS.map((tour) => {
        const isStub = tour.steps.length === 0;
        const isComplete = completedIds.has(tour.id);
        return (
          <li key={tour.id}>
            <Button
              className={['tours-list__item', isComplete ? 'is-complete' : ''].filter(Boolean).join(' ')}
              data-tour-id={tour.id}
              disabled={isStub}
              onClick={() => startTour(tour.id)}
            >
              <span className="tours-list__label">
                {isComplete ? '✓ ' : ''}
                {tour.label}
              </span>
              {tour.description ? (
                <span className="tours-list__description">{tour.description}</span>
              ) : null}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
