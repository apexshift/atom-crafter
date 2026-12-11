import { useEffect, useLayoutEffect, useRef, useState, type DependencyList, type RefObject } from 'react';
import { delay } from './schedule';

export { delay, debounce, idle, nextFrame } from './schedule';
export type { Cancel, Debounced } from './schedule';

export type Unsubscribe = () => void;

export type DomListenerOptions = {
  capture?: boolean;
  passive?: boolean;
  once?: boolean;
  deps?: DependencyList;
};

type ObserverTable = {
  resize: { entry: ResizeObserverEntry; init: ResizeObserverOptions };
  mutation: { entry: MutationRecord; init: MutationObserverInit };
  intersection: { entry: IntersectionObserverEntry; init: IntersectionObserverInit };
};

export type ObserverKind = keyof ObserverTable;

export type ObserverOptions<K extends ObserverKind> = ObserverTable[K]['init'] & { deps?: DependencyList };

type Observe<K extends ObserverKind> = (
  target: Element,
  callback: (entries: ObserverTable[K]['entry'][]) => void,
  init: ObserverTable[K]['init'],
) => { disconnect(): void } | null;

const observe: { [K in ObserverKind]: Observe<K> } = {
  resize: (target, callback, init) => {
    if (typeof ResizeObserver === 'undefined') return null;
    const observer = new ResizeObserver(callback);
    observer.observe(target, init);
    return observer;
  },
  mutation: (target, callback, init) => {
    if (typeof MutationObserver === 'undefined') return null;
    const observer = new MutationObserver(callback);
    observer.observe(target, init);
    return observer;
  },
  intersection: (target, callback, init) => {
    if (typeof IntersectionObserver === 'undefined') return null;
    const observer = new IntersectionObserver(callback, init);
    observer.observe(target);
    return observer;
  },
};

export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; error: unknown };

export function useSubscription(subscribe: () => Unsubscribe, deps: DependencyList): void {
  useEffect(() => subscribe(), deps);
}

export function useDomListener(
  target: () => EventTarget | null | undefined,
  type: string,
  listener: (event: Event) => void,
  options?: DomListenerOptions,
): void {
  const listenerRef = useRef(listener);
  const targetRef = useRef(target);
  listenerRef.current = listener;
  targetRef.current = target;

  const capture = options?.capture === true;
  const passive = options?.passive;
  const once = options?.once === true;
  const deps = options?.deps ?? [];

  useEffect(() => {
    const node = targetRef.current();
    if (node == null) return undefined;
    const wrapped: EventListener = (event) => {
      listenerRef.current(event);
    };
    const listenOptions: AddEventListenerOptions = { capture };
    if (passive !== undefined) listenOptions.passive = passive;
    if (once) listenOptions.once = true;
    node.addEventListener(type, wrapped, listenOptions);
    return () => {
      node.removeEventListener(type, wrapped, listenOptions);
    };
  }, [type, capture, passive, once, ...deps]);
}

export function useCanvasMessage(handler: (event: MessageEvent) => void): void {
  useDomListener(
    () => window,
    'message',
    (event) => {
      if (event instanceof MessageEvent) handler(event);
    },
  );
}

export function useObserver<K extends ObserverKind>(
  kind: K,
  target: () => Element | null | undefined,
  callback: (entries: ObserverTable[K]['entry'][]) => void,
  options?: ObserverOptions<K>,
): void {
  const callbackRef = useRef(callback);
  const targetRef = useRef(target);
  const optionsRef = useRef(options);
  callbackRef.current = callback;
  targetRef.current = target;
  optionsRef.current = options;

  const deps = options?.deps ?? [];

  useEffect(() => {
    const node = targetRef.current();
    if (node == null) return undefined;
    const start: Observe<K> = observe[kind];
    const observer = start(
      node,
      (entries) => {
        callbackRef.current(entries);
      },
      optionsRef.current ?? {},
    );
    return () => {
      observer?.disconnect();
    };
  }, [kind, ...deps]);
}

export function useDelay(callback: () => void, ms: number, deps: DependencyList): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(
    () =>
      delay(() => {
        callbackRef.current();
      }, ms),
    [ms, ...deps],
  );
}

const LOADING: LoadState<never> = { status: 'loading' };

function sameDeps(a: DependencyList, b: DependencyList): boolean {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: DependencyList): LoadState<T> {
  const loadRef = useRef(load);
  loadRef.current = load;

  const [result, setResult] = useState<{ deps: DependencyList; state: LoadState<T> }>(() => ({ deps, state: LOADING }));
  const current = sameDeps(result.deps, deps) ? result : { deps, state: LOADING };
  if (current !== result) setResult(current);

  useEffect(() => {
    const controller = new AbortController();
    const settle = (state: LoadState<T>) => {
      if (!controller.signal.aborted) setResult({ deps, state });
    };
    loadRef.current(controller.signal).then(
      (value) => {
        settle({ status: 'ready', value });
      },
      (error: unknown) => {
        settle({ status: 'error', error });
      },
    );
    return () => {
      controller.abort();
    };
  }, deps);

  return current.state;
}

export function useExternalSync(push: () => void | (() => void), deps: DependencyList): void {
  useEffect(push, deps);
}

export function useBeforePaint(measure: () => void | (() => void), deps: DependencyList): void {
  useLayoutEffect(measure, deps);
}

export function useFocusOnMount(
  ref: RefObject<HTMLElement | null>,
  options?: { select?: boolean; preventScroll?: boolean },
): void {
  const select = options?.select === true;
  const preventScroll = options?.preventScroll === true;

  useEffect(() => {
    const node = ref.current;
    if (node === null) return;
    node.focus({ preventScroll });
    if (select && (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)) node.select();
  }, []);
}
