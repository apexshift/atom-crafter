import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import Catalogue from '../src/catalogue/Catalogue.tsx';
import { entries } from '../src/catalogue/entries.ts';
import { ipcFake } from '../src/ipc/ipcFake.ts';
import type { CatalogueEntry } from '../src/catalogue/types.ts';

let host: HTMLElement | null = null;
let root: Root | null = null;
function unmount(): void {
  if (root) act(() => root!.unmount());
  host?.remove();
  host = null;
  root = null;
}
function mount(list: CatalogueEntry[]): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Catalogue entries={list} expandOverlays />));
  return host;
}
afterEach(() => {
  unmount();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'bridge');
});

// Mounts each example alone inside the catalogue scaffolding and returns the
// "Widget / example: message" line for every one that threw.
function sweep(list: CatalogueEntry[]): string[] {
  const failures: string[] = [];
  for (const entry of list) {
    for (const example of entry.examples) {
      const el = mount([{ ...entry, examples: [example] }]);
      const error = el.querySelector('.catalogue-error');
      if (error) failures.push(`${entry.name} / ${example.label}: ${error.textContent}`);
      unmount();
    }
  }
  return failures;
}

describe('catalogue render sweep', () => {
  it('discovers at least one entry with examples', () => {
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.flatMap((e) => e.examples).length).toBeGreaterThan(0);
  });

  // Mounts every catalogue example in turn: ~2–3s alone, past the 5s default
  // under a loaded full-suite run.
  it('mounts every example without throwing', () => {
    window.bridge = ipcFake;
    expect(sweep(entries)).toEqual([]);
  }, 15_000);

  it('names the widget and example when one throws, and the boundary contains it', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Boom = (): React.JSX.Element => {
      throw new Error('boom');
    };
    const failures = sweep([
      {
        name: 'Fixture',
        description: 'd',
        examples: [
          { label: 'broken', render: () => <Boom /> },
          { label: 'ok', render: () => <p>fine</p> },
        ],
      },
    ]);
    expect(failures).toEqual(['Fixture / broken: This example threw: boom']);
  });
});
