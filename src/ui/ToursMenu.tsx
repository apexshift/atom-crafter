import type { CSSProperties } from 'react';
import { TOURS } from '../../shared/tours/tours.ts';
import PopupSurface from './PopupSurface.tsx';

interface ToursMenuProps {
  completedIds: ReadonlySet<string>;
  onStart: (tourId: string) => void;
  onReset: () => void;
  style?: CSSProperties;
}

export default function ToursMenu({ completedIds, onStart, onReset, style }: ToursMenuProps) {
  return (
    <PopupSurface className="tours-menu" style={style}>
      <h3 className="tours-menu__header">Tours</h3>
      <ul className="tours-menu__list">
        {TOURS.map((tour) => {
          const isStub = tour.steps.length === 0;
          const isComplete = completedIds.has(tour.id);
          return (
            <li key={tour.id}>
              <button
                className={['tours-menu__item', isStub ? 'is-muted' : '', isComplete ? 'is-complete' : ''].filter(Boolean).join(' ')}
                data-tour-id={tour.id}
                disabled={isStub}
                onClick={() => onStart(tour.id)}
              >
                <span className="tours-menu__label">
                  {isComplete ? '✓ ' : ''}{tour.label}
                </span>
                {tour.description && (
                  <span className="tours-menu__description">{tour.description}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <hr className="tours-menu__divider" />
      <button
        className="tours-menu__reset"
        data-tours-reset
        onClick={onReset}
      >
        Reset all tours
      </button>
    </PopupSurface>
  );
}
