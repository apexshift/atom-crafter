// Default-value control for PropertyEditor. Simple types (string / number /
// boolean / literal union) offer a braces toggle between a literal control
// and an expression binding field; other types stay in expression mode.

import React, { useState } from 'react';
import Select, { type SelectOption } from '../../primitives/ui/Select.tsx';
import { BracesIcon } from '../../primitives/icons/index.ts';
import { literalOptions } from '../../component-model/propertyOptions.ts';
import { ExpressionBindingField } from './propBindings.tsx';
import { MAX_PROP_DEFAULT_LENGTH } from '../../../shared/componentProperties.ts';
import PropDocHint from '../../primitives/ui/PropDocHint.tsx';

export type PropertyDefaultProps = {
  type: string;
  value: string;
  frontmatter?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function PropertyDefault({
  type,
  value,
  frontmatter = '',
  onChange,
  disabled,
}: PropertyDefaultProps) {
  const simple =
    ['string', 'number', 'boolean'].includes(type) || literalOptions(type) !== undefined;
  const [mode, setMode] = useState<'value' | 'expression'>(
    simple && isLiteralDefault(type, value) ? 'value' : 'expression'
  );
  const expression = mode === 'expression';
  const action = expression ? 'Use the default value control' : 'Write a default expression';

  return (
    <div className="prop-default" role="group" aria-label="Default value">
      <div className="prop-default-heading">
        <span>Default value<PropDocHint text="The fallback value used when this prop is not explicitly passed." /></span>
        {simple && (
          <button
            type="button"
            className={`prop-type-braces${expression ? ' is-on' : ''}`}
            title={action}
            aria-label={action}
            aria-pressed={expression}
            disabled={disabled}
            onClick={() => setMode((current) => (current === 'value' ? 'expression' : 'value'))}
          >
            <BracesIcon size={12} />
          </button>
        )}
      </div>
      {mode === 'value' && simple ? (
        <DefaultControl type={type} value={value} onChange={onChange} disabled={disabled} />
      ) : (
        <ExpressionBindingField
          value={value}
          bindCtx={{ frontmatter }}
          placeholder={'"Hello", 42, true, [], {…}'}
          disabled={disabled}
          onChange={(next) => {
            if (next.length <= MAX_PROP_DEFAULT_LENGTH) onChange(next);
          }}
        />
      )}
    </div>
  );
}

function DefaultControl({
  type,
  value,
  onChange,
  disabled,
}: {
  type: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const options = literalOptions(type);
  if (options || type === 'boolean') {
    const choices = [...new Set(options ?? ['true', 'false'])];
    const selectOptions: SelectOption<string>[] = [
      { value: '', label: 'No default' },
      ...choices.map((choice) => ({
        value: choice,
        label: propertyDefaultText(choice) ?? choice,
      })),
    ];
    return (
      <Select
        value={defaultChoice(choices, value)}
        options={selectOptions}
        onChange={onChange}
        disabled={disabled}
        searchable
        searchPlaceholder="Search defaults…"
        ariaLabel="Default value"
      />
    );
  }
  if (type === 'number') {
    return (
      <input
        aria-label="Default number"
        type="number"
        step="any"
        disabled={disabled}
        value={Number.isFinite(Number(value)) ? value : ''}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <input
      aria-label="Default text"
      disabled={disabled}
      value={propertyDefaultText(value) ?? ''}
      maxLength={MAX_PROP_DEFAULT_LENGTH - 2}
      onChange={(event) => onChange(JSON.stringify(event.target.value))}
    />
  );
}

export function propertyDefaultText(expression: string): string | undefined {
  if (!expression) return '';
  // Unescaped single quotes are common in Astro defaults; complex escapes use expression mode.
  if (/^'[^'\\]*'$/.test(expression)) return expression.slice(1, -1);
  try {
    const parsed: unknown = JSON.parse(expression);
    return typeof parsed === 'string' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function defaultChoice(choices: readonly string[], expression: string): string {
  return (
    choices.find(
      (choice) =>
        choice === expression ||
        (propertyDefaultText(choice) !== undefined &&
          propertyDefaultText(choice) === propertyDefaultText(expression))
    ) ?? ''
  );
}

function isLiteralDefault(type: string, defaultValue: string): boolean {
  if (!defaultValue) return true;
  const options = literalOptions(type);
  if (options) return defaultChoice(options, defaultValue) !== '';
  switch (type) {
    case 'string':
      return propertyDefaultText(defaultValue) !== undefined;
    case 'number':
      return Number.isFinite(Number(defaultValue));
    case 'boolean':
      return defaultValue === 'true' || defaultValue === 'false';
    default:
      return false;
  }
}
