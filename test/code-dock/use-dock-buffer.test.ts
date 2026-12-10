// @vitest-environment jsdom
// useDockBuffer: what the code dock shows and when Apply must warn (#758).
// Driven through a minimal harness component; only the hook's return value is asserted.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useDockBuffer, type DockBufferInput } from '../../electron-renderer/features/code/useDockBuffer';
import { resetDockDraftForTests } from '../../electron-renderer/features/code/dockDraft';

function mount(initial: DockBufferInput) {
  let props = initial;
  let captured: ReturnType<typeof useDockBuffer> | undefined;
  function Harness(p: DockBufferInput) {
    captured = useDockBuffer(p);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  const render = () => act(() => root.render(React.createElement(Harness, props)));
  render();
  return {
    get dock() {
      if (!captured) throw new Error('not rendered');
      return captured;
    },
    rerender(patch: Partial<DockBufferInput>) {
      props = { ...props, ...patch };
      render();
    },
    edit(text: string) {
      act(() => captured!.edit(text));
    },
    unmount: () => act(() => root.unmount()),
  };
}

const PAGE = { docKey: 'src/pages/index.astro', source: '<BaseLayout></BaseLayout>\n', canvasSeq: 0 };

describe('useDockBuffer', () => {
  beforeEach(() => resetDockDraftForTests());

  test('loading the page source does not make the dock dirty', () => {
    const h = mount(PAGE);
    h.edit(PAGE.source);
    expect(h.dock.isDirty).toBe(false);
    expect(h.dock.value).toBe(PAGE.source);
    h.unmount();
  });

  test('typing back to the file clears the unsaved draft', () => {
    const h = mount(PAGE);
    h.edit('typed');
    expect(h.dock.isDirty).toBe(true);
    h.edit(PAGE.source);
    expect(h.dock.isDirty).toBe(false);
    expect(h.dock.value).toBe(PAGE.source);
    h.unmount();
  });

  test('with no dock edits, shows the page source as it is now', () => {
    const h = mount(PAGE);
    h.rerender({ source: '<BaseLayout><section><h2></h2></section></BaseLayout>\n', canvasSeq: 2 });
    expect(h.dock.value).toBe('<BaseLayout><section><h2></h2></section></BaseLayout>\n');
    expect(h.dock.isDirty).toBe(false);
    expect(h.dock.hasConflict).toBe(false);
    h.unmount();
  });
  test('dock edits survive a source refresh, and a canvas save under them is a conflict', () => {
    const h = mount(PAGE);
    h.edit('<BaseLayout><p>typed</p></BaseLayout>\n');
    expect(h.dock.hasConflict).toBe(false);
    h.rerender({ source: '<BaseLayout><h2></h2></BaseLayout>\n' });
    expect(h.dock.value).toBe('<BaseLayout><p>typed</p></BaseLayout>\n');
    expect(h.dock.isDirty).toBe(true);
    expect(h.dock.hasConflict).toBe(true);
    h.unmount();
  });

  test('a canvas edit not yet saved is also a conflict', () => {
    const h = mount(PAGE);
    h.edit('typed');
    h.rerender({ canvasSeq: 1 });
    expect(h.dock.hasConflict).toBe(true);
    h.unmount();
  });

  test('switching page drops dock edits made on the previous one', () => {
    const h = mount(PAGE);
    h.edit('typed');
    h.rerender({ docKey: 'src/pages/about.astro', source: '<h1>about</h1>\n' });
    expect(h.dock.value).toBe('<h1>about</h1>\n');
    expect(h.dock.isDirty).toBe(false);
    h.unmount();
  });

  test('after Apply the dock follows the source again', () => {
    const h = mount(PAGE);
    h.edit('<p>applied</p>\n');
    act(() => h.dock.clear());
    h.rerender({ source: '<p>applied</p>\n' });
    expect(h.dock.isDirty).toBe(false);
    expect(h.dock.value).toBe('<p>applied</p>\n');
    h.unmount();
  });
});
