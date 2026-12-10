import React, { useRef, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { TourStep } from '../../../shared/tours/tours.ts';
import { acceleratorFor } from '../../../shared/shortcuts/registry.ts';
import { acceleratorParts } from '../../../shared/shortcuts/acceleratorParts.ts';
import { ipc } from '../../platform/ipc.ts';
import KeycapChip from '../shortcuts/KeycapChip.tsx';
import './CoachMark.css';

interface CoachMarkProps {
  step: TourStep;
  stepIndex: number;
  totalSteps: number;
  reference: Element | null;
  /** Element that receives the gradient ring (defaults to reference). */
  ringReference?: Element | null;
  /** Shown in the hint banner when anchored to altTarget. */
  fallback?: string;
  onPrev: () => void;
  onNext: () => void;
  onDismiss: () => void;
}

// Placement: same getBoundingClientRect + side-flip + clamp algorithm as Tooltip.tsx,
// extended with left/right axis support for panel-adjacent cards.
function useCoachMarkPlacement(
  reference: Element | null,
  cardRef: React.RefObject<HTMLDivElement | null>,
  arrowRef: React.RefObject<HTMLDivElement | null>,
  preferSide?: TourStep['cardSide'],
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

    let side: 'top' | 'bottom' | 'left' | 'right';
    let top: number;
    let left: number;

    if (preferSide === 'left' || preferSide === 'right') {
      const roomRight = vw - r.right - MARGIN;
      const roomLeft  = r.left - MARGIN;
      if (preferSide === 'right') {
        side = roomRight >= cw ? 'right' : (roomLeft >= cw ? 'left' : 'right');
      } else {
        side = roomLeft >= cw ? 'left' : (roomRight >= cw ? 'right' : 'left');
      }
      left = side === 'right' ? r.right : r.left - cw;
      top  = r.top + r.height / 2 - ch / 2;
    } else {
      const roomBelow = vh - r.bottom - GAP - MARGIN;
      const roomAbove = r.top - GAP - MARGIN;
      side = (preferSide === 'top' || (roomAbove > roomBelow && roomAbove >= ch)) ? 'top' : 'bottom';
      top  = side === 'bottom' ? r.bottom + GAP : r.top - GAP - ch;
      left = r.left + r.width / 2 - cw / 2;
    }

    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - cw));
    top  = Math.max(MARGIN, Math.min(top,  vh - MARGIN - ch));

    card.style.left = `${left}px`;
    card.style.top  = `${top}px`;
    card.dataset.side = side;

    const arrow = arrowRef.current;
    if (arrow) {
      if (side === 'left' || side === 'right') {
        arrow.style.left = '';
        const arrowTop = Math.max(8, Math.min(r.top + r.height / 2 - top - 6, ch - 20));
        arrow.style.top = `${arrowTop}px`;
      } else {
        arrow.style.top = '';
        const arrowLeft = Math.max(8, Math.min(r.left + r.width / 2 - left - 6, cw - 20));
        arrow.style.left = `${arrowLeft}px`;
      }
    }
  }, [reference, cardRef, arrowRef, preferSide]);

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

// Tracks the target element's bounding rect and keeps the highlight ring in sync.
function useHighlightPlacement(
  reference: Element | null,
  ringRef: React.RefObject<HTMLDivElement | null>,
) {
  const place = useCallback(() => {
    const anchor = reference;
    const ring = ringRef.current;
    if (!anchor || !ring) return;
    const r = anchor.getBoundingClientRect();
    ring.style.left   = `${r.left   - 3}px`;
    ring.style.top    = `${r.top    - 3}px`;
    ring.style.width  = `${r.width  + 6}px`;
    ring.style.height = `${r.height + 6}px`;
  }, [reference, ringRef]);

  useLayoutEffect(() => {
    if (!reference) return;
    place();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    ro?.observe(reference);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [reference, place]);
}

function HintBanner({ message, shortcutId }: { message?: string; shortcutId?: string }) {
  const parts = shortcutId ? acceleratorParts(acceleratorFor(shortcutId) ?? '', ipc.platform) : [];
  if (!message && parts.length === 0) return null;
  return (
    <div className="coach-mark__hint">
      {message && <span className="coach-mark__hint-text">{message}</span>}
      {parts.length > 0 && <KeycapChip parts={parts} />}
    </div>
  );
}

function CoachMarkContent({
  step,
  stepIndex,
  totalSteps,
  fallback,
  onPrev,
  onNext,
  onDismiss,
}: {
  step: TourStep;
  stepIndex: number;
  totalSteps: number;
  fallback?: string;
  onPrev: () => void;
  onNext: () => void;
  onDismiss: () => void;
}) {
  return (
    <>
      <div className="coach-mark__header">
        <span className="coach-mark__step">Step {stepIndex + 1} of {totalSteps}</span>
        <button className="coach-mark__dismiss-x" onClick={onDismiss} aria-label="Dismiss tour">✕</button>
      </div>
      {(fallback || step.shortcutId) && <HintBanner message={fallback} shortcutId={step.shortcutId} />}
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

export default function CoachMark({ step, stepIndex, totalSteps, reference, ringReference, fallback, onPrev, onNext, onDismiss }: CoachMarkProps) {
  const cardRef  = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);
  const ringRef  = useRef<HTMLDivElement>(null);

  useCoachMarkPlacement(reference, cardRef, arrowRef, step.cardSide);
  useHighlightPlacement(ringReference ?? reference, ringRef);

  if (!reference) return null;

  return createPortal(
    <>
      {/* Animated gradient highlight ring around the target element */}
      <div ref={ringRef} className="tour-highlight" aria-hidden="true" />

      {/* Floating coach mark card */}
      <div ref={cardRef} role="dialog" className="coach-mark coach-mark--anchored">
        <div className="coach-mark__card">
          <CoachMarkContent
            step={step}
            stepIndex={stepIndex}
            totalSteps={totalSteps}
            fallback={fallback}
            onPrev={onPrev}
            onNext={onNext}
            onDismiss={onDismiss}
          />
        </div>
        <div ref={arrowRef} className="coach-mark__arrow" />
      </div>
    </>,
    document.body,
  );
}
