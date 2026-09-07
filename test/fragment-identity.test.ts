// A Fragment is not the thing inside it.
// Ported from test/fragment-identity.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { rendersOwnElement, liveClassesById } from '../src/liveClasses.js';
import StructurePanel from '../src/panels/StructurePanel.jsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('fragment-identity — a Fragment is not what it holds', () => {
  test('what renders something of its own', () => {
    check('a div does', rendersOwnElement({ kind: 'element', name: 'div' }) === true);
    check('and a component does', rendersOwnElement({ kind: 'component', name: 'FeatureImage' }) === true);
    check('a Fragment does not', rendersOwnElement({ kind: 'component', name: 'Fragment' }) === false);
    check('nor does a slot', rendersOwnElement({ kind: 'element', name: 'slot' }) === false);
    check('and nothing at all is nothing', rendersOwnElement(null) === false);
  });

  test('and who asks', () => {
    const app = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
    check(
      'the app builds its labels through it',
      /classesByNodeId\(nodeClasses, model\.nodes/.test(app),
      'the app walks the tree itself and the rule is somewhere else'
    );
    check(
      'and the same question decides what "renders nothing" is a fact about',
      /const answers = \(n\) => MARKABLE\.has\(n\.kind\) && rendersOwnElement\(n\)/.test(app),
      'the two places disagree about what a Fragment renders'
    );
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
    check('the Fragment says what it is', labelOf('frag') === 'Fragment', labelOf('frag'));
    check('the component it holds says what IT is', labelOf('img') === 'FeatureImage', labelOf('img'));
    check(
      'and an element still wears the class the page says it rendered with',
      labelOf('listed') === 'card_wrap',
      labelOf('listed')
    );

    await act(async () => { root.unmount(); });
    host.remove();
  });
});
