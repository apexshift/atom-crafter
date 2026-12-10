import React from 'react';
import { HelpCircleIcon } from '../icons/index.ts';
import Tooltip from './Tooltip.tsx';
import { TOOLTIP_HINT_DELAY } from '../../shortcuts/tooltipTimings.ts';

// The "?" beside a prop's name, showing that prop's own documentation — the
// comment written above it in the component's `interface Props`.

export interface PropDocHintProps {
  text?: string;
}

export default function PropDocHint({ text }: PropDocHintProps): React.JSX.Element | null {
  if (!text) return null;

  return (
    <Tooltip content={text} side="right" delay={TOOLTIP_HINT_DELAY}>
      <span
        className="prop-tip-icon"
        tabIndex={0}
        role="note"
        aria-label={text}
      >
        <HelpCircleIcon size={13} />
      </span>
    </Tooltip>
  );
}
