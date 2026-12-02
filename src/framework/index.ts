import { useEffect, useRef, type DependencyList } from 'react';

export { delay, debounce, idle, nextFrame } from './schedule';
export type { Cancel, Debounced } from './schedule';

export type Unsubscribe = () => void;

export type DomListenerOptions = {
  capture?: boolean;
  passive?: boolean;
  once?: boolean;
  deps?: DependencyList;
};

export function useIpcSubscription(subscribe: () => Unsubscribe, deps: DependencyList): void {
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
