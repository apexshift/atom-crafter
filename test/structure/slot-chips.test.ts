// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, test, vi } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import type { Node } from '../../engine/page/pageModel.ts';
import {
  SLOT_EMPTY_HINT,
  slotLaneLabel,
  structureRows,
} from '../../electron-renderer/features/structure/rowList.ts';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const css = fs.readFileSync(path.join(rootDir, 'electron-renderer/app/manager-views.css'), 'utf8');
const tokens = fs.readFileSync(
  path.join(rootDir, 'electron-renderer/primitives/tokens/semantic.css'),
  'utf8',
);
const primitive = fs.readFileSync(
  path.join(rootDir, 'electron-renderer/primitives/tokens/primitive.css'),
  'utf8',
);
const panelCss = fs.readFileSync(path.join(rootDir, 'electron-renderer/app/Panel.css'), 'utf8');
const card = fs.readFileSync(
  path.join(rootDir, 'electron-renderer/features/structure/StructureRowCard.tsx'),
  'utf8',
);
const tree = fs.readFileSync(
  path.join(rootDir, 'electron-renderer/features/structure/StructurePanel.tsx'),
  'utf8',
);

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function el(id: string, name: string, children: Node[] = [], slot?: string): Node {
  return {
    id,
    kind: 'element',
    name,
    props: slot ? { slot: { type: 'string', value: slot } } : {},
    children,
  };
}

function fixtureTree(): Node {
  return {
    id: 'layout',
    kind: 'component',
    name: 'Base',
    props: {},
    children: [
      el('title', 'h1', [], 'header'),
      el('leaf', 'p'),
      el('wrap', 'div', [el('inner', 'span')]),
      el('aside', 'aside', [], 'sidebar'),
    ],
  };
}

function panelInsertables() {
  return [{ name: 'Base', slots: ['header', 'default', 'footer'] }];
}

