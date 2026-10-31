import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import Catalogue from '../src/catalogue/Catalogue.tsx';
import { entries } from '../src/catalogue/entries.ts';
import { ipcFake } from '../src/ipc/ipcFake.ts';
import type { CatalogueEntry } from '../src/catalogue/types.ts';

let host: HTMLElement | null = null;
let reactRoot: ReturnType<typeof createRoot> | null = null;
function mount(list: CatalogueEntry[]): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  reactRoot = createRoot(host);
  act(() => reactRoot!.render(<Catalogue entries={list} />));
  return host;
}
afterEach(() => {
  if (reactRoot) {
    act(() => reactRoot!.unmount());
    reactRoot = null;
  }
  host?.remove();
  host = null;
});

describe('widget catalogue', () => {
  it('discovers entries and mounts every example without throwing', () => {
    window.bridge = ipcFake;
    expect(entries.length).toBeGreaterThan(0);
    const el = mount(entries);
    expect(el.querySelector('.catalogue-error')).toBeNull();
    for (const e of entries) expect(el.textContent).toContain(e.name);
  });

  it('contains a broken example and lists a needs-the-real-app one', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Boom = (): React.JSX.Element => {
      throw new Error('boom');
    };
    const el = mount([
      {
        name: 'Fixture',
        description: 'd',
        examples: [
          { label: 'broken', render: () => <Boom /> },
          { label: 'ok', render: () => <p>fine</p> },
          { label: 'native', render: () => <p>x</p>, needsRealApp: 'uses a native dialog' },
        ],
      },
    ]);
    expect(el.querySelector('.catalogue-error')?.textContent).toContain('boom');
    expect(el.textContent).toContain('fine');
    expect(el.textContent).toContain('Needs the real app: uses a native dialog');
  });
});
