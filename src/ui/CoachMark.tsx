import { useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  useFloating,
  offset,
  flip,
  shift,
  arrow,
  autoUpdate,
} from '@floating-ui/react';
import type { TourStep } from '../../shared/tours/tours.ts';
import PopupSurface from './PopupSurface.tsx';
import Button from './Button.tsx';

interface CoachMarkProps {
  step: TourStep;
  stepIndex: number;
  totalSteps: number;
  reference: Element | null;
  fallback?: string;
  onPrev: () => void;
  onNext: () => void;
  onDismiss: () => void;
}

export default function CoachMark({
  step,
  stepIndex,
  totalSteps,
  reference,
  fallback,
  onPrev,
  onNext,
  onDismiss,
}: CoachMarkProps) {
  const arrowRef = useRef<HTMLDivElement>(null);

  const { refs, floatingStyles } = useFloating({
    elements: { reference },
    placement: 'bottom',
    middleware: [
      offset(12),
      flip(),
      shift({ padding: 8 }),
      arrow({ element: arrowRef }),
    ],
    whileElementsMounted: autoUpdate,
  });

  if (!reference && !fallback) return null;

  const controls = (
    <>
      {stepIndex > 0 && <Button onClick={onPrev}>Prev</Button>}
      {stepIndex < totalSteps - 1 && <Button onClick={onNext}>Next</Button>}
      <Button onClick={onDismiss}>Dismiss</Button>
    </>
  );

  if (!reference) {
    return (
      <div role="dialog" className="coach-mark coach-mark--fallback">
        <PopupSurface>
          <p className="coach-mark__fallback-message">{fallback}</p>
          <h3 className="coach-mark__title">{step.title}</h3>
          <p className="coach-mark__body">{step.body}</p>
          <div className="coach-mark__controls">{controls}</div>
        </PopupSurface>
      </div>
    );
  }

  return createPortal(
    <div
      ref={refs.setFloating}
      role="dialog"
      className="coach-mark"
      style={floatingStyles}
    >
      <PopupSurface>
        <h3 className="coach-mark__title">{step.title}</h3>
        <p className="coach-mark__body">{step.body}</p>
        <div className="coach-mark__controls">{controls}</div>
        <div ref={arrowRef} className="coach-mark__arrow" />
      </PopupSurface>
    </div>,
    document.body,
  );
}
