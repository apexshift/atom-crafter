import { namesIn } from '../../../engine/class/classAttr.ts';
import { clientDirectiveOf } from '../../../engine/page/astroMeta.ts';
import { noteText } from '../../../engine/drag/treeSelection.ts';
import {
  hasProps,
  nameOf,
  propsOf,
  type CommentNode,
  type Node,
} from '../../../engine/page/node.ts';
import { isElementClass } from '../../../shared/elementClass.ts';

export const STRUCTURE_CHIP_MAX = 14;
export const STRUCTURE_INDENT_PX = 9;

export type StructureChipTone = 'element' | 'component';

export type StructureChip = {
  text: string;
  title: string;
  italic: boolean;
  tone: StructureChipTone;
};

export type StructureRowIcon =
  | 'none'
  | 'cube'
  | 'text'
  | 'comment'
  | 'code'
  | 'repeat'
  | 'branch'
  | 'corner'
  | 'file'
  | 'layout'
  | 'image';

export type StructureRowKind =
  | 'element'
  | 'component'
  | 'text'
  | 'comment'
  | 'raw'
  | 'map'
  | 'cond'
  | 'branch'
  | 'chunk-group'
  | 'expr'
  | 'layout'
  | 'pseudo'
  | 'slot-divider'
  | 'asset';

export type StructureFace = {
  kind: StructureRowKind;
  icon: StructureRowIcon;
  chip: StructureChip | null;
  label: string;
  labelItalic: boolean;
  hint: string | null;
  island: string | null;
};

function classNamesOf(node: Node): string[] {
  if (!hasProps(node)) return [];
  const props = node.props;
  return [...namesIn(props?.['class']), ...namesIn(props?.['class:list'])];
}

export function firstSharedClass(
  node: Node,
  live: readonly string[] | undefined,
): string | null {
  const source = classNamesOf(node).find((name) => !isElementClass(name));
  if (source) return source;
  return live?.find((name) => !isElementClass(name)) ?? null;
}

function clipChip(full: string, italic: boolean, tone: StructureChipTone): StructureChip {
  const text = full.length > STRUCTURE_CHIP_MAX ? full.slice(0, STRUCTURE_CHIP_MAX) : full;
  return { text, title: full, italic, tone };
}

function dottedClass(name: string | null): string {
  return name ? `.${name}` : '';
}

function slotNameOf(node: Node): string | null {
  const named = propsOf(node)?.['name'];
  if (named?.type === 'string') {
    const value = String(named.value ?? '').trim();
    if (value) return value;
  }
  return null;
}

function truncate(value: unknown, max: number): string {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function namedFace(
  kind: StructureRowKind,
  icon: StructureRowIcon,
  chip: StructureChip | null,
  label: string,
  extra: Partial<Pick<StructureFace, 'labelItalic' | 'hint' | 'island'>> = {},
): StructureFace {
  return {
    kind,
    icon,
    chip,
    label,
    labelItalic: extra.labelItalic ?? false,
    hint: extra.hint ?? null,
    island: extra.island ?? null,
  };
}

function taggedFace(
  node: Node,
  note: CommentNode | null,
  live: readonly string[] | undefined,
  liveTag: string | undefined,
  tone: StructureChipTone,
  icon: StructureRowIcon,
  kind: StructureRowKind,
): StructureFace {
  const comment = note ? noteText(note.value).replace(/\s+/g, ' ') : '';
  const shared = dottedClass(firstSharedClass(node, live));
  const slot = nameOf(node) === 'slot' ? slotNameOf(node) : null;
  const dynamic = 'dynamicTag' in node && !!node.dynamicTag;
  const tagName = nameOf(node) ?? '';
  let chip: StructureChip;
  if (dynamic) {
    chip = liveTag
      ? clipChip(liveTag, false, 'element')
      : clipChip('TAG', true, 'element');
  } else {
    chip = clipChip(tagName, false, tone);
  }
  const label = comment || slot || shared;
  return namedFace(kind, icon, chip, label, {
    island: kind === 'component' ? clientDirectiveOf(node) : null,
  });
}

export function rowFace(
  node: Node,
  note: CommentNode | null,
  live: readonly string[] | undefined,
  liveTag: string | undefined,
  currentLayoutName: string | null | undefined,
): StructureFace {
  if (node.id === 'layout') {
    const label = nameOf(node) || currentLayoutName || '';
    const hint =
      currentLayoutName && currentLayoutName !== label ? currentLayoutName : null;
    return namedFace('layout', 'layout', null, label, { hint });
  }
  switch (node.kind) {
    case 'text':
      return namedFace('text', 'text', null, truncate(node.value, 34), { labelItalic: true });
    case 'comment':
      return namedFace('comment', 'comment', null, truncate((node.value ?? '').trim(), 30));
    case 'raw':
      return namedFace('raw', 'code', null, node.name ?? '');
    case 'raw-line':
      return namedFace('raw', 'code', null, truncate(node.value, 30));
    case 'element':
      return taggedFace(node, note, live, liveTag, 'element', 'none', 'element');
    case 'chunk-group':
      return namedFace('chunk-group', 'file', null, node.name ?? '');
    case 'expr':
      return namedFace('expr', 'code', null, truncate((node.value ?? '').replace(/\s+/g, ' '), 34));
    case 'map': {
      const head = node.head ?? '';
      const at = head.indexOf('.map');
      return namedFace('map', 'repeat', null, at > 0 ? head.slice(0, at + 4) : truncate(head, 24));
    }
    case 'cond':
      return namedFace('cond', 'branch', null, truncate(`if ${node.test ?? ''}`, 40));
    case 'branch':
      return namedFace('branch', 'corner', null, node.name === 'else' ? 'else' : 'then');
    case 'component':
      if (node.dynamicTag) {
        return taggedFace(node, note, live, liveTag, 'element', 'none', 'element');
      }
      if (node.astroAsset) {
        return namedFace('asset', 'image', null, node.name ?? '');
      }
      return taggedFace(node, note, live, liveTag, 'component', 'cube', 'component');
    default: {
      const _exhaustive: never = node;
      void _exhaustive;
      return namedFace('element', 'none', null, '');
    }
  }
}
