// A Fragment is not the thing inside it.
// Ported from test/fragment-identity.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { rendersOwnElement, liveClassesById } from '../../electron-renderer/features/style-panel/class/liveClasses';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import type { Node } from '../../engine/page/pageModel';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { vi } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

function WithPanelView({ children, viewId = 'test' }: { children: React.ReactNode; viewId?: string }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: viewId }, children),
  );
}

function node(kind: 'element' | 'component', name: string): Node {
  return { id: `${kind}-${name}`, kind, name, props: {}, children: [] };
}

describe('fragment-identity — a Fragment is not what it holds', () => {
  test('what renders something of its own', () => {
    expect(rendersOwnElement(node('element', 'div')) === true, 'a div does').toBe(true);
    expect(rendersOwnElement(node('component', 'FeatureImage')) === true, 'and a component does').toBe(true);
    expect(rendersOwnElement(node('component', 'Fragment')) === false, 'a Fragment does not').toBe(true);
    expect(rendersOwnElement(node('element', 'slot')) === false, 'nor does a slot').toBe(true);
    expect(rendersOwnElement(null) === false, 'and nothing at all is nothing').toBe(true);
  });

  test('and who asks', () => {
    const app = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'App.tsx'), 'utf8');
    // The session view builds the labels; the tree view decides what renders nothing (#706).
    const view = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'useSessionView.ts'), 'utf8');
    const treeView = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'sessionTreeView.ts'), 'utf8');
    const src = app + view + treeView;
    expect(/classesByNodeId\(\s*nodeClasses,\s*model\.nodes/.test(src), ['the app builds its labels through it', 'the app walks the tree itself and the rule is somewhere else'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/const answers = \(n(?:: Node)?\) => MARKABLE\.has\(n\.kind\) && rendersOwnElement\(n\)/.test(src), ['and the same question decides what "renders nothing" is a fact about', 'the two places disagree about what a Fragment renders'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the structure, with the map the app would build', async () => {
    const image: Node = { id: 'img', kind: 'component', name: 'FeatureImage', props: {} };
    const fragment: Node = {
      id: 'frag',
      kind: 'element',
      name: 'Fragment',
      props: { slot: { type: 'string', value: 'column2' } },
      children: [image],
    };
    const listed: Node = { id: 'listed', kind: 'element', name: 'div', props: {} };
    const wrapper: Node = { id: 'wrap', kind: 'component', name: 'ContentWrapper', props: {}, children: [fragment, listed] };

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
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' } });
    await act(async () => {
      root.render(
        React.createElement(WithPanelView, null,
          React.createElement(StructurePanel, {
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
            onConvertNode: () => {},
            onUnlinkNode: () => {},
            onPasteNode: () => {},
            onChangeLayout: () => {},
            onRawChange: () => {},
            onHoverNode: () => {},
            onOpenComponent: () => {},
            hasClipboard: () => false,
          })
        )
      );
      await new Promise((r) => setTimeout(r, 30));
    });
    await act(async () => {
      host.querySelector('.panel__head button')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));
    });

    const chipOf = (id: string) =>
      host.querySelector(`.structure-node[data-node-id="${id}"] .structure-chip`)?.getAttribute('title')?.trim()
      || host.querySelector(`.structure-node[data-node-id="${id}"] .structure-chip`)?.textContent?.trim()
      || '';
    const labelOf = (id: string) =>
      host.querySelector(`.structure-node[data-node-id="${id}"] .label`)?.textContent?.trim() || '';
    expect(chipOf('frag') === 'Fragment', ['the Fragment says what it is', chipOf('frag')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chipOf('img') === 'FeatureImage', ['the component it holds says what IT is', chipOf('img')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(labelOf('listed') === '.card_wrap', ['and an element still wears the class the page says it rendered with', labelOf('listed')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { root.unmount(); });
    host.remove();
    vi.unstubAllGlobals();
  });
});
