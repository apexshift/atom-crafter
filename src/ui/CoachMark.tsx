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
import './CoachMark.css';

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

interface ContentProps {
  step: TourStep;
  stepIndex: number;
  totalSteps: number;
  fallbackMessage?: string;
  arrowRef?: React.Ref<HTMLDivElement>;
  arrowX?: number;
  arrowY?: number;
  staticSide?: string;
  onPrev: () => void;
  onNext: () => void;
  onDismiss: () => void;
}

function CoachMarkContent({
  step,
  stepIndex,
  totalSteps,
  fallbackMessage,
  arrowRef,
  arrowX,
  arrowY,
  staticSide,
  onPrev,
  onNext,
  onDismiss,
}: ContentProps) {
  return (
    <div className="coach-mark__card">
      <div className="coach-mark__header">
        <span className="coach-mark__step">Step {stepIndex + 1} of {totalSteps}</span>
        <button className="coach-mark__dismiss-x" onClick={onDismiss} aria-label="Dismiss tour">✕</button>
      </div>
      {fallbackMessage && <p className="coach-mark__fallback">{fallbackMessage}</p>}
      <h3 className="coach-mark__title">{step.title}</h3>
      <p className="coach-mark__body">{step.body}</p>
      <div className="coach-mark__controls">
        {stepIndex > 0 && (
          <button className="coach-mark__btn coach-mark__btn--ghost" onClick={onPrev}>← Prev</button>
        )}
        <div className="coach-mark__controls-right">
          {stepIndex < totalSteps - 1 ? (
            <button className="coach-mark__btn coach-mark__btn--primary" onClick={onNext}>Next →</button>
          ) : (
            <button className="coach-mark__btn coach-mark__btn--primary" onClick={onDismiss}>Done</button>
          )}
        </div>
      </div>
      {arrowRef && (
        <div
          ref={arrowRef}
          className="coach-mark__arrow"
          style={{
            left: arrowX != null ? arrowX : '',
            top: arrowY != null ? arrowY : '',
            [staticSide ?? 'bottom']: -5,
          }}
        />
      )}
    </div>
  );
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

  const { refs, floatingStyles, middlewareData, placement } = useFloating({
    elements: { reference },
    placement: 'bottom',
    middleware: [
      offset(12),
      flip(),
      shift({ padding: 12 }),
      arrow({ element: arrowRef }),
    ],
    whileElementsMounted: reference ? autoUpdate : undefined,
  });

  if (!reference && !fallback) return null;

  const staticSide = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' }[
    placement.split('-')[0] as 'top' | 'right' | 'bottom' | 'left'
  ];

  if (!reference) {
    return (
      <div role="dialog" className="coach-mark coach-mark--fallback">
        <CoachMarkContent
          step={step}
          stepIndex={stepIndex}
          totalSteps={totalSteps}
          fallbackMessage={fallback}
          onPrev={onPrev}
          onNext={onNext}
          onDismiss={onDismiss}
        />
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
      <CoachMarkContent
        step={step}
        stepIndex={stepIndex}
        totalSteps={totalSteps}
        arrowRef={arrowRef}
        arrowX={middlewareData.arrow?.x}
        arrowY={middlewareData.arrow?.y}
        staticSide={staticSide}
        onPrev={onPrev}
        onNext={onNext}
        onDismiss={onDismiss}
      />
    </div>,
    document.body,
  );
}
