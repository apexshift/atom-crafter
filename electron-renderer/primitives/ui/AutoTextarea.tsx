import React, { useRef } from 'react';
import type { TextareaHTMLAttributes } from 'react';
import { useBeforePaint, useObserver } from '../../framework/index.ts';

// Textarea that grows and shrinks to fit its content. Height tracks the
// value on every change (and on width changes via ResizeObserver, since
// wrapping depends on width).

export interface AutoTextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> {
  value: string;
  minRows?: number;
}

export default function AutoTextarea({ value, minRows = 2, style, ...props }: AutoTextareaProps): React.JSX.Element {
  const ref = useRef<HTMLTextAreaElement>(null);

  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    // +2 accounts for the 1px top/bottom borders (border-box sizing).
    el.style.height = el.scrollHeight + 2 + 'px';
  };

  useBeforePaint(fit, [value]);

  useObserver('resize', () => ref.current, fit);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      style={{ overflow: 'hidden', resize: 'none', ...style }}
      {...props}
    />
  );
}
