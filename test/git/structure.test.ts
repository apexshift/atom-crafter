// The structure's rows for a condition.
// Ported from test/navigator.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { thenBranch, elseBranch, rowChildren, rowHost } from '../../electron-renderer/features/structure/branches.ts';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import type { Node } from '../../engine/page/pageModel.ts';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const el = (id: string, name: string, children: Node[] = []): Node => ({
  id,
  kind: 'element',
  name,
  props: { class: { type: 'string', value: id } },
  children,
});
const branch = (id: string, name: string, children: Node[]): Node => ({ id, kind: 'branch', name, children });

const AND: Node = {
  id: 'if-and',
  kind: 'cond',
  op: '&&',
  test: 'command',
  children: [branch('and-then', 'then', [el('hero-command', 'div')])],
};
const TERNARY: Node = {
  id: 'if-ternary',
  kind: 'cond',
  op: '?',
  test: 'user',
  children: [
    branch('t-then', 'then', [el('signed-in', 'a')]),
    branch('t-else', 'else', [el('signed-out', 'b')]),
  ],
};
const VALUE_ELSE: Node = {
  id: 'if-value',
  kind: 'cond',
  op: '?',
  test: 'href',
  children: [
    branch('v-then', 'then', [el('card-link', 'a')]),
    branch('v-else', 'else', [{ id: 'v-heading', kind: 'expr', value: '{heading}' }]),
  ],
};
const WORDS = el('words', 'p', [{ id: 'w-text', kind: 'expr', value: '{heading}' }]);

const panelProps = (nodes: Node[], extra: Record<string, unknown> = {}) => ({
  pageState: { editable: true, model: { nodes, imports: [] } },
  layouts: [],
  currentLayoutName: '',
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
  onOpenComponent: () => {},
  hasClipboard: false,
  ...extra,
});

