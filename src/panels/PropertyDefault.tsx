// Default-value input for PropertyEditor. A boolean prop gets true/false
// toggle buttons rather than a text field — the raw expression is still what
// gets sent (`saveDefinitionBinding` writes it as `= true` / `= false`), this
// just picks it without typing it.

import React from 'react';
import { propertyTypeKind } from './PropertyTypeIcon.tsx';

export type PropertyDefaultProps = {
  type: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function PropertyDefault({ type, value, onChange, disabled }: PropertyDefaultProps) {
  if (propertyTypeKind(type) === 'boolean') {
    return (
      <div className="cpp_default-bool" role="group" aria-label="Default value">
        {(['true', 'false'] as const).map((v) => (
          <button
            key={v}
            type="button"
            disabled={disabled}
            aria-pressed={value === v}
            className={`ghost${value === v ? ' is-on' : ''}`}
            onClick={() => onChange(value === v ? '' : v)}
          >
            {v}
          </button>
        ))}
      </div>
    );
  }

  return (
    <input
      value={value}
      disabled={disabled}
      placeholder="undefined"
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
