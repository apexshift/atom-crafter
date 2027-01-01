// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  CHANGE_TAG_DISABLED_HINT,
  ELEMENT_MENU_GROUPS,
  SELECT_ONE_REASON,
  chipCanChangeTag,
  elementMenuItems,
  groupedMenuItems,
  menuHeader,
  menuTitle,
  structureInsertCaps,
} from '../../electron-renderer/features/structure/elementMenu.ts';
import type { StructureChip } from '../../electron-renderer/features/structure/rowList.ts';
import { STRUCTURE_INSERT_REASONS } from '../../engine/page/structureInsert.ts';
import { STRUCTURE_WRAP_REASONS } from '../../engine/page/structureWrap.ts';
import { page } from '../helpers/pageModel.ts';
import type { Node } from '../../engine/page/node.ts';

const chip = (title: string, disabled = false): StructureChip => ({
  text: title,
  title,
  italic: false,
  tone: 'element',
  disabled,
});

const caps = {
  hasLabel: false,
  canRename: true,
  canPaste: true,
  canMoveToClass: false,
  canConvert: true,
  canUnlink: false,
  canOpenComponent: false,
  hideLabel: 'Hide element' as const,
  subtree: null,
};

describe('element menu', () => {
  test('groups stay in spec order and skip empty ones', () => {
    expect([...ELEMENT_MENU_GROUPS]).toEqual([
      'move',
      'layout',
      'labels-and-styles',
      'clipboard',
      'visibility',
      'structure',
      'branch',
      'components',
    ]);
    const items = elementMenuItems({ kind: 'element', chip: chip('h1'), hasKids: false }, caps);
    expect(groupedMenuItems(items).map((entry) => entry.group)).toEqual([
      'labels-and-styles',
      'clipboard',
      'visibility',
      'structure',
      'components',
    ]);
    const withMove = elementMenuItems(
      { kind: 'element', chip: chip('h1'), hasKids: false },
      {
        ...caps,
        move: {
          out: { disabled: true, tooltip: 'This element has no parent to move out of.' },
          in: { disabled: true, tooltip: 'There is no previous sibling to move into.' },
          up: { disabled: true },
          down: { disabled: true },
        },
      },
    );
    expect(groupedMenuItems(withMove).map((entry) => entry.group)).toEqual([
      'move',
      'labels-and-styles',
      'clipboard',
      'visibility',
      'structure',
      'components',
    ]);
    expect(withMove.filter((item) => item.group === 'move').map((item) => item.action)).toEqual([
      'move-out',
      'move-in',
      'move-up',
      'move-down',
    ]);
  });

  test('fills existing actions and keeps Change tag in labels-and-styles', () => {
    const items = elementMenuItems(
      { kind: 'element', chip: chip('div'), hasKids: true },
      { ...caps, canMoveToClass: true, subtree: 'expand' },
    );
    const byGroup = Object.fromEntries(
      groupedMenuItems(items).map((entry) => [entry.group, entry.items.map((item) => item.action)]),
    );
    expect(byGroup['labels-and-styles']).toEqual(['rename', 'change-tag', 'move-to-class']);
    expect(byGroup['clipboard']).toEqual(['copy', 'cut', 'paste', 'duplicate', 'delete']);
    expect(byGroup['visibility']).toEqual(['hide', 'hide-on-canvas']);
    expect(byGroup['structure']).toEqual([
      'add-child',
      'add-child-search',
      'insert-after',
      'insert-after-search',
      'wrap-in-div',
      'unwrap',
    ]);
    expect(byGroup['branch']).toEqual(['expand-inside']);
    expect(byGroup['components']).toEqual(['convert']);
    expect(items.some((item) => item.action === 'unlink')).toBe(false);
  });

  test('a tag with no family disables Change tag, and a family tag does not', () => {
    const img = elementMenuItems({ kind: 'element', chip: chip('img', true), hasKids: false }, caps);
    const change = img.find((item) => item.action === 'change-tag');
    expect(change?.disabled).toBe(true);
    expect(change?.tooltip).toBe(CHANGE_TAG_DISABLED_HINT);
    const heading = elementMenuItems({ kind: 'element', chip: chip('h1'), hasKids: false }, caps);
    expect(heading.find((item) => item.action === 'change-tag')?.disabled).toBeFalsy();
    expect(chipCanChangeTag('element', 'img')).toBe(false);
    expect(chipCanChangeTag('element', 'h1')).toBe(true);
    expect(chipCanChangeTag('component', 'button')).toBe(false);
  });

  test('the header is the tag and the label', () => {
    expect(menuHeader({ chip: chip('section'), label: 'Hero' })).toEqual({ tag: 'section', label: 'Hero' });
  });

  test('the menu title joins tag and label with a middle dot', () => {
    expect(menuTitle('h1', 'Hero')).toBe('h1 · Hero');
    expect(menuTitle('HERO001', 'Hero')).toBe('HERO001 · Hero');
    expect(menuTitle('Layout', 'Base')).toBe('Layout · Base');
    expect(menuTitle('div', '')).toBe('div');
  });

  test('the visibility group is Hide or Show element plus Hide on canvas', () => {
    const hidden = elementMenuItems(
      { kind: 'element', chip: chip('h1'), hasKids: false },
      { ...caps, hideLabel: 'Show element' },
    );
    const visibility = groupedMenuItems(hidden).find((entry) => entry.group === 'visibility');
    expect(visibility?.items.map((item) => item.label)).toEqual(['Show element', 'Hide on canvas']);
    const shown = elementMenuItems({ kind: 'element', chip: chip('h1'), hasKids: false }, caps);
    expect(shown.find((item) => item.action === 'hide')?.shortcut).toBe('⇧⌘H');
    expect(shown.find((item) => item.action === 'hide')?.label).toBe('Hide element');
  });

  test('the structure group is Add child, Insert after, Wrap in Div, and Unwrap', () => {
    const items = elementMenuItems({ kind: 'element', chip: chip('div'), hasKids: false }, caps);
    const structure = groupedMenuItems(items).find((entry) => entry.group === 'structure');
    expect(structure?.items.map((item) => item.label)).toEqual([
      'Add child',
      'Add child…',
      'Insert after',
      'Insert after…',
      'Wrap in Div',
      'Unwrap',
    ]);
    expect(items.find((item) => item.action === 'wrap-in-div')?.shortcut).toBe('⌘⌥G');
    expect(items.some((item) => /before/i.test(item.label))).toBe(false);
  });

  test('Wrap in Div is disabled with the not-siblings reason', () => {
    const items = elementMenuItems(
      { kind: 'element', chip: chip('h1'), hasKids: false },
      { ...caps, wrap: { disabled: true, tooltip: STRUCTURE_WRAP_REASONS.notSiblings } },
    );
    const wrap = items.find((item) => item.action === 'wrap-in-div');
    expect(wrap?.disabled).toBe(true);
    expect(wrap?.tooltip).toBe(STRUCTURE_WRAP_REASONS.notSiblings);
  });

  test('a slot row only offers the structure group', () => {
    const items = elementMenuItems(
      { kind: 'slot', chip: null, hasKids: false },
      { ...caps, canRename: false, addChild: { disabled: false }, insertAfter: { disabled: true, tooltip: 'Insert after is not available on a slot.' } },
    );
    expect(groupedMenuItems(items).map((entry) => entry.group)).toEqual(['structure']);
    expect(items.find((item) => item.action === 'insert-after')?.disabled).toBe(true);
    expect(items.some((item) => item.action === 'wrap-in-div' || item.action === 'unwrap')).toBe(false);
  });

  test('void and no-default-slot disable Add child, and Add child… stays open for a heading', () => {
    const img = structureInsertCaps(
      page([{ id: 'pic', kind: 'element', name: 'img', props: {}, children: [] }]),
      { kind: 'element', nodeId: 'pic', slot: null },
      [],
    );
    expect(img.addChild).toEqual({ disabled: true, tooltip: STRUCTURE_INSERT_REASONS.voidChild });
    expect(img.addChildSearch).toEqual({ disabled: true, tooltip: STRUCTURE_INSERT_REASONS.voidChild });
    const heading = structureInsertCaps(
      page([{ id: 'h', kind: 'element', name: 'h1', props: {}, children: [] }]),
      { kind: 'element', nodeId: 'h', slot: null },
      [],
    );
    expect(heading.addChild).toEqual({ disabled: true, tooltip: STRUCTURE_INSERT_REASONS.cannotHold });
    expect(heading.addChildSearch?.disabled).toBe(false);
    const card: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [] };
    const host = structureInsertCaps(page([card]), { kind: 'element', nodeId: 'card', slot: null }, [
      { name: 'Card', slots: ['header'] },
    ]);
    expect(host.addChild).toEqual({ disabled: true, tooltip: STRUCTURE_INSERT_REASONS.noDefaultSlot });
    expect(host.addChildSearch).toEqual({ disabled: true, tooltip: STRUCTURE_INSERT_REASONS.noDefaultSlot });
    const slot = structureInsertCaps(page([card]), { kind: 'slot', nodeId: 'card', slot: 'header' }, [
      { name: 'Card', slots: ['header'] },
    ]);
    expect(slot.addChild?.disabled).toBe(false);
    expect(slot.insertAfter).toEqual({ disabled: true, tooltip: STRUCTURE_INSERT_REASONS.notOnSlot });
  });

  test('Open component sits in the components group on a component row', () => {
    const items = elementMenuItems(
      { kind: 'component', chip: { ...chip('Button'), tone: 'component' }, hasKids: false },
      { ...caps, canOpenComponent: true, canUnlink: true, canConvert: false, canRename: true },
    );
    const components = groupedMenuItems(items).find((entry) => entry.group === 'components');
    expect(components?.items.map((item) => item.action)).toEqual(['open-component', 'unlink']);
    expect(items.some((item) => item.action === 'convert')).toBe(false);
  });

  test('several selected elements disable one-element actions with a reason', () => {
    const items = elementMenuItems(
      { kind: 'component', chip: { ...chip('Button'), tone: 'component' }, hasKids: true },
      {
        ...caps,
        selectedCount: 2,
        canMoveToClass: true,
        canOpenComponent: true,
        canUnlink: true,
        canConvert: true,
        addChild: { disabled: false },
        addChildSearch: { disabled: false },
        insertAfter: { disabled: false },
        insertAfterSearch: { disabled: false },
      },
    );
    const disabled = (action: string) => items.find((item) => item.action === action);
    for (const action of [
      'rename',
      'change-tag',
      'move-to-class',
      'open-component',
      'unlink',
      'add-child',
      'add-child-search',
      'insert-after',
      'insert-after-search',
    ]) {
      expect(disabled(action)?.disabled, action).toBe(true);
      expect(disabled(action)?.tooltip, action).toBe(SELECT_ONE_REASON);
    }
    expect(disabled('convert')).toBeUndefined();
    expect(disabled('copy')?.disabled).toBeFalsy();
    expect(disabled('cut')?.disabled).toBeFalsy();
    expect(disabled('duplicate')?.disabled).toBeFalsy();
    expect(disabled('delete')?.disabled).toBeFalsy();
    expect(disabled('hide')?.disabled).toBeFalsy();
    expect(disabled('hide-on-canvas')?.disabled).toBeFalsy();
  });

  test('a single selected element keeps those actions enabled, subject to existing rules', () => {
    const items = elementMenuItems(
      { kind: 'element', chip: chip('h1'), hasKids: false },
      { ...caps, selectedCount: 1, canUnlink: false, canConvert: true },
    );
    expect(items.find((item) => item.action === 'rename')?.disabled).toBeFalsy();
    expect(items.find((item) => item.action === 'change-tag')?.disabled).toBeFalsy();
    expect(items.find((item) => item.action === 'convert')?.disabled).toBeFalsy();
    expect(items.find((item) => item.action === 'unlink')).toBeUndefined();
    const img = elementMenuItems(
      { kind: 'element', chip: chip('img', true), hasKids: false },
      { ...caps, selectedCount: 1 },
    );
    expect(img.find((item) => item.action === 'change-tag')?.disabled).toBe(true);
    expect(img.find((item) => item.action === 'change-tag')?.tooltip).toBe(CHANGE_TAG_DISABLED_HINT);
  });
});
