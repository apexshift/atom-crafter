import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import {
  useCanvasMessage,
  useDomListener,
  useIpcSubscription,
  type Unsubscribe,
} from '../../electron-renderer/framework';

function mount(ui: ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    rerender(next: ReactNode) {
      act(() => {
        root.render(next);
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('approved effect hooks', () => {
  it('subscribes on mount and unsubscribes on unmount', () => {
    const log: string[] = [];
    function Probe() {
      useIpcSubscription(() => {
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
      useIpcSubscription(() => {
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
