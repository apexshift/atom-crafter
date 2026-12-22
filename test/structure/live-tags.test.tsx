// @vitest-environment jsdom
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test, vi } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { liveTagsById } from '../../electron-renderer/features/style-panel/class/liveClasses.ts';
import type { Node } from '../../engine/page/pageModel.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent {
  if (typeof C !== 'function') throw new Error('expected component');
  return C as LooseComponent;
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function tag(id: string): Node {
  return { id, kind: 'component', name: 'Tag', dynamicTag: true, props: {}, children: [] };
}

describe('liveTagsById', () => {
  test('maps a path-keyed canvas tag onto the node that rendered it', () => {
    const known = tag('known');
    const unknown = tag('unknown');
    const byId = liveTagsById({ '0': 'article' }, [known, unknown]);
    expect(byId.get('known')).toBe('article');
    expect(byId.has('unknown')).toBe(false);
  });

  test('the session view builds live tags the same way it builds live classes', () => {
    const view = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'useSessionView.ts'), 'utf8');
    expect(/tagsByNodeId\(\s*nodeTags,\s*model\.nodes/.test(view)).toBe(true);
    expect(/liveTagsById/.test(view)).toBe(true);
  });
});

describe('StructurePanel live tags', () => {
  test('a known dynamic tag shows the canvas tag; an unknown one is italic TAG', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' } });
    await act(async () => {
      root.render(
        React.createElement(
          WithPanelView,
          null,
          React.createElement(asLoose(StructurePanel), {
            pageState: {
              editable: true,
              model: { nodes: [tag('known'), tag('unknown')], imports: [] },
            },
            layouts: [],
            currentLayoutName: '',
            selectedId: null,
            liveTagsById: new Map([['known', 'article']]),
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
            hasClipboard: () => false,
          }),
        ),
      );
      await settle(20);
    });

    const chipOf = (id: string) =>
      host.querySelector(`.structure-node[data-node-id="${id}"] .structure-chip`);
    const known = chipOf('known');
    const unknown = chipOf('unknown');
    expect(known?.getAttribute('title')).toBe('article');
    expect(known?.textContent?.trim()).toBe('article');
    expect(known?.classList.contains('is-italic')).toBe(false);
    expect(unknown?.hasAttribute('title')).toBe(false);
    expect(unknown?.textContent?.trim()).toBe('TAG');
    expect(unknown?.classList.contains('is-italic')).toBe(true);
    expect(unknown?.classList.contains('is-disabled')).toBe(true);

    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  });
});
