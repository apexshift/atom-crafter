// Tooltip positioning primitive (#161).
// Uses getBoundingClientRect + createPortal directly — no floating-ui React hooks.
// Import tokens.css directly so the CSS variables are available regardless
// of whether StylePanel has mounted.

import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  createContext,
  useContext,
  type ReactNode,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import '../style-panel/tokens.css';

// ---------------------------------------------------------------------------
// Delay-group — warm-up window shared across sibling tooltips
// ---------------------------------------------------------------------------

interface GroupCtxShape {
  getOpenDelay(): number;
  notifyClosed(): void;
}

const DelayGroupCtx = createContext<GroupCtxShape | null>(null);

interface FloatingDelayGroupProps {
  children: ReactNode;
  delay: { open: number; close: number };
  timeoutMs: number;
}

export function FloatingDelayGroup({ children, delay, timeoutMs }: FloatingDelayGroupProps) {
  const isWarm = useRef(false);
  const warmTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const opts = useRef({ delay, timeoutMs });
  opts.current = { delay, timeoutMs };

  const ctx = useRef<GroupCtxShape>({
    getOpenDelay: () => (isWarm.current ? 0 : opts.current.delay.open),
    notifyClosed: () => {
      isWarm.current = true;
      clearTimeout(warmTimer.current);
      warmTimer.current = setTimeout(() => {
        isWarm.current = false;
      }, opts.current.timeoutMs);
    },
  }).current;

  return <DelayGroupCtx.Provider value={ctx}>{children}</DelayGroupCtx.Provider>;
}

// ---------------------------------------------------------------------------
// Tooltip
// ---------------------------------------------------------------------------

export type TooltipSource = 'hover' | 'focus';
export type TooltipPlacement = 'right-start' | 'right' | 'left-start' | 'left' | 'bottom' | 'top';

interface TooltipProps {
  children: ReactElement;
  content: ReactNode;
  placement?: TooltipPlacement;
  delay?: number | { open: number; close: number };
  onOpenChange?: (open: boolean, source: TooltipSource) => void;
  id?: string;
  className?: string;
}

export default function Tooltip({
  children,
  content,
  placement = 'right-start',
  delay,
  onOpenChange: onChangeProp,
  className = 's-tooltip',
}: TooltipProps) {
  // Wraps children in a display:contents span so we have a stable DOM anchor
  // without altering layout. firstElementChild gives us the real element rect.
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const group = useContext(DelayGroupCtx);

  const openDelay = typeof delay === 'object' ? delay.open : (delay ?? 500);
  const closeDelay = typeof delay === 'object' ? delay.close : 200;

  // Place the tooltip against the viewport. Measured from the rendered element
  // (layout size, so the fade/translate animation doesn't skew it): flip to the
  // opposite side when the preferred one doesn't fit, then clamp on both axes.
  // Runs again whenever the tooltip resizes (stage 1 -> 2 grows it).
  const place = useCallback(() => {
    const anchor = wrapRef.current?.firstElementChild;
    const el = tooltipRef.current;
    if (!anchor || !el) return;
    const r = anchor.getBoundingClientRect();
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const GAP = 8;
    const MARGIN = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    type Side = 'left' | 'right' | 'top' | 'bottom';
    const opposite: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
    const room: Record<Side, number> = {
      left: r.left - GAP - MARGIN,
      right: vw - r.right - GAP - MARGIN,
      top: r.top - GAP - MARGIN,
      bottom: vh - r.bottom - GAP - MARGIN,
    };
    const need = (side: Side) => (side === 'left' || side === 'right' ? tw : th);

    let side = placement.split('-')[0] as Side;
    if (room[side] < need(side)) {
      const flipped = opposite[side];
      if (room[flipped] >= need(side) || room[flipped] > room[side]) side = flipped;
    }

    const centred = placement === 'left';
    let left: number;
    let top: number;
    if (side === 'left' || side === 'right') {
      left = side === 'right' ? r.right + GAP : r.left - GAP - tw;
      top = centred ? r.top + r.height / 2 - th / 2 : r.top;
    } else {
      top = side === 'bottom' ? r.bottom + GAP : r.top - GAP - th;
      left = r.left;
    }
    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - tw));
    top = Math.max(MARGIN, Math.min(top, vh - MARGIN - th));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const el = tooltipRef.current;
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(place) : null;
    if (el) ro?.observe(el);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      ro?.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place, content]);

  const doOpen = useCallback((source: TooltipSource) => {
    clearTimeout(closeTimer.current);
    setOpen(true);
    onChangeProp?.(true, source);
  }, [onChangeProp]);

  const doClose = useCallback(() => {
    clearTimeout(openTimer.current);
    setOpen(false);
    onChangeProp?.(false, 'hover');
    group?.notifyClosed();
  }, [onChangeProp, group]);

  const handlePointerEnter = useCallback(() => {
    clearTimeout(closeTimer.current);
    const d = group ? group.getOpenDelay() : openDelay;
    openTimer.current = setTimeout(() => doOpen('hover'), d);
  }, [openDelay, doOpen, group]);

  const handlePointerLeave = useCallback(() => {
    clearTimeout(openTimer.current);
    closeTimer.current = setTimeout(doClose, closeDelay);
  }, [closeDelay, doClose]);

  const handleFocus = useCallback(() => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    doOpen('focus');
  }, [doOpen]);

  const handleBlur = useCallback(() => doClose(), [doClose]);

  // Native event listeners on the child element. This approach works in both
  // the browser and jsdom test environment, bypassing React's synthetic event
  // delegation which uses different underlying events (mouseover vs mouseenter).
  useEffect(() => {
    const el = wrapRef.current?.firstElementChild;
    if (!el) return;
    el.addEventListener('pointerenter', handlePointerEnter);
    el.addEventListener('pointerleave', handlePointerLeave);
    el.addEventListener('focus', handleFocus as EventListener);
    el.addEventListener('blur', handleBlur as EventListener);
    return () => {
      el.removeEventListener('pointerenter', handlePointerEnter);
      el.removeEventListener('pointerleave', handlePointerLeave);
      el.removeEventListener('focus', handleFocus as EventListener);
      el.removeEventListener('blur', handleBlur as EventListener);
    };
  }, [handlePointerEnter, handlePointerLeave, handleFocus, handleBlur]);

  useEffect(() => () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
  }, []);

  return (
    <>
      <span ref={wrapRef} style={{ display: 'contents' }}>
        {children}
      </span>
      {open && content != null && createPortal(
        <div ref={tooltipRef} className={className} style={{ position: 'fixed', top: 0, left: 0 }} role="tooltip">
          {content}
        </div>,
        document.body,
      )}
    </>
  );
}
