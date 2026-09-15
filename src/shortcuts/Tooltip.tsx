// Tooltip positioning primitive (#161).
// Knows nothing about the shortcut registry. Provides anchor tracking,
// arrow, flip, shift, portal and delay-group integration. The four
// hand-rolled content tooltips can move here later without this ticket.
//
// Import tokens.css directly so the CSS variables are available regardless
// of whether StylePanel has mounted.

import React, { useRef, useState, cloneElement } from 'react';
import {
  useFloating,
  useHover,
  useFocus,
  useDismiss,
  useRole,
  useInteractions,
  useDelayGroup,
  FloatingPortal,
  FloatingArrow,
  arrow,
  autoUpdate,
  flip,
  shift,
  offset,
  type Placement,
  type OpenChangeReason,
} from '@floating-ui/react';
import '../style-panel/tokens.css';

export { FloatingDelayGroup } from '@floating-ui/react';

export type TooltipSource = 'hover' | 'focus';

interface TooltipProps {
  /** The trigger element. Must accept ref, pointer and focus event handlers. */
  children: React.ReactElement;
  /** Floating content. When null/undefined the floating element is not rendered. */
  content: React.ReactNode;
  placement?: Placement;
  /** Delay when not inside a FloatingDelayGroup. */
  delay?: number | { open: number; close: number };
  /** Called whenever the tooltip opens or closes, with the interaction source. */
  onOpenChange?: (open: boolean, source: TooltipSource) => void;
  /** Stable id for FloatingDelayGroup — pass commandId or similar. */
  id?: string;
}

export default function Tooltip({
  children,
  content,
  placement = 'right-start',
  delay,
  onOpenChange: onOpenChangeProp,
  id = '',
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const arrowRef = useRef<SVGSVGElement>(null);

  const handleOpenChange = (
    nextOpen: boolean,
    _event: Event | undefined,
    reason: OpenChangeReason | undefined,
  ) => {
    const source: TooltipSource = reason === 'focus' ? 'focus' : 'hover';
    setOpen(nextOpen);
    onOpenChangeProp?.(nextOpen, source);
  };

  const { refs, floatingStyles, context } = useFloating({
    placement,
    strategy: 'fixed',
    open,
    onOpenChange: handleOpenChange,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip(),
      shift({ padding: 8 }),
      arrow({ element: arrowRef }),
    ],
  });

  // useDelayGroup registers this tooltip with any wrapping FloatingDelayGroup.
  // timeoutMs > 0 means we're inside a real group and should use the group delay
  // (which handles warm-up). Otherwise fall back to the delay prop.
  const groupCtx = useDelayGroup(context, { id });
  const hoverDelay = groupCtx.timeoutMs > 0 ? groupCtx.delay : delay;

  const hover  = useHover(context,   { delay: hoverDelay, move: false });
  const focus  = useFocus(context);
  const dismiss = useDismiss(context);
  const role   = useRole(context, { role: 'tooltip' });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    hover,
    focus,
    dismiss,
    role,
  ]);

  return (
    <>
      {cloneElement(children, getReferenceProps({ ref: refs.setReference, ...(children.props as object) }))}
      {open && content != null && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={floatingStyles}
            className="s-tooltip"
            {...getFloatingProps()}
          >
            {content}
            <FloatingArrow ref={arrowRef} context={context} className="s-tooltip-arrow" />
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
