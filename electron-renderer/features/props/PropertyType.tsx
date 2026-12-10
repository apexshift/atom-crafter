// Type field for PropertyEditor: searchable curated catalogue, or braces-toggle
// free type expression. Unsupported/custom types open in expression mode.
// Literal unions stay on the catalogue “Options (union)” choice while editing.

import React, { useState } from 'react';
import Select, { type SelectOption } from '../../primitives/ui/Select.tsx';
import { BracesIcon, CodeIcon, HelpCircleIcon } from '../../primitives/icons/index.ts';
import { literalOptions, UNION_TYPE_SEED } from '../../component-model/propertyOptions.ts';
import { PROPERTY_TYPE_CHOICES } from '../../property-editor/propertyTypeCatalogue.ts';
import { MAX_PROP_TYPE_LENGTH } from '../../../shared/componentProperties.ts';
import PropertyTypeLegend from './PropertyTypeLegend.tsx';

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
  const [showLegend, setShowLegend] = useState(false);
  const expression = mode === 'expression';
  const action = expression ? 'Use the type dropdown' : 'Write a type expression';

  return (
    <div className="prop-type-field" role="group" aria-label="Type expression">
      <div className="prop-type-heading">
        <span>Type</span>
        <div className="prop-type-actions">
          <button
            type="button"
            className={`prop-type-braces${showLegend ? ' is-on' : ''}`}
            aria-label="Type legend"
            title="Type legend"
            aria-pressed={showLegend}
            onClick={() => setShowLegend((v) => !v)}
          >
            <HelpCircleIcon size={12} />
          </button>
          <button
            type="button"
            className={`prop-type-braces${expression ? ' is-on' : ''}`}
            aria-label={action}
            title={action}
            aria-pressed={expression}
            disabled={disabled}
            onClick={() => setMode(expression ? 'dropdown' : 'expression')}
          >
            <BracesIcon size={12} />
          </button>
        </div>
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
      {showLegend && <PropertyTypeLegend />}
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
