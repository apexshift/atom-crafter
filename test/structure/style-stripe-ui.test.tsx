// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test, vi } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import type { Node } from '../../engine/page/pageModel.ts';
import type { ClassRuleIndex } from '../../electron-renderer/features/structure/rowList.ts';

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function el(id: string, className: string, style?: string): Node {
  return {
    id,
    kind: 'element',
    name: 'div',
    props: {
      class: { type: 'string', value: className },
      ...(style ? { style: { type: 'string' as const, value: style } } : {}),
    },
    children: [],
  };
}

describe('structure style stripe', () => {
  test('paints data-stripe from the row list and offers Move to element class on amber', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const moved: string[] = [];
    const index: ClassRuleIndex = new Map([
      ['ace-8oo2erj1', { propertyCount: 2, breakpoints: ['mobile'], states: [':hover'] }],
      ['hero', { propertyCount: 1, breakpoints: [], states: [] }],
    ]);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(
          WithPanelView,
          null,
          React.createElement(StructurePanel, {
            pageState: {
              editable: true as const,
              model: {
                nodes: [
                  el('own', 'ace-8oo2erj1'),
                  el('shared', 'hero'),
                  el('both', 'ace-8oo2erj1 hero'),
                  el('inline', 'ace-8oo2erj1', 'color: red'),
                  el('plain', ''),
                ],
                imports: [],
              },
            },
            layouts: [],
            currentLayoutName: '',
            selectedId: null,
            classesWithRules: index,
            onSelect: () => {},
            onDropComponent: () => {},
            onMoveNode: () => {},
            onRemoveNode: () => {},
            onCopyNode: () => {},
            onDuplicateNode: () => {},
            onPasteNode: () => {},
            onRawChange: () => {},
            onConvertNode: () => {},
            onUnlinkNode: () => {},
            onMoveInlineToElementClass: (nodeId: string) => moved.push(nodeId),
          }),
        ),
      );
      await settle(20);
    });
    try {
      expect(container.querySelector('[data-node-id="own"]')?.getAttribute('data-stripe')).toBe('element');
      expect(container.querySelector('[data-node-id="shared"]')?.getAttribute('data-stripe')).toBe('shared');
      expect(container.querySelector('[data-node-id="both"]')?.getAttribute('data-stripe')).toBe('both');
      expect(container.querySelector('[data-node-id="inline"]')?.getAttribute('data-stripe')).toBe('inline');
      expect(container.querySelector('[data-node-id="plain"]')?.getAttribute('data-stripe')).toBeNull();
      const move = container.querySelector<HTMLButtonElement>('button.structure-stripe-move');
      expect(move?.textContent).toBe('Move to element class');
      const hit = move?.closest('.structure-stripe-hit');
      expect(hit instanceof Element).toBe(true);
      if (hit instanceof Element) {
        expect(hit.querySelector('.structure-stripe-tip')).not.toBeNull();
        expect(hit.contains(move)).toBe(true);
      }
      await act(async () => { move!.click(); await settle(0); });
      expect(moved).toEqual(['inline']);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
