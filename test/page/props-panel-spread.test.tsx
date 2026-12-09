// #733: a `{...rest}` spread on the selected node is not a name/value
// attribute. The panel takes the real Node union, and a spread must not reach
// the attribute rows or the prop fields as if it were a string to edit.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PropsPanel from '../../electron-renderer/features/props/PropsPanel.tsx';
import type { TagNode, RawNode } from '../../electron-renderer/page/node.ts';

const noop = () => {};

async function mount(node: TagNode | RawNode, mode: 'settings' | 'props' = 'settings') {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const set: [string, unknown][] = [];
  await act(async () => {
    root.render(
      <PropsPanel
        node={node}
        schema={[]}
        allowAttrs={mode === 'settings'}
        mode={mode}
        projectPath="/p"
        onSetProp={(name, value) => set.push([name, value])}
        onSetProps={noop}
        onRenameProp={noop}
        onOpenCode={noop}
        onSetText={noop}
        onSetContent={noop}
        onSetInline={noop}
      />,
    );
  });
  return {
    host,
    set,
    rows: () => [...host.querySelectorAll('.attr-row .attr-name')].map((n) => n.textContent),
    done: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

describe('PropsPanel — spread props', () => {
  test('an element with a spread opens without the spread as an attribute row', async () => {
    const m = await mount({
      id: 'n1',
      kind: 'element',
      name: 'div',
      props: {
        id: { type: 'string', value: 'hero' },
        '...rest': { type: 'spread', value: 'rest' },
      },
      children: [],
    });
    expect(m.rows()).toContain('id');
    expect(m.rows().some((r) => r?.includes('rest'))).toBe(false);
    expect(m.host.textContent).not.toContain('...rest');
    expect(m.set).toEqual([]);
    await m.done();
  });

  test('a raw <script> with a spread lists only its real attributes', async () => {
    const m = await mount({
      id: 'n2',
      kind: 'raw',
      name: 'script',
      props: {
        'is:inline': { type: 'bare' },
        '...attrs': { type: 'spread', value: 'attrs' },
      },
      inner: 'console.log(1)',
    });
    expect(m.rows()).toEqual(['is:inline']);
    expect(m.host.textContent).not.toContain('...attrs');
    await m.done();
  });

  test('a component with a spread gets no prop field for it on the Props tab', async () => {
    const m = await mount(
      {
        id: 'n3',
        kind: 'component',
        name: 'Card',
        props: {
          title: { type: 'string', value: 'Hi' },
          '...rest': { type: 'spread', value: 'rest' },
        },
        children: [],
      },
      'props',
    );
    expect(m.host.textContent).toContain('title');
    expect(m.host.textContent).not.toContain('...rest');
    expect(m.set).toEqual([]);
    await m.done();
  });
});
