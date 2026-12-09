export type Cancel = () => void;

export function delay(fn: () => void, ms: number): Cancel {
  const id = setTimeout(fn, ms);
  return () => {
    clearTimeout(id);
  };
}

export type Debounced<A extends readonly unknown[]> = ((...args: A) => void) & { cancel: Cancel };

export function debounce<A extends readonly unknown[]>(fn: (...args: A) => void, ms: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const call = (...args: A): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn(...args);
    }, ms);
  };
  const cancel: Cancel = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  };
  return Object.assign(call, { cancel });
}

export function nextFrame(fn: (timestamp: number) => void): Cancel {
  let cancelled = false;
  const id = requestAnimationFrame((timestamp) => {
    if (cancelled) return;
    fn(timestamp);
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(id);
  };
}

type IdleHost = {
  requestIdleCallback?: typeof globalThis.requestIdleCallback;
  cancelIdleCallback?: typeof globalThis.cancelIdleCallback;
};

export function idle(fn: () => void): Cancel {
  const host: IdleHost = globalThis;
  const request = host.requestIdleCallback;
  if (typeof request !== 'function') return delay(fn, 1);
  let cancelled = false;
  const id = request(() => {
    if (cancelled) return;
    fn();
  });
  return () => {
    cancelled = true;
    host.cancelIdleCallback?.(id);
  };
}