describe('structure slot chips', () => {
  test('the header is Slot: name with no slash or brackets', () => {
    expect(slotLaneLabel('header')).toBe('Slot: header');
    expect(slotLaneLabel('header')).not.toContain('/');
    expect(slotLaneLabel('header')).not.toContain('[');
    expect(slotLaneLabel('header')).not.toContain(']');
    expect(card).toContain('structure-slot-chip');
    expect(card).not.toContain('Slot /');
    expect(card).toContain('SLOT_EMPTY_HINT');
    expect(tree).toContain('has-offset');
  });

  test('an empty slot hints empty and a filled slot does not', () => {
    const host: Node = {
      id: 'card',
      kind: 'component',
      name: 'Card',
      props: {},
      children: [el('copy', 'p')],
    };
    const drawn = structureRows({
      nodes: [host],
      slotData: new Map([['card', ['header', 'default']]]),
      classesWithRules: new Map(),
      siteHidden: new Set(),
      canvasHidden: new Set(),
    });
    expect(drawn.find((row) => row.key === 'card::slot::header')?.hint).toBe(SLOT_EMPTY_HINT);
    expect(drawn.find((row) => row.key === 'card::slot::default')?.hint).toBe('1');
    expect(SLOT_EMPTY_HINT).toBe('empty');
  });

  test('the painted slot box border is 0 and the host box keeps 1px', () => {
    const style = document.createElement('style');
    style.textContent = `${primitive}\n${tokens}\n${css}\n${panelCss}`;
    document.head.appendChild(style);
    const host = document.createElement('div');
    host.innerHTML = `
      <div class="structure-slot-box" id="declared-slot">
        <div class="structure-lane-head">
          <span class="structure-slot-chip" id="declared-chip">Slot: header</span>
          <span class="prop-preview is-empty-slot">empty</span>
        </div>
      </div>
      <div class="structure-slot-box is-undeclared" id="amber-slot">
        <div class="structure-lane-head is-undeclared">
          <span class="structure-slot-chip is-undeclared" id="amber-chip">Slot: sidebar</span>
          <span class="prop-preview">not in layout</span>
        </div>
      </div>
    `;
    document.body.appendChild(host);
    try {
      const declared = host.querySelector('#declared-slot');
      const amber = host.querySelector('#amber-slot');
      const chip = host.querySelector('#declared-chip');
      const amberChip = host.querySelector('#amber-chip');
      expect(declared instanceof Element && amber instanceof Element).toBe(true);
      if (!(declared instanceof Element) || !(amber instanceof Element)) {
        return;
      }
      expect(getComputedStyle(declared).borderTopWidth).toBe('0px');
      expect(getComputedStyle(declared).borderRightWidth).toBe('0px');
      expect(getComputedStyle(declared).borderBottomWidth).toBe('0px');
      expect(getComputedStyle(declared).borderLeftWidth).toBe('0px');
      expect(getComputedStyle(amber).borderTopWidth).toBe('0px');
      expect(getComputedStyle(amber).borderLeftWidth).toBe('0px');
      expect(css).toMatch(/\.structure-host-box \{[\s\S]*?border: 1px solid/);
      expect(css).toMatch(/\.structure-slot-box \{[\s\S]*?border: 0;/);
      expect(chip instanceof Element && amberChip instanceof Element).toBe(true);
      if (!(chip instanceof Element) || !(amberChip instanceof Element)) return;
      expect(chip.classList.contains('is-undeclared')).toBe(false);
      expect(amberChip.classList.contains('is-undeclared')).toBe(true);
      expect(css).toContain('.structure-slot-chip {');
      expect(css).toContain('color: var(--color-structure-chip-component)');
      expect(css).toContain('.structure-slot-chip.is-undeclared');
      expect(css).toContain('color: var(--color-warning)');
    } finally {
      style.remove();
      host.remove();
    }
  });

  test('the panel paints Slot: chips, empty, amber undeclared, and mixed indent', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const reactRoot = createRoot(container);
    try {
      await act(async () => {
        reactRoot.render(
          React.createElement(
            WithPanelView,
            null,
            React.createElement(StructurePanel, {
              pageState: { editable: true as const, model: { nodes: [fixtureTree()], imports: [] } },
              layouts: [{ name: 'Base' }],
              currentLayoutName: 'Base',
              insertables: panelInsertables(),
              selectedId: null,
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
              onConvertNode: () => {},
              onUnlinkNode: () => {},
            }),
          ),
        );
        await settle(20);
      });
      const chips = [...container.querySelectorAll('.structure-slot-chip')].map((node) => node.textContent);
      expect(chips).toContain('Slot: header');
      expect(chips).toContain('Slot: default');
      expect(chips).toContain('Slot: sidebar');
      expect(chips.every((text) => text && !text.includes('/') && !text.includes('[') && !text.includes(']'))).toBe(
        true,
      );
      const empty = [...container.querySelectorAll('.structure-lane-head')].find(
        (node) => node.querySelector('.prop-preview')?.textContent === 'empty',
      );
      expect(empty?.querySelector('.structure-slot-chip')?.textContent).toBe('Slot: footer');
      expect(empty?.querySelector('.prop-preview')?.classList.contains('is-empty-slot')).toBe(true);
      const filled = [...container.querySelectorAll('.structure-lane-head')].find(
        (node) => node.querySelector('.structure-slot-chip')?.textContent === 'Slot: default',
      );
      expect(filled?.querySelector('.prop-preview')?.textContent).not.toBe('empty');
      const amber = container.querySelector('.structure-slot-box.is-undeclared .structure-slot-chip');
      expect(amber?.classList.contains('is-undeclared')).toBe(true);
      expect(amber?.textContent).toBe('Slot: sidebar');
      const leaf = container.querySelector('[data-node-id="leaf"]');
      const wrap = container.querySelector('[data-node-id="wrap"]');
      expect(leaf instanceof HTMLElement && wrap instanceof HTMLElement).toBe(true);
      if (!(leaf instanceof HTMLElement) || !(wrap instanceof HTMLElement)) return;
      expect(getComputedStyle(leaf).getPropertyValue('--structure-indent').trim()).toBe('0px');
      expect(getComputedStyle(wrap).getPropertyValue('--structure-indent').trim()).toBe('22px');
    } finally {
      reactRoot.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
