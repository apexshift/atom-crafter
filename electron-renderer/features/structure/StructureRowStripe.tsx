import React from 'react';
import type { StyleStripe } from './rowStripe.ts';
import { stripeTooltip } from './rowStripe.ts';

export default function StructureRowStripe({
  stripe,
  onMoveInline,
}: {
  stripe: StyleStripe;
  onMoveInline?: (() => void) | undefined;
}) {
  if (stripe.kind === 'none') return null;
  const label = stripeTooltip(stripe);
  const move = stripe.kind === 'inline' && onMoveInline;
  return (
    <span className={`structure-stripe-hit is-${stripe.kind}`} aria-label={label}>
      <span className={`structure-stripe is-${stripe.kind}`} aria-hidden="true" />
      <span className="structure-stripe-tip" role="tooltip">
        {label}
        {move ? (
          <button
            type="button"
            className="structure-stripe-move"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onMoveInline?.();
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            Move to element class
          </button>
        ) : null}
      </span>
    </span>
  );
}