describe('structure — the rows for a condition', () => {
  test('the rule itself', () => {
    expect(thenBranch(AND)?.id === 'and-then', 'a then is the condition itself').toBe(true);
    expect(rowChildren(AND)[0]?.id === 'hero-command', 'what is in it is what the condition holds').toBe(true);
    expect(rowHost(AND)?.id === 'and-then', 'and a drop on the condition lands in the branch').toBe(true);
    expect(rowHost(TERNARY)?.id === 't-then', 'so does one with an else beside it').toBe(true);

    expect(rowChildren(TERNARY)[0]?.id === 'signed-in', ['a condition with an else shows its then inline', JSON.stringify(rowChildren(TERNARY).map((n) => n.id))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowChildren(TERNARY)[1]?.id === 't-else', ['and the else after it, as a row of its own', JSON.stringify(rowChildren(TERNARY).map((n) => n.id))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowChildren(TERNARY).length === 2, ['two rows, not three', `${rowChildren(TERNARY).length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rowChildren(elseBranch(TERNARY))[0]?.id === 'signed-out', 'the else keeps its own children').toBe(true);
    expect(elseBranch(AND) === null, 'and there is none to draw without one').toBe(true);

    expect(rowHost(el('x', 'div'))?.id === 'x', 'a plain element is only ever itself').toBe(true);
    expect(thenBranch({ id: 'c', kind: 'cond', op: '?', test: 't', children: [] }) === null &&
        rowChildren({ id: 'c', kind: 'cond', op: '?', test: 't', children: [] }).length === 0, 'a condition with nothing in it hides nothing').toBe(true);
    expect(rowChildren({ id: 'c', kind: 'cond', op: '?', test: 't', children: [branch('e', 'else', [el('x', 'i')])] })[0]?.id === 'e', ['and one with only an else keeps that else', JSON.stringify(rowChildren({ id: 'c', kind: 'cond', op: '?', test: 't', children: [branch('e', 'else', [el('x', 'i')])] }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the rows, a drop, and the arrows', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const reactRoot = createRoot(container);
    const rows = () =>
      [...container.querySelectorAll<HTMLElement>('.structure-node')]
        .filter((r) => !r.classList.contains('frontmatter-node'))
        .map((r) => ({
          label: r.querySelector('.label')?.textContent || '',
          indent: parseInt(r.style.paddingLeft, 10) || 0,
          node: r.getAttribute('data-node-id'),
        }));
    const rowFor = (id: string) => container.querySelector(`.structure-node[data-node-id="${id}"]`);
    const at = (id: string) => rows().find((r) => r.node === id);

    const selected: string[] = [];
    const dropped: Record<string, unknown>[] = [];
    const render = (nodes: Node[], extra: Record<string, unknown> = {}) =>
      act(async () => {
        reactRoot.render(
          React.createElement(WithPanelView, null,
            React.createElement(asLoose(StructurePanel), panelProps(nodes, {
              onSelect: (id: string) => selected.push(id),
              onDropComponent: (name: string, target: Record<string, unknown>) => dropped.push({ name, ...target }),
              ...extra,
            }))
          )
        );
        await settle(20);
      });
    const expandAll = async () =>
      act(async () => {
        container.querySelector<HTMLElement>('.panel__head button')!.click();
        await settle(20);
      });

    await render([el('section', 'section', [AND, TERNARY, VALUE_ELSE, WORDS])]);
    await expandAll();

    const labels = rows().map((r) => r.label);
    expect(!!at('if-and'), ['the condition is a row', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('if-and')!.label === 'if command', ['it says what it tests', at('if-and')!.label].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!at('hero-command'), ['what is inside it is a row', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!at('and-then'), ['the branch it holds is not', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('hero-command')!.indent - at('if-and')!.indent === 16, ['so what is inside sits one level in, not two', `${at('hero-command')!.indent - at('if-and')!.indent}px`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(!!at('t-else'), ['a condition with an else names that else', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!at('t-then'), ['and still nothing for the then', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('signed-in')!.indent - at('if-ternary')!.indent === 16, ['the markup it renders sits one level into the condition', `${at('signed-in')!.indent - at('if-ternary')!.indent}px`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('t-else')!.indent === at('signed-in')!.indent, ['the else sits beside it, at the same level', `${at('t-else')!.indent} vs ${at('signed-in')!.indent}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('signed-out')!.indent - at('t-else')!.indent === 16, 'with its own markup under it').toBe(true);
    expect(labels.filter((l) => l === 'then').length === 0, ['and no row anywhere says "then"', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(!!at('v-heading'), ['an else holding a value is not empty', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!(at('v-heading') && at('v-heading')!.indent - at('v-else')!.indent === 16), ['the value sits under the else', at('v-heading') ? `${at('v-heading')!.indent - at('v-else')!.indent}px` : 'no row for it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!at('w-text'), ['an element with words in it still leaves them to the panel', labels.join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    {
      const row = rowFor('if-and')!;
      const dataTransfer = {
        types: ['atom/component'],
        getData: (type: string) => (type === 'atom/component' ? 'Button' : ''),
        dropEffect: 'move',
        effectAllowed: 'move',
      };
      const fire = (type: string) => {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'dataTransfer', { value: dataTransfer });
        row.dispatchEvent(ev);
      };
      await act(async () => {
        fire('dragover');
        fire('drop');
        await settle(20);
      });
      expect(dropped.length === 1, ['dropping on the condition is allowed', JSON.stringify(dropped)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(dropped[0]?.parentId === 'and-then', ['and lands in the branch, which is where the markup lives', JSON.stringify(dropped[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const press = async (key: string, from: string) => {
        selected.length = 0;
        await act(async () => {
          reactRoot.render(
            React.createElement(WithPanelView, null,
              React.createElement(asLoose(StructurePanel), panelProps(
                [el('section', 'section', [AND, TERNARY])],
                { selectedId: from, onSelect: (id: string) => selected.push(id) }
              ))
            )
          );
          await settle(10);
        });
        await act(async () => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          await settle(10);
        });
        return selected[0];
      };
      expect((await press('ArrowDown', 'if-and')) === 'hero-command', 'down from the condition reaches what is inside it').toBe(true);
      expect((await press('ArrowUp', 'hero-command')) === 'if-and', 'and up from there reaches the condition').toBe(true);
      expect((await press('ArrowDown', 'if-ternary')) === 'signed-in', 'down from a condition with an else reaches its markup, not a branch row').toBe(true);
      const leftOfElse = await press('ArrowLeft', 't-else');
      expect(leftOfElse === 'signed-in', ['left from the else reaches the markup beside it', String(leftOfElse)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const outOfElse = await press('ArrowUp', 't-else');
      expect(outOfElse === 'if-ternary', ['and up from it goes out to the condition', String(outOfElse)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    await act(async () => { reactRoot.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  test('a new condition is the one thing it is', () => {
    const app = fs.readFileSync(
      path.join(ROOT, 'electron-renderer', 'app', 'canvas', 'useCanvasActionHandlers.ts'),
      'utf8',
    );
    const insert = app.slice(app.search(/item\.type === ['"]cond['"]/), app.search(/item\.type === ['"]comment['"]/));
    expect(/op: ['"]&&['"]/.test(insert), ["a new condition is `test && (…)`", insert.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((insert.match(/kind: ['"]branch['"]/g) || []).length === 1, ['with one branch in it', insert.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/name: ['"]else['"]/.test(insert), 'and no else until one is asked for').toBe(true);
  });

  test('a folded comment, on whatever row it belongs to', () => {
    const css = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'manager-views.css'), 'utf8');
    const rule = css.slice(css.indexOf('.node-note {'));
    const note = /color:\s*rgba\(([^)]+)\)/.exec(rule.slice(0, rule.indexOf('}')));
    expect(!!note, ['the note is written as a colour with alpha', rule.slice(0, rule.indexOf('}'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const [r, g, b, a] = (note?.[1] ?? '0,0,0,1').split(',').map((n) => parseFloat(n));

    const over = (fg: number[], alpha: number, bg: number[]) => fg.map((f, i) => f * alpha + bg[i] * (1 - alpha));
    const lum = (c: number[]) => {
      const [rl, gl, bl] = c.map((v) => {
        const n = v / 255;
        return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
    };
    const ratio = (x: number[], y: number[]) => {
      const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
      return (hi + 0.05) / (lo + 0.05);
    };
    const panel = [25, 25, 25];
    const greenRow = over([121, 224, 156], 0.16, panel);
    const on = (bg: number[]) => ratio(over([r, g, b], a, bg), bg);

    expect(on(panel) > 4, ['it reads on the panel', on(panel).toFixed(2)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(on(greenRow) > 3.5, ['and on a green component row', on(greenRow).toFixed(2)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(on(panel) < 8, ['while staying quieter than the label beside it', on(panel).toFixed(2)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const grey = (bg: number[]) => ratio(over([102, 102, 102], 1, bg), bg);
    expect(on(greenRow) > grey(greenRow), ['better on green than the flat grey it replaced', `${on(greenRow).toFixed(2)} vs ${grey(greenRow).toFixed(2)}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});

describe('structure — the context menu', () => {
  const rightClick = async (container: HTMLElement, id: string) =>
    act(async () => {
      container
        .querySelector(`.structure-node[data-node-id="${id}"]`)!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
      await settle(10);
    });
  const item = (label: RegExp) =>
    [...document.querySelectorAll<HTMLElement>('.ctx-menu-item')].find((i) => label.test(i.textContent || ''));

  const setup = async (extra: Record<string, unknown>) => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), panelProps([el('card', 'div'), el('other', 'section')], extra))));
      await settle(20);
    });
    return { container, root };
  };

  test('Move styles to a class… is in the labels-and-styles group when the node has an element class', async () => {
    const moved: Array<{ id: string; name: string }> = [];
    const node: Node = {
      id: 'hero',
      kind: 'element',
      name: 'h1',
      props: { class: { type: 'string', value: 'ace-8oo2erj1' } },
      children: [],
    };
    const { container, root } = await setup({
      pageState: { editable: true, model: { nodes: [node], imports: [] } },
      onMoveToClass: (id: string, name: string) => moved.push({ id, name }),
    });
    try {
      await rightClick(container, 'hero');
      const moveItem = item(/move styles to a class/i);
      expect(!!moveItem, 'the menu offers it').toBe(true);
      expect(moveItem?.closest('[data-menu-group="labels-and-styles"]'), 'in the labels-and-styles group').not.toBeNull();
      await act(async () => { moveItem!.click(); await settle(5); });
      const field = document.querySelector<HTMLInputElement>('input[aria-label="Class to move styles to"]');
      if (!field) throw new Error('move field missing');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(field, 'hero');
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await settle(5);
      });
      expect(moved).toEqual([{ id: 'hero', name: 'hero' }]);
    } finally {
      root.unmount();
      container.remove();
    }
  });

  test('Convert to component acts on the row that was right-clicked', async () => {
    const converted: string[] = [];
    const { container, root } = await setup({ onConvertNode: (id: string) => converted.push(id), canConvertNode: () => true });
    try {
      await rightClick(container, 'other');
      const convert = item(/convert to component/i);
      expect(!!convert, 'the menu offers it').toBe(true);
      expect(convert!.classList.contains('disabled')).toBe(false);
      await act(async () => { convert!.click(); await settle(5); });
      expect(converted).toEqual(['other']);
      expect(document.querySelector('.ctx-menu'), 'and the menu closes').toBeNull();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  test('it is disabled for a node that cannot become a component', async () => {
    const converted: string[] = [];
    const { container, root } = await setup({ onConvertNode: (id: string) => converted.push(id), canConvertNode: () => false });
    try {
      await rightClick(container, 'card');
      const convert = item(/convert to component/i)!;
      expect(convert.classList.contains('disabled')).toBe(true);
      await act(async () => { convert.click(); await settle(5); });
      expect(converted).toEqual([]);
    } finally {
      root.unmount();
      container.remove();
    }
  });
});

describe('structure — unlinking a component', () => {
  const comp: Node = { id: 'btn', kind: 'component', name: 'Button', props: {}, children: null };
  // ShortcutTooltip reads the platform off the bridge.
  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const setup = async (extra: Record<string, unknown>) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), panelProps([el('wrap', 'div', [comp])], extra))));
      await settle(20);
    });
    return { container, root };
  };

  test('the selected component row has an unlink button that names the node', async () => {
    const unlinked: string[] = [];
    const { container, root } = await setup({
      selectedId: 'btn',
      onUnlinkNode: (id: string) => unlinked.push(id),
      canUnlinkNode: (id: string) => id === 'btn',
    });
    try {
      // The row is inside a collapsed parent until expanded.
      await act(async () => { container.querySelector<HTMLElement>('.panel__head button')!.click(); await settle(20); });
      const btn = container.querySelector<HTMLButtonElement>('button[aria-label="Unlink component"]')!;
      expect(!!btn, 'the selected component has the button').toBe(true);
      await act(async () => { btn.click(); await settle(5); });
      expect(unlinked).toEqual(['btn']);
    } finally {
      root.unmount();
      container.remove();
    }
  });

  test('a row that is not selected, or not a component, has no button', async () => {
    const { container, root } = await setup({
      selectedId: 'wrap',
      onUnlinkNode: () => {},
      canUnlinkNode: (id: string) => id === 'btn',
    });
    try {
      await act(async () => { container.querySelector<HTMLElement>('.panel__head button')!.click(); await settle(20); });
      expect(container.querySelector('button[aria-label="Unlink component"]')).toBeNull();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  test('the context menu offers Unlink component, and it acts on the right-clicked row', async () => {
    const unlinked: string[] = [];
    const { container, root } = await setup({
      onUnlinkNode: (id: string) => unlinked.push(id),
      canUnlinkNode: (id: string) => id === 'btn',
    });
    try {
      await act(async () => { container.querySelector<HTMLElement>('.panel__head button')!.click(); await settle(20); });
      await act(async () => {
        container.querySelector('.structure-node[data-node-id="btn"]')!
          .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }));
        await settle(10);
      });
      const item = [...document.querySelectorAll<HTMLElement>('.ctx-menu-item')].find((i) => /unlink component/i.test(i.textContent || ''))!;
      expect(item.classList.contains('disabled')).toBe(false);
      await act(async () => { item.click(); await settle(5); });
      expect(unlinked).toEqual(['btn']);
    } finally {
      root.unmount();
      container.remove();
    }
  });
});

describe('structure — multi-select highlight', () => {
  beforeEach(() => {
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
  });

  const marked = (container: HTMLElement, id: string) => {
    const row = container.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
    return {
      selected: row?.classList.contains('selected') === true,
      aria: row?.getAttribute('aria-selected'),
    };
  };

  test('highlights every selected element, and not the anchor element row while its pseudo is open', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const nodes = [el('a', 'div'), el('b', 'section')];
    await act(async () => {
      root.render(React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), panelProps(nodes, {
        selectedId: 'b',
        selectedIds: ['a', 'b'],
      }))));
      await settle(20);
    });
    expect(marked(container, 'a')).toEqual({ selected: true, aria: 'true' });
    expect(marked(container, 'b')).toEqual({ selected: true, aria: 'true' });

    await act(async () => {
      root.render(React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), panelProps(nodes, {
        selectedId: 'b',
        selectedIds: ['a', 'b'],
        pseudoScope: 'before',
        beforeIds: new Set(['b']),
      }))));
      await settle(20);
    });
    expect(marked(container, 'a')).toEqual({ selected: true, aria: 'true' });
    expect(marked(container, 'b')).toEqual({ selected: false, aria: 'false' });
    const pseudo = container.querySelector<HTMLElement>('[data-pseudo="before"][data-pseudo-for="b"]');
    expect(pseudo?.classList.contains('selected')).toBe(true);
    expect(pseudo?.getAttribute('aria-selected')).toBe('true');

    root.unmount();
    container.remove();
  });
});

describe('structure — revealing the selection', () => {
  test('selecting a nested node from outside the tree expands its ancestors', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const nodes = [el('outer', 'section', [el('middle', 'div', [el('deep', 'a')])])];
    const render = (selectedId: string | null) =>
      act(async () => {
        root.render(React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), panelProps(nodes, { selectedId }))));
        await settle(20);
      });
    const row = (id: string) => container.querySelector(`.structure-node[data-node-id="${id}"]`);
    try {
      await render(null);
      expect(row('outer')).not.toBeNull();
      expect(row('deep')).toBeNull();
      await render('deep');
      expect(row('middle')).not.toBeNull();
      expect(row('deep')).not.toBeNull();
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});

describe('structure — closing the context menu', () => {
  const open = async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(WithPanelView, null, React.createElement(asLoose(StructurePanel), panelProps([el('card', 'div')]))));
      await settle(20);
    });
    await act(async () => {
      container
        .querySelector('.structure-node[data-node-id="card"]')!
        .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
      await settle(10);
    });
    expect(document.querySelector('.ctx-menu')).not.toBeNull();
    return () => {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    };
  };

  test('Escape closes it', async () => {
    const done = await open();
    try {
      await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      expect(document.querySelector('.ctx-menu')).toBeNull();
    } finally { done(); }
  });

  test('a mousedown outside it closes it, and one inside does not', async () => {
    const done = await open();
    try {
      await act(async () => { document.querySelector('.ctx-menu-item')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
      expect(document.querySelector('.ctx-menu')).not.toBeNull();
      await act(async () => { document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
      expect(document.querySelector('.ctx-menu')).toBeNull();
    } finally { done(); }
  });
});
