// Type field for PropertyEditor: searchable curated catalogue, or braces-toggle
// free type expression. Unsupported/custom types open in expression mode.
// Literal unions stay on the catalogue “Options (union)” choice while editing.

import React, { useState } from 'react';
import Select, { type SelectOption } from '../ui/Select.tsx';
import {
  BracesIcon,
  CalendarIcon,
  CloseIcon,
  CodeIcon,
  CollectionIcon,
  ComponentPropertiesIcon,
  FieldNumberIcon,
  FieldSwitchIcon,
  HelpCircleIcon,
  HistoryIcon,
  ListIcon,
  MoreIcon,
  PointerEventsNoneIcon,
  SlotIcon,
  SparkleIcon,
  TagIcon,
  TextIcon,
} from '../icons/index.ts';
import { literalOptions, UNION_TYPE_SEED } from '../propertyOptions.ts';
import { MAX_PROP_TYPE_LENGTH } from '../../shared/componentProperties.ts';

const TYPE_CHOICES: readonly SelectOption<string>[] = [
  { value: 'string', label: 'string', hint: 'Text / link', icon: <TextIcon size={14} /> },
  { value: 'number', label: 'number', icon: <FieldNumberIcon size={14} /> },
  { value: 'boolean', label: 'boolean', hint: 'Switch', icon: <FieldSwitchIcon size={14} /> },
  {
    value: UNION_TYPE_SEED,
    label: 'Options (union)',
    hint: 'Literal choices',
    icon: <ComponentPropertiesIcon size={14} />,
  },
  {
    value: 'readonly string[]',
    label: 'Array',
    hint: 'readonly string[]',
    icon: <ListIcon size={14} />,
  },
  {
    value: 'readonly [string, number]',
    label: 'Tuple',
    hint: 'readonly [string, number]',
    icon: <CollectionIcon size={14} />,
  },
  {
    value: 'Record<string, unknown>',
    label: 'Record',
    hint: 'Object / attributes',
    icon: <BracesIcon size={14} />,
  },
  { value: 'object', label: 'object', icon: <BracesIcon size={14} /> },
  {
    value: '(value: string) => void',
    label: 'Function',
    hint: 'Callback',
    icon: <CodeIcon size={14} />,
  },
  { value: 'Date', label: 'Date', icon: <CalendarIcon size={14} /> },
  {
    value: 'Promise<string>',
    label: 'Promise',
    hint: 'Promise<string>',
    icon: <HistoryIcon size={14} />,
  },
  { value: 'bigint', label: 'bigint', icon: <FieldNumberIcon size={14} /> },
  { value: 'symbol', label: 'symbol', icon: <TagIcon size={14} /> },
  { value: 'null', label: 'null', icon: <CloseIcon size={14} /> },
  { value: 'undefined', label: 'undefined', icon: <MoreIcon size={14} /> },
  { value: 'unknown', label: 'unknown', icon: <HelpCircleIcon size={14} /> },
  { value: 'never', label: 'never', icon: <PointerEventsNoneIcon size={14} /> },
  { value: 'void', label: 'void', icon: <SlotIcon size={14} /> },
  { value: 'any', label: 'any', hint: 'Unchecked value', icon: <SparkleIcon size={14} /> },
];

export type PropertyTypeProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function PropertyType({ value, onChange, disabled }: PropertyTypeProps) {
  const supported =
    TYPE_CHOICES.some((option) => option.value === value) || literalOptions(value) !== undefined;
  const [mode, setMode] = useState<'dropdown' | 'expression'>(supported ? 'dropdown' : 'expression');
  const expression = mode === 'expression';
  const action = expression ? 'Use the type dropdown' : 'Write a type expression';

  return (
    <div className="cpp_type-field" role="group" aria-label="Type expression">
      <div className="cpp_type-heading">
        <span>Type</span>
        <button
          type="button"
          className={`cpp_type-braces${expression ? ' is-on' : ''}`}
          aria-label={action}
          title={action}
          aria-pressed={expression}
          disabled={disabled}
          onClick={() => setMode(expression ? 'dropdown' : 'expression')}
        >
          <BracesIcon size={12} />
        </button>
      </div>
      {expression ? (
        <input
          aria-label="Type expression"
          value={value}
          disabled={disabled}
          maxLength={MAX_PROP_TYPE_LENGTH}
          spellCheck={false}
          autoFocus
          placeholder="string"
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Select
          value={value}
          options={propertyTypeChoices(value)}
          onChange={onChange}
          disabled={disabled}
          searchable
          searchPlaceholder="Search types…"
          ariaLabel="Type"
        />
      )}
    </div>
  );
}

function propertyTypeChoices(type: string): SelectOption<string>[] {
  // Toggling modes must preserve custom expressions and existing union options.
  const choices = TYPE_CHOICES.map((option) =>
    option.value === UNION_TYPE_SEED && literalOptions(type) ? { ...option, value: type } : option
  );
  return choices.some((option) => option.value === type)
    ? choices
    : [
        {
          value: type,
          label: type || 'Choose a type',
          hint: 'Custom type',
          icon: <CodeIcon size={14} />,
        },
        ...choices,
      ];
}
