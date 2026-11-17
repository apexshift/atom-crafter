// A <slot> name is set from Settings. Elements have no Props tab, so the
// element's own attributes have to be on that panel.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PropsPanel from '../src/panels/PropsPanel.tsx';
import { getElementSchema } from '../src/schema/elementSchemas.ts';
import { withClassField } from '../src/shell/sessionInspectorView.ts';
import type { TagNode } from '../src/page/node.ts';

const noop = () => {};

function setValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (!setter) throw new Error('input value setter missing');
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

async function mount(node: TagNode, schema: { name: string; type: string }[]) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const set: { name: string; value: unknown }[] = [];
  await act(async () => {
    root.render(
      <PropsPanel
        node={node}
        schema={schema}
        allowAttrs
        mode="settings"
        projectPath="/p"
        onSetProp={(name, value) => set.push({ name, value })}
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
    done: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

function fieldNamed(host: HTMLElement, name: string): HTMLElement | undefined {
  return [...host.querySelectorAll('.props-field')].find(
    (field) => field.querySelector('.prop-label')?.textContent?.trim() === name,
  );
}

describe('Settings — slot name', () => {
  test('typing a name on a slot writes the name attribute', async () => {
    const node: TagNode = { id: 's', kind: 'element', name: 'slot', props: {}, children: [] };
    const m = await mount(node, withClassField(getElementSchema('slot')));
    const field = fieldNamed(m.host, 'name');
    expect(field, 'Settings shows a name field for a slot').toBeTruthy();
    const input = field?.querySelector('input');
    if (!(input instanceof HTMLInputElement)) throw new Error('name field has no input');
    await act(async () => setValue(input, 'header'));
    expect(m.set.at(-1), 'the name field writes name="header"').toEqual({
      name: 'name',
      value: { type: 'string', value: 'header' },
    });
    await m.done();
  });

  test('a component prop stays off Settings', async () => {
    const node: TagNode = { id: 'c', kind: 'component', name: 'Card', props: {}, children: [] };
    const m = await mount(node, [{ name: 'title', type: 'string' }]);
    expect(fieldNamed(m.host, 'title'), 'a component prop is the Props tab, not Settings').toBeUndefined();
    await m.done();
  });
});
