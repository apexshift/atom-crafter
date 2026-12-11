// The one custom tooltip (#161, #340). Hover or focus shows it after a delay;
// it is portaled to <body> so no ancestor's overflow clips it, and placed with
// getBoundingClientRect directly — no floating-ui React hooks. One skin, in
// Tooltip.css, reading only --tooltip-* tokens. ShortcutTooltip is a consumer.

import React, {
  useState,
  useRef,
  useCallback,
  createContext,
  useContext,
  type ReactNode,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { TOOLTIP_CONTENT_DELAY, TOOLTIP_CLOSE_DELAY } from './tooltipTimings.ts';
import { delay as after, useBeforePaint, useDomListener, useExternalSync, useObserver, type Cancel } from '../../framework/index.ts';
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
  const cancelWarm = useRef<Cancel | undefined>(undefined);
  const opts = useRef({ delay, timeoutMs });
  opts.current = { delay, timeoutMs };

  const ctx = useRef<GroupCtxShape>({
    getOpenDelay: () => (isWarm.current ? 0 : opts.current.delay.open),
    notifyClosed: () => {
      isWarm.current = true;
      cancelWarm.current?.();
      cancelWarm.current = after(() => {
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
  const cancelOpen = useRef<Cancel | undefined>(undefined);
  const cancelClose = useRef<Cancel | undefined>(undefined);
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

  useBeforePaint(place, [open, place, content]);
  useObserver('resize', () => (open ? tooltipRef.current : null), place, { deps: [open] });
  useDomListener(() => (open ? window : null), 'resize', place, { deps: [open] });

  const doOpen = useCallback((source: TooltipSource) => {
    cancelClose.current?.();
    openedBy.current = source;
    setOpen(true);
    onChangeProp?.(true, source);
  }, [onChangeProp]);

  const doClose = useCallback(() => {
    cancelOpen.current?.();
    setOpen(false);
    onChangeProp?.(false, 'hover');
    group?.notifyClosed();
  }, [onChangeProp, group]);

  const handlePointerEnter = () => {
    cancelClose.current?.();
    cancelOpen.current = after(() => doOpen('hover'), group ? group.getOpenDelay() : openDelay);
  };

  const handlePointerLeave = () => {
    cancelOpen.current?.();
    cancelClose.current = after(doClose, closeDelay);
  };

  useExternalSync(() => () => {
    cancelOpen.current?.();
    cancelClose.current?.();
  }, []);

  // A mouse press focuses the control right after `pointerdown` dismissed the
  // tooltip; that focus must not bring it back. Only keyboard focus opens it.
  const pressed = useRef(false);

  const handleFocus = () => {
    if (pressed.current) return;
    cancelOpen.current?.();
    doOpen('focus');
  };

  // Leave events alone strand a tooltip: the anchor re-renders as another node
  // while the pointer is over it, a menu opens on top, the panel scrolls under
  // it, the window loses focus. So while it is open, a press, a scroll, a blur
  // or Escape drops it, and a hover-opened one also drops as soon as the
  // pointer is anywhere but on the anchor (or the anchor is gone).
  const openedBy = useRef<TooltipSource>('hover');
  const anchor = () => wrapRef.current?.firstElementChild;
  const whileOpen = <T,>(target: T) => (open ? target : null);
  useDomListener(
    () => whileOpen(document),
    'pointermove',
    (event) => {
      const a = anchor();
      if (openedBy.current === 'hover' && (!a || !a.isConnected || !(event.target instanceof Node) || !a.contains(event.target))) doClose();
    },
    { capture: true, deps: [open] },
  );
  useDomListener(() => whileOpen(document), 'pointerdown', doClose, { capture: true, deps: [open] });
  // widget-local: Escape dismisses the open tooltip.
  useDomListener(
    () => whileOpen(document),
    'keydown',
    (event) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') doClose();
    },
    { capture: true, deps: [open] },
  );
  useDomListener(() => whileOpen(window), 'blur', doClose, { deps: [open] });
  useDomListener(
    () => whileOpen(window),
    'scroll',
    () => {
      place();
      const a = anchor();
      if (!a || !a.isConnected) doClose();
    },
    { capture: true, deps: [open] },
  );

  // Native event listeners on the child element. This approach works in both
  // the browser and jsdom test environment, bypassing React's synthetic event
  // delegation which uses different underlying events (mouseover vs mouseenter).
  const anchorDeps = { deps: [children] };
  useDomListener(
    anchor,
    'pointerdown',
    () => {
      cancelOpen.current?.();
      pressed.current = true;
      after(() => { pressed.current = false; }, 0);
    },
    anchorDeps,
  );
  useDomListener(anchor, 'pointerenter', handlePointerEnter, anchorDeps);
  useDomListener(anchor, 'pointerleave', handlePointerLeave, anchorDeps);
  useDomListener(anchor, 'focus', handleFocus, anchorDeps);
  useDomListener(anchor, 'blur', doClose, anchorDeps);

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
