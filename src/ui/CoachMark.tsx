import React, { useRef, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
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
  onPrev: () => void;
  onNext: () => void;
  onDismiss: () => void;
}

function CoachMarkContent({ step, stepIndex, totalSteps, fallbackMessage, onPrev, onNext, onDismiss }: ContentProps) {
  return (
    <>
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
    </>
  );
}

// Same placement algorithm as Tooltip.tsx: getBoundingClientRect, side-flip,
// viewport clamp. Avoids floating-ui for elements that fill the viewport
// (e.g. canvas) where flip/shift middleware both fail simultaneously.
function useCoachMarkPlacement(
  reference: Element | null,
  cardRef: React.RefObject<HTMLDivElement | null>,
  arrowRef: React.RefObject<HTMLDivElement | null>,
) {
  const place = useCallback(() => {
    const anchor = reference;
    const card = cardRef.current;
    if (!anchor || !card) return;

    const r = anchor.getBoundingClientRect();
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const GAP = 12;
    const MARGIN = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const roomBelow = vh - r.bottom - GAP - MARGIN;
    const roomAbove = r.top - GAP - MARGIN;

    // Prefer below; flip to above when there's more room there.
    const side: 'top' | 'bottom' = roomAbove > roomBelow && roomAbove >= ch ? 'top' : 'bottom';

    let top = side === 'bottom' ? r.bottom + GAP : r.top - GAP - ch;
    let left = r.left + r.width / 2 - cw / 2;

    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - cw));
    top  = Math.max(MARGIN, Math.min(top,  vh - MARGIN - ch));

    card.style.left = `${left}px`;
    card.style.top  = `${top}px`;
    card.dataset.side = side;

    // Arrow: centred on the edge facing the anchor.
    const arrow = arrowRef.current;
    if (arrow) {
      const arrowLeft = Math.max(8, Math.min(r.left + r.width / 2 - left - 6, cw - 20));
      arrow.style.left = `${arrowLeft}px`;
    }
  }, [reference, cardRef, arrowRef]);

  useLayoutEffect(() => {
    if (!reference) return;
    place();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    if (cardRef.current) ro?.observe(cardRef.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [reference, place, cardRef]);
}

export default function CoachMark({ step, stepIndex, totalSteps, reference, fallback, onPrev, onNext, onDismiss }: CoachMarkProps) {
  const cardRef  = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);

  useCoachMarkPlacement(reference, cardRef, arrowRef);

  if (!reference && !fallback) return null;

  if (!reference) {
    return (
      <div role="dialog" className="coach-mark coach-mark--fallback">
        <div className="coach-mark__card">
          <CoachMarkContent step={step} stepIndex={stepIndex} totalSteps={totalSteps} fallbackMessage={fallback} onPrev={onPrev} onNext={onNext} onDismiss={onDismiss} />
        </div>
      </div>
    );
  }

  return createPortal(
    <div ref={cardRef} role="dialog" className="coach-mark coach-mark--anchored">
      <div className="coach-mark__card">
        <CoachMarkContent step={step} stepIndex={stepIndex} totalSteps={totalSteps} onPrev={onPrev} onNext={onNext} onDismiss={onDismiss} />
      </div>
      <div ref={arrowRef} className="coach-mark__arrow" />
    </div>,
    document.body,
  );
}
