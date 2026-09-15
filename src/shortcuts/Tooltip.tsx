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
  const [pos, setPos] = useState<React.CSSProperties>({ position: 'fixed', top: 0, left: 0 });
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const group = useContext(DelayGroupCtx);

  const openDelay = typeof delay === 'object' ? delay.open : (delay ?? 500);
  const closeDelay = typeof delay === 'object' ? delay.close : 200;

  const updatePos = useCallback(() => {
    const el = wrapRef.current?.firstElementChild;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const GAP = 8;
    if (placement.startsWith('right')) {
      setPos({ position: 'fixed', top: r.top, left: r.right + GAP });
    } else if (placement.startsWith('left')) {
      setPos({ position: 'fixed', top: r.top, left: r.left - GAP, transform: 'translateX(-100%)' });
    } else if (placement.startsWith('bottom')) {
      setPos({ position: 'fixed', top: r.bottom + GAP, left: r.left });
    } else {
      setPos({ position: 'fixed', top: r.top - GAP, left: r.left, transform: 'translateY(-100%)' });
    }
  }, [placement]);

  // Recompute position after open transitions to true (synchronously before paint).
  useLayoutEffect(() => {
    if (!open) return;
    updatePos();
    const onUpdate = () => updatePos();
    window.addEventListener('scroll', onUpdate, true);
    window.addEventListener('resize', onUpdate);
    return () => {
      window.removeEventListener('scroll', onUpdate, true);
      window.removeEventListener('resize', onUpdate);
    };
  }, [open, updatePos]);

  // Clamp the rendered tooltip to the viewport — runs after pos is applied so
  // the element has its real dimensions. Direct DOM write avoids a third render.
  useLayoutEffect(() => {
    if (!open || !tooltipRef.current) return;
    const el = tooltipRef.current;
    const tr = el.getBoundingClientRect();
    const MARGIN = 8;
    if (tr.right > window.innerWidth - MARGIN) {
      el.style.left = `${Math.max(MARGIN, window.innerWidth - MARGIN - tr.width)}px`;
    }
    if (tr.left < MARGIN) {
      el.style.left = `${MARGIN}px`;
    }
    if (tr.bottom > window.innerHeight - MARGIN) {
      el.style.top = `${Math.max(MARGIN, window.innerHeight - MARGIN - tr.height)}px`;
    }
  }, [open, pos]);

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
        <div ref={tooltipRef} className={className} style={pos} role="tooltip">
          {content}
        </div>,
        document.body,
      )}
    </>
  );
}
