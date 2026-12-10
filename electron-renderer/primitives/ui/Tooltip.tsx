// The one custom tooltip (#161, #340). Hover or focus shows it after a delay;
// it is portaled to <body> so no ancestor's overflow clips it, and placed with
// getBoundingClientRect directly — no floating-ui React hooks. One skin, in
// Tooltip.css, reading only --tooltip-* tokens. ShortcutTooltip is a consumer.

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
import { TOOLTIP_CONTENT_DELAY, TOOLTIP_CLOSE_DELAY } from '../../shortcuts/tooltipTimings.ts';
import './Tooltip.css';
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
export type TooltipSide  = 'top' | 'right' | 'bottom' | 'left';
export type TooltipAlign = 'start' | 'center' | 'end';

interface TooltipProps {
  children: ReactElement;
  content: ReactNode;
  side?: TooltipSide;
  align?: TooltipAlign;
  delay?: number | { open: number; close: number };
  onOpenChange?: (open: boolean, source: TooltipSource) => void;
  id?: string;
}

export default function Tooltip({
  children,
  content,
  side = 'right',
  align = 'start',
  delay,
  onOpenChange: onChangeProp,
}: TooltipProps) {
  // Wraps children in a display:contents span so we have a stable DOM anchor
  // without altering layout. firstElementChild gives us the real element rect.
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const group = useContext(DelayGroupCtx);

  const openDelay = typeof delay === 'object' ? delay.open : (delay ?? TOOLTIP_CONTENT_DELAY);
  const closeDelay = typeof delay === 'object' ? delay.close : TOOLTIP_CLOSE_DELAY;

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
    const need = (s: Side) => (s === 'left' || s === 'right' ? tw : th);

    let resolvedSide: Side = side;
    if (room[resolvedSide] < need(resolvedSide)) {
      const flipped = opposite[resolvedSide];
      if (room[flipped] >= need(resolvedSide) || room[flipped] > room[resolvedSide]) resolvedSide = flipped;
    }

    let left: number;
    let top: number;
    if (resolvedSide === 'left' || resolvedSide === 'right') {
      left = resolvedSide === 'right' ? r.right + GAP : r.left - GAP - tw;
      top = align === 'center' ? r.top + r.height / 2 - th / 2
          : align === 'end'    ? r.bottom - th
          : r.top;
    } else {
      top = resolvedSide === 'bottom' ? r.bottom + GAP : r.top - GAP - th;
      left = align === 'center' ? r.left + r.width / 2 - tw / 2
           : align === 'end'    ? r.right - tw
           : r.left;
    }
    left = Math.max(MARGIN, Math.min(left, vw - MARGIN - tw));
    top = Math.max(MARGIN, Math.min(top, vh - MARGIN - th));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [side, align]);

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
    openedBy.current = source;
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

  // A mouse press focuses the control right after `pointerdown` dismissed the
  // tooltip; that focus must not bring it back. Only keyboard focus opens it.
  const pressed = useRef(false);

  const handleFocus = useCallback(() => {
    if (pressed.current) return;
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    doOpen('focus');
  }, [doOpen]);

  const handleBlur = useCallback(() => doClose(), [doClose]);

  // Leave events alone strand a tooltip: the anchor re-renders as another node
  // while the pointer is over it, a menu opens on top, the panel scrolls under
  // it, the window loses focus. So while it is open, a press, a scroll, a blur
  // or Escape drops it, and a hover-opened one also drops as soon as the
  // pointer is anywhere but on the anchor (or the anchor is gone).
  const openedBy = useRef<TooltipSource>('hover');
  useEffect(() => {
    if (!open) return;
    const anchorGone = () => {
      const a = wrapRef.current?.firstElementChild;
      return !a || !a.isConnected;
    };
    const away = (event: Event) => {
      const a = wrapRef.current?.firstElementChild;
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (openedBy.current === 'hover' && (!a || !a.isConnected || !a.contains(event.target as Node))) doClose();
    };
    const close = () => doClose();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') doClose(); };
    const onScroll = () => { if (anchorGone()) doClose(); };
    document.addEventListener('pointermove', away, true);
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', onKey, true); // widget-local: Escape dismisses the open tooltip.
    window.addEventListener('blur', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointermove', away, true);
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, doClose]);

  // Native event listeners on the child element. This approach works in both
  // the browser and jsdom test environment, bypassing React's synthetic event
  // delegation which uses different underlying events (mouseover vs mouseenter).
  useEffect(() => {
    const el = wrapRef.current?.firstElementChild;
    if (!el) return;
    const cancelPending = () => { // a press before the delay ends: no tooltip
      clearTimeout(openTimer.current);
      pressed.current = true;
      setTimeout(() => { pressed.current = false; }, 0);
    };
    el.addEventListener('pointerdown', cancelPending);
    el.addEventListener('pointerenter', handlePointerEnter);
    el.addEventListener('pointerleave', handlePointerLeave);
    // eslint-disable-next-line local/no-unvalidated-assertion
    el.addEventListener('focus', handleFocus as EventListener);
    // eslint-disable-next-line local/no-unvalidated-assertion
    el.addEventListener('blur', handleBlur as EventListener);
    return () => {
      el.removeEventListener('pointerdown', cancelPending);
      el.removeEventListener('pointerenter', handlePointerEnter);
      el.removeEventListener('pointerleave', handlePointerLeave);
      // eslint-disable-next-line local/no-unvalidated-assertion
      el.removeEventListener('focus', handleFocus as EventListener);
      // eslint-disable-next-line local/no-unvalidated-assertion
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
        <div ref={tooltipRef} className="tooltip" style={{ position: 'fixed', top: 0, left: 0 }} role="tooltip">
          {content}
        </div>,
        document.body,
      )}
    </>
  );
}
