// Type field for PropertyEditor: searchable curated catalogue, or braces-toggle
// free type expression. Unsupported/custom types open in expression mode.
// Literal unions stay on the catalogue “Options (union)” choice while editing.

import React, { useState } from 'react';
import Select, { type SelectOption } from '../ui/Select.tsx';
import { BracesIcon, CodeIcon } from '../icons/index.ts';
import { literalOptions, UNION_TYPE_SEED } from '../propertyOptions.ts';
import { PROPERTY_TYPE_CHOICES } from '../propertyTypeCatalogue.ts';
import { MAX_PROP_TYPE_LENGTH } from '../../shared/componentProperties.ts';

export type PropertyTypeProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function PropertyType({ value, onChange, disabled }: PropertyTypeProps) {
  const supported =
    PROPERTY_TYPE_CHOICES.some((option) => option.value === value) ||
    literalOptions(value) !== undefined;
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
  const choices = PROPERTY_TYPE_CHOICES.map((option) =>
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
