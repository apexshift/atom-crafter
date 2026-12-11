import { createElement, useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  useBeforePaint,
  useCanvasMessage,
  useDelay,
  useDomListener,
  useExternalSync,
  useFocusOnMount,
  useSubscription,
  type Unsubscribe,
} from '../../electron-renderer/framework';
import { mount } from './mount';

describe('approved effect hooks', () => {
  it('subscribes on mount and unsubscribes on unmount', () => {
    const log: string[] = [];
    function Probe() {
      useSubscription(() => {
        log.push('sub');
        return () => {
          log.push('unsub');
        };
      }, []);
      return null;
    }
    const view = mount(createElement(Probe));
    expect(log).toEqual(['sub']);
    view.unmount();
    expect(log).toEqual(['sub', 'unsub']);
  });

  it('resubscribes only when a dependency changes', () => {
    const log: string[] = [];
    function Probe({ token }: { token: number }) {
      useSubscription(() => {
        log.push(`sub:${token}`);
        const unsubscribe: Unsubscribe = () => {
          log.push(`unsub:${token}`);
        };
        return unsubscribe;
      }, [token]);
      return null;
    }
    const view = mount(createElement(Probe, { token: 1 }));
    view.rerender(createElement(Probe, { token: 1 }));
    view.rerender(createElement(Probe, { token: 2 }));
    view.unmount();
    expect(log).toEqual(['sub:1', 'unsub:1', 'sub:2', 'unsub:2']);
  });

  it('pairs add and remove with the same listener and capture flag', () => {
    const node = document.createElement('div');
    const added: EventListenerOrEventListenerObject[] = [];
    const removed: EventListenerOrEventListenerObject[] = [];
    const add = vi.spyOn(node, 'addEventListener').mockImplementation((type, listener, options) => {
      expect(type).toBe('keydown');
      expect(options).toEqual({ capture: true });
      added.push(listener);
    });
    const remove = vi.spyOn(node, 'removeEventListener').mockImplementation((type, listener, options) => {
      expect(type).toBe('keydown');
      expect(options).toEqual({ capture: true });
      removed.push(listener);
    });
    function Probe() {
      useDomListener(() => node, 'keydown', () => undefined, { capture: true });
      return null;
    }
    const view = mount(createElement(Probe));
    view.unmount();
    expect(added).toHaveLength(1);
    expect(removed).toEqual(added);
    add.mockRestore();
    remove.mockRestore();
  });

  it('does not listen while the target is null, then listens when a dependency reveals it', () => {
    const node = document.createElement('div');
    const add = vi.spyOn(node, 'addEventListener');
    const box: { current: EventTarget | null } = { current: null };
    function Probe({ token }: { token: number }) {
      useDomListener(() => box.current, 'click', () => undefined, { deps: [token] });
      return null;
    }
    const view = mount(createElement(Probe, { token: 1 }));
    expect(add).not.toHaveBeenCalled();
    box.current = node;
    view.rerender(createElement(Probe, { token: 2 }));
    expect(add).toHaveBeenCalledOnce();
    view.unmount();
    add.mockRestore();
  });

  it('keeps one listener and delivers the latest handler', () => {
    const node = document.createElement('button');
    const add = vi.spyOn(node, 'addEventListener');
    const seen: string[] = [];
    function Probe({ label }: { label: string }) {
      useDomListener(() => node, 'click', () => {
        seen.push(label);
      });
      return null;
    }
    const view = mount(createElement(Probe, { label: 'first' }));
    node.dispatchEvent(new Event('click'));
    view.rerender(createElement(Probe, { label: 'second' }));
    node.dispatchEvent(new Event('click'));
    expect(seen).toEqual(['first', 'second']);
    expect(add).toHaveBeenCalledOnce();
    view.unmount();
    add.mockRestore();
  });

  it('passes passive false through to add and remove', () => {
    const node = document.createElement('div');
    const add = vi.spyOn(node, 'addEventListener');
    const remove = vi.spyOn(node, 'removeEventListener');
    function Probe() {
      useDomListener(() => node, 'wheel', () => undefined, { passive: false });
      return null;
    }
    const view = mount(createElement(Probe));
    view.unmount();
    expect(add.mock.calls[0]?.[2]).toEqual({ capture: false, passive: false });
    expect(remove.mock.calls[0]?.[2]).toEqual({ capture: false, passive: false });
    add.mockRestore();
    remove.mockRestore();
  });

  it('delivers a window message and ignores a plain event of the same name', () => {
    const seen: unknown[] = [];
    function Probe() {
      useCanvasMessage((event) => {
        seen.push(event.data);
      });
      return null;
    }
    const view = mount(createElement(Probe));
    window.dispatchEvent(new Event('message'));
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'page-height' } }));
    expect(seen).toEqual([{ type: 'page-height' }]);
    view.unmount();
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'later' } }));
    expect(seen).toEqual([{ type: 'page-height' }]);
  });
});

