// Literal-union Options editor for PropertyEditor. Shown only when the type is
// a union of literals. Add / edit / remove / reorder via ListField; last option
// cannot be removed. Reorders report as immediate; edits stay draft until Save.
// consumer: prop schema Options list inside PropertyEditor (#394)

import React, { useRef } from 'react';
import { arrayItems, arrayText, moveItem } from '../../component-model/arrayValue.js';
import {
  literalOptions,
  optionLabel,
  type PropertyOptionRename,
} from '../../component-model/propertyOptions.ts';
import ListField, { type ListFieldChange } from '../../primitives/ListField.tsx';

export type PropertyOptionChange =
  | {
      kind: 'draft';
      type: string;
      rename: PropertyOptionRename | undefined;
    }
  | { kind: 'reorder'; type: string };

export type PropertyOptionsProps = {
  type: string;
  disabled?: boolean;
  onChange: (change: PropertyOptionChange) => void;
};

export default function PropertyOptions({ type, disabled = false, onChange }: PropertyOptionsProps) {
  // Retain the original scalar kind through intermediate edits such as '-' in a number.
  const scalarKind = useRef<'text' | 'literal' | undefined>(undefined);
  const options = literalOptions(type);
  if (!options) return null;

  const value = arrayText(options.map((option) => ({ text: optionLabel(option), quote: '"' })));

  const change = (nextValue: string, immediate: boolean, listChange?: ListFieldChange) => {
    if (disabled || !listChange) return;
    if (listChange.kind === 'edit') {
      const original = options[listChange.index];
      if (original !== undefined) {
        scalarKind.current ??= /^["']/.test(original) ? 'text' : 'literal';
      }
    }
    const next = changePropertyOptionList(options, nextValue, listChange, scalarKind.current ?? 'text');
    if (immediate) scalarKind.current = undefined;
    const nextType = next.options.join(' | ');
    onChange(
      listChange.kind === 'move'
        ? { kind: 'reorder', type: nextType }
        : { kind: 'draft', type: nextType, rename: next.rename }
    );
  };

  return (
    <div className="prop-options">
      <span>Options</span>
      <ListField value={value} onChange={change} disabled={disabled} itemsMin={1} />
    </div>
  );
}

function changePropertyOptionList(
  options: readonly string[],
  value: string,
  change: ListFieldChange,
  scalarKind: 'text' | 'literal'
): { options: readonly string[]; rename?: PropertyOptionRename } {
  switch (change.kind) {
    case 'move':
      return { options: moveItem([...options], change.index, change.gap) };
    case 'remove':
      return { options: options.filter((_, index) => index !== change.index) };
    case 'add': {
      const item = arrayItems(value)?.at(-1);
      if (!item || item.fields) return { options };
      return { options: [...options, JSON.stringify(item.text)] };
    }
    case 'edit': {
      const original = options[change.index];
      const item = arrayItems(value)?.[change.index];
      if (original === undefined || !item || item.fields) return { options };
      const replacement = optionExpression(original, item.text, scalarKind);
      return {
        options: options.map((option, index) => (index === change.index ? replacement : option)),
        rename: { from: original, to: replacement },
      };
    }
    default: {
      const _exhaustive: never = change;
      return _exhaustive;
    }
  }
}

function optionExpression(original: string, text: string, scalarKind: 'text' | 'literal'): string {
  if (optionLabel(original) === text) return original;
  if (scalarKind === 'literal' && /^(?:-?\d+(?:\.\d+)?|true|false)$/.test(text.trim())) {
    return text.trim();
  }
  return JSON.stringify(text);
}
