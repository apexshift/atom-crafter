import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useObserver, type ObserverKind } from '../../electron-renderer/framework';
import { mount, settle } from './mount';

const OBSERVER_GLOBALS: Record<ObserverKind, string> = {
  resize: 'ResizeObserver',
  mutation: 'MutationObserver',
  intersection: 'IntersectionObserver',
};

type FakeObservation = { callback: (entries: unknown[]) => void };

function fakeObserver(log: string[], made: FakeObservation[]) {
  return class FakeObserver {
    readonly callback: (entries: unknown[]) => void;
    target: Element | null = null;
    constructor(callback: (entries: unknown[]) => void) {
      this.callback = callback;
      made.push(this);
    }
    observe(target: Element) {
      this.target = target;
      log.push(`observe:${target.id}`);
    }
    unobserve() {}
    takeRecords() {
      return [];
    }
    disconnect() {
      log.push(`disconnect:${this.target?.id ?? ''}`);
    }
  };
}

function element(id: string): HTMLDivElement {
  const node = document.createElement('div');
  node.id = id;
  return node;
}

describe('useObserver', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['resize', 'mutation', 'intersection'] satisfies ObserverKind[])(
    '%s observes the target, re-observes a new target on a dependency change, and disconnects on unmount',
    (kind) => {
      const log: string[] = [];
      const made: FakeObservation[] = [];
      vi.stubGlobal(OBSERVER_GLOBALS[kind], fakeObserver(log, made));
      const targets: Record<string, Element> = { a: element('a'), b: element('b') };
      function Probe({ id }: { id: string }) {
        useObserver(kind, () => targets[id], () => undefined, { childList: true, deps: [id] });
        return null;
      }
      const view = mount(createElement(Probe, { id: 'a' }));
      view.rerender(createElement(Probe, { id: 'a' }));
      expect(log).toEqual(['observe:a']);
      view.rerender(createElement(Probe, { id: 'b' }));
      view.unmount();
      expect(log).toEqual(['observe:a', 'disconnect:a', 'observe:b', 'disconnect:b']);
    },
  );

  it('delivers entries to the latest callback without observing again', () => {
    const log: string[] = [];
    const made: FakeObservation[] = [];
    vi.stubGlobal('IntersectionObserver', fakeObserver(log, made));
    const target = element('a');
    const seen: string[] = [];
    function Probe({ label }: { label: string }) {
      useObserver('intersection', () => target, (entries) => {
        seen.push(`${label}:${entries.length}`);
      });
      return null;
    }
    const view = mount(createElement(Probe, { label: 'first' }));
    view.rerender(createElement(Probe, { label: 'second' }));
    made[0]?.callback([{}, {}]);
    expect(seen).toEqual(['second:2']);
    expect(log).toEqual(['observe:a']);
    view.unmount();
  });

  it('does nothing while the target is null or the observer is missing', () => {
    const log: string[] = [];
    vi.stubGlobal('ResizeObserver', fakeObserver(log, []));
    vi.stubGlobal('IntersectionObserver', undefined);
    function Probe() {
      useObserver('resize', () => null, () => undefined);
      useObserver('intersection', () => element('a'), () => undefined);
      return null;
    }
    const view = mount(createElement(Probe));
    view.unmount();
    expect(log).toEqual([]);
  });

  it('delivers records from a real MutationObserver', async () => {
    const target = element('a');
    const seen: number[] = [];
    function Probe() {
      useObserver('mutation', () => target, (records) => {
        seen.push(records.length);
      }, { childList: true });
      return null;
    }
    const view = mount(createElement(Probe));
    target.appendChild(document.createElement('span'));
    await settle();
    expect(seen).toEqual([1]);
    view.unmount();
    target.appendChild(document.createElement('span'));
    await settle();
    expect(seen).toEqual([1]);
  });
});