describe('useExternalSync', () => {
  it('pushes after commit and cleans up before the next push and on unmount', () => {
    const log: string[] = [];
    function Probe({ token }: { token: number }) {
      useExternalSync(() => {
        log.push(`push:${token}`);
        return () => {
          log.push(`clean:${token}`);
        };
      }, [token]);
      return null;
    }
    const view = mount(createElement(Probe, { token: 1 }));
    view.rerender(createElement(Probe, { token: 1 }));
    expect(log).toEqual(['push:1']);
    view.rerender(createElement(Probe, { token: 2 }));
    view.unmount();
    expect(log).toEqual(['push:1', 'clean:1', 'push:2', 'clean:2']);
  });
});

describe('useBeforePaint', () => {
  it('measures again only when a dependency changes', () => {
    const log: string[] = [];
    function Probe({ token }: { token: number }) {
      useBeforePaint(() => {
        log.push(`measure:${token}`);
        return () => {
          log.push(`unmeasure:${token}`);
        };
      }, [token]);
      return null;
    }
    const view = mount(createElement(Probe, { token: 1 }));
    view.rerender(createElement(Probe, { token: 1 }));
    view.rerender(createElement(Probe, { token: 2 }));
    view.unmount();
    expect(log).toEqual(['measure:1', 'unmeasure:1', 'measure:2', 'unmeasure:2']);
  });

  it('runs before external syncs in the same component and in a child, and cleans up first', () => {
    const log: string[] = [];
    function Child() {
      useExternalSync(() => {
        log.push('sync:child');
        return () => {
          log.push('unsync:child');
        };
      }, []);
      return null;
    }
    function Parent() {
      useExternalSync(() => {
        log.push('sync:parent');
        return () => {
          log.push('unsync:parent');
        };
      }, []);
      useBeforePaint(() => {
        log.push('measure:parent');
        return () => {
          log.push('unmeasure:parent');
        };
      }, []);
      return createElement(Child);
    }
    const view = mount(createElement(Parent));
    expect(log).toEqual(['measure:parent', 'sync:child', 'sync:parent']);
    log.length = 0;
    view.unmount();
    expect(log[0]).toBe('unmeasure:parent');
    expect([...log].sort()).toEqual(['unmeasure:parent', 'unsync:child', 'unsync:parent']);
  });
});

describe('useDelay', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires once after the delay with the latest callback', () => {
    vi.useFakeTimers();
    const fired: string[] = [];
    function Probe({ label }: { label: string }) {
      useDelay(() => {
        fired.push(label);
      }, 100, []);
      return null;
    }
    const view = mount(createElement(Probe, { label: 'first' }));
    vi.advanceTimersByTime(99);
    view.rerender(createElement(Probe, { label: 'second' }));
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual(['second']);
    vi.advanceTimersByTime(1000);
    expect(fired).toEqual(['second']);
    view.unmount();
  });

  it('does not fire after unmount', () => {
    vi.useFakeTimers();
    const fired = vi.fn();
    function Probe() {
      useDelay(fired, 100, []);
      return null;
    }
    const view = mount(createElement(Probe));
    vi.advanceTimersByTime(50);
    view.unmount();
    vi.advanceTimersByTime(1000);
    expect(fired).not.toHaveBeenCalled();
  });

  it('restarts the delay when a dependency changes', () => {
    vi.useFakeTimers();
    const fired: number[] = [];
    function Probe({ token }: { token: number }) {
      useDelay(() => {
        fired.push(token);
      }, 100, [token]);
      return null;
    }
    const view = mount(createElement(Probe, { token: 1 }));
    vi.advanceTimersByTime(60);
    view.rerender(createElement(Probe, { token: 2 }));
    vi.advanceTimersByTime(60);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(40);
    expect(fired).toEqual([2]);
    view.unmount();
  });
});

describe('useFocusOnMount', () => {
  it('focuses and selects an input once, on mount', () => {
    function Probe() {
      const ref = useRef<HTMLInputElement>(null);
      useFocusOnMount(ref, { select: true });
      return createElement('input', { ref, defaultValue: 'hello' });
    }
    const view = mount(createElement(Probe));
    const input = document.activeElement;
    expect(input).toBeInstanceOf(HTMLInputElement);
    if (!(input instanceof HTMLInputElement)) return;
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 5]);
    input.blur();
    view.rerender(createElement(Probe));
    expect(document.activeElement).not.toBe(input);
    view.unmount();
  });

  it('focuses an element that cannot be selected', () => {
    function Probe() {
      const ref = useRef<HTMLButtonElement>(null);
      useFocusOnMount(ref, { select: true, preventScroll: true });
      return createElement('button', { ref }, 'Go');
    }
    const view = mount(createElement(Probe));
    expect(document.activeElement).toBeInstanceOf(HTMLButtonElement);
    view.unmount();
  });
});
