// A Fragment is not the thing inside it.
// Ported from test/fragment-identity.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { rendersOwnElement, liveClassesById } from '../../src/class/liveClasses.js';
import StructurePanel from '../../src/panels/StructurePanel.jsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
describe('fragment-identity — a Fragment is not what it holds', () => {
  test('what renders something of its own', () => {
    expect(rendersOwnElement({ kind: 'element', name: 'div' } as any) === true, 'a div does').toBe(true);
    expect(rendersOwnElement({ kind: 'component', name: 'FeatureImage' } as any) === true, 'and a component does').toBe(true);
    expect(rendersOwnElement({ kind: 'component', name: 'Fragment' } as any) === false, 'a Fragment does not').toBe(true);
    expect(rendersOwnElement({ kind: 'element', name: 'slot' } as any) === false, 'nor does a slot').toBe(true);
    expect(rendersOwnElement(null) === false, 'and nothing at all is nothing').toBe(true);
  });

  test('and who asks', () => {
    const app = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
    expect(/classesByNodeId\(nodeClasses, model\.nodes/.test(app), ['the app builds its labels through it', 'the app walks the tree itself and the rule is somewhere else'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/const answers = \(n\) => MARKABLE\.has\(n\.kind\) && rendersOwnElement\(n\)/.test(app), ['and the same question decides what "renders nothing" is a fact about', 'the two places disagree about what a Fragment renders'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the navigator, with the map the app would build', async () => {
    const image = { id: 'img', kind: 'component', name: 'FeatureImage', props: {} };
    const fragment = {
      id: 'frag',
      kind: 'element',
      name: 'Fragment',
      props: { slot: { type: 'string', value: 'column2' } },
      children: [image],
    };
    const listed = { id: 'listed', kind: 'element', name: 'div', props: {} };
    const wrapper = { id: 'wrap', kind: 'component', name: 'ContentWrapper', props: {}, children: [fragment, listed] };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const live = liveClassesById(
      {
        '0.0': ['feature-image_wrap', 'is-condensed'],
        '0.0.0': ['feature-image_wrap', 'is-condensed'],
        '0.1': ['card_wrap'],
      },
      [wrapper]
    );
    await act(async () => {
      root.render(
        React.createElement(StructurePanel as any, {
          pageState: { editable: true, model: { nodes: [wrapper], imports: [] } },
          layouts: [],
          currentLayoutName: '',
          selectedId: null,
          liveClassesById: live,
          onSelect: () => {},
          onDropComponent: () => {},
          onMoveNode: () => {},
          onRemoveNode: () => {},
          onCopyNode: () => {},
          onDuplicateNode: () => {},
          onPasteNode: () => {},
          onChangeLayout: () => {},
          onRawChange: () => {},
          onHoverNode: () => {},
          onOpenComponent: () => {},
          hasClipboard: false,
        })
      );
      await new Promise((r) => setTimeout(r, 30));
    });
    await act(async () => {
      host.querySelector('.panel-header button')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));
    });

    const labelOf = (id: string) =>
      host.querySelector(`.structure-node[data-node-id="${id}"] .label`)?.textContent?.trim() || '';
    expect(labelOf('frag') === 'Fragment', ['the Fragment says what it is', labelOf('frag')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(labelOf('img') === 'FeatureImage', ['the component it holds says what IT is', labelOf('img')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(labelOf('listed') === 'card_wrap', ['and an element still wears the class the page says it rendered with', labelOf('listed')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { root.unmount(); });
    host.remove();
  });
});
