import './FluidBadge.css';
import React from 'react';
import Tooltip from './Tooltip.tsx';
import { TOOLTIP_INSTANT_DELAY } from '../shortcuts/tooltipTimings.ts';
import { ErrorIcon, WarningIcon } from '../icons/index.ts';
import type { FluidCheck } from '../tokens/fluid.ts';

// What a fluid clamp() costs a reader who zooms.
//
// The maths is in electron/cssVars.js; this is what it looks like. Two states,
// never both — a value that fails the ratio test shows only that, because
// fixing it is the same edit either way.
//
//   error    the value never reaches twice its size at 500% zoom (WCAG 1.4.4)
//   warning  the value ignores the reader's font size, or shrinks as it grows
//
// The error links to the article the rule comes from, so the badge is also the
// explanation. Both are reachable from the keyboard and say what they are to a
// screen reader — the message shows on focus as well as hover, since a
// hover-only warning is one more thing a keyboard reader cannot read.

const COPY: Record<'error' | 'warning', string> = {
  error: 'Does not reach 2x of its original size at a 500% zoom. Reduce difference between max and min variable size.',
  warning: 'Shrinks when increasing zoom. Increase difference between max and min viewport size.',
};

export interface FluidBadgeProps {
  fluid?: Pick<FluidCheck, 'status' | 'link'> | null;
}

export default function FluidBadge({ fluid }: FluidBadgeProps): React.JSX.Element | null {
  if (!fluid || fluid.status === 'ok') return null;
  const error = fluid.status === 'error';
  const message = COPY[fluid.status];
  const label = `${error ? 'Accessibility error' : 'Accessibility warning'}: ${message}`;
  const tipContent = (
    <>
      {message}
      {error && fluid.link && <span className="fluid-tip-more">Read why</span>}
    </>
  );
  const icon = <span className="fluid-badge-icon">{error ? <ErrorIcon /> : <WarningIcon />}</span>;

  // No `title`: the browser's own tooltip would say the same thing again, a
  // second later, somewhere else.
  const badge = error ? (
    <a
      className="fluid-badge is-error"
      href={fluid.link}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
    >
      {icon}
    </a>
  ) : (
    <span className="fluid-badge is-warning" tabIndex={0} role="img" aria-label={label}>
      {icon}
    </span>
  );

  return (
    <Tooltip content={tipContent} side="left" align="center" delay={TOOLTIP_INSTANT_DELAY}>
      {badge}
    </Tooltip>
  );
}
