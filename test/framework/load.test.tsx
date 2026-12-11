import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { useLoad, type LoadState } from '../../electron-renderer/framework';
import { mount, settle } from './mount';

function describeLoad(id: number, state: LoadState<string>): string {
  if (state.status === 'ready') return `${id}:ready:${state.value}`;
  if (state.status === 'error') return `${id}:error:${String(state.error)}`;
  return `${id}:loading`;
}

describe('useLoad', () => {
  function loadProbe(loads: Map<number, PromiseWithResolvers<string>>, signals: Map<number, AbortSignal>, renders: string[]) {
    return function Probe({ id }: { id: number }) {
      const state = useLoad(
        (signal) => {
          signals.set(id, signal);
          const next = Promise.withResolvers<string>();
          loads.set(id, next);
          return next.promise;
        },
        [id],
      );
      renders.push(describeLoad(id, state));
      return null;
    };
  }

  it('reports loading, then the value', async () => {
    const loads = new Map<number, PromiseWithResolvers<string>>();
    const renders: string[] = [];
    const Probe = loadProbe(loads, new Map(), renders);
    const view = mount(createElement(Probe, { id: 1 }));
    expect(renders.at(-1)).toBe('1:loading');
    loads.get(1)?.resolve('one');
    await settle();
    expect(renders.at(-1)).toBe('1:ready:one');
    view.unmount();
  });

  it('reports loading, then the error', async () => {
    const loads = new Map<number, PromiseWithResolvers<string>>();
    const renders: string[] = [];
    const Probe = loadProbe(loads, new Map(), renders);
    const view = mount(createElement(Probe, { id: 1 }));
    expect(renders.at(-1)).toBe('1:loading');
    loads.get(1)?.reject('offline');
    await settle();
    expect(renders.at(-1)).toBe('1:error:offline');
    view.unmount();
  });

  it('returns loading in the first render after a dependency changes', async () => {
    const loads = new Map<number, PromiseWithResolvers<string>>();
    const renders: string[] = [];
    const Probe = loadProbe(loads, new Map(), renders);
    const view = mount(createElement(Probe, { id: 1 }));
    loads.get(1)?.resolve('one');
    await settle();
    renders.length = 0;
    view.rerender(createElement(Probe, { id: 2 }));
    expect(renders.filter((entry) => entry.startsWith('2:'))).not.toHaveLength(0);
    expect(renders.every((entry) => entry === '2:loading')).toBe(true);
    view.unmount();
  });

  it('drops a slow first result that resolves after a faster second one, and aborts the first load', async () => {
    const loads = new Map<number, PromiseWithResolvers<string>>();
    const signals = new Map<number, AbortSignal>();
    const renders: string[] = [];
    const Probe = loadProbe(loads, signals, renders);
    const view = mount(createElement(Probe, { id: 1 }));
    view.rerender(createElement(Probe, { id: 2 }));
    expect(signals.get(1)?.aborted).toBe(true);
    expect(signals.get(2)?.aborted).toBe(false);
    loads.get(2)?.resolve('two');
    await settle();
    expect(renders.at(-1)).toBe('2:ready:two');
    loads.get(1)?.resolve('one');
    await settle();
    expect(renders.at(-1)).toBe('2:ready:two');
    expect(renders).not.toContain('1:ready:one');
    expect(renders).not.toContain('2:ready:one');
    view.unmount();
  });

  it('aborts on unmount and does not render a result that arrives later', async () => {
    const loads = new Map<number, PromiseWithResolvers<string>>();
    const signals = new Map<number, AbortSignal>();
    const renders: string[] = [];
    const Probe = loadProbe(loads, signals, renders);
    const view = mount(createElement(Probe, { id: 1 }));
    view.unmount();
    expect(signals.get(1)?.aborted).toBe(true);
    const before = renders.length;
    loads.get(1)?.resolve('one');
    await settle();
    expect(renders).toHaveLength(before);
  });
});
