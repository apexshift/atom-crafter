// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  CHANGE_TAG_DISABLED_HINT,
  ELEMENT_MENU_GROUPS,
  chipCanChangeTag,
  elementMenuItems,
  groupedMenuItems,
  menuHeader,
} from '../../electron-renderer/features/structure/elementMenu.ts';
import type { StructureChip } from '../../electron-renderer/features/structure/rowList.ts';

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
      'components',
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
    expect(byGroup['clipboard']).toEqual(['copy', 'paste', 'duplicate', 'delete']);
    expect(byGroup['visibility']).toEqual(['hide']);
    expect(byGroup['branch']).toEqual(['expand-inside']);
    expect(byGroup['components']).toEqual(['unlink', 'convert']);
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

  test('Open component sits in the components group on a component row', () => {
    const items = elementMenuItems(
      { kind: 'component', chip: { ...chip('Button'), tone: 'component' }, hasKids: false },
      { ...caps, canOpenComponent: true, canUnlink: true, canConvert: false, canRename: true },
    );
    const components = groupedMenuItems(items).find((entry) => entry.group === 'components');
    expect(components?.items.map((item) => item.action)).toEqual(['open-component', 'unlink', 'convert']);
  });
});
