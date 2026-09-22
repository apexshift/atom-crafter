// Type picker for PropertyEditor: a free-text field (so any TypeScript type
// string works — custom types, literal unions, arrays) with autocomplete
// suggestions for the common cases, so those don't need to be typed out.

import React, { useState } from 'react';

export const COMMON_PROPERTY_TYPES = [
  'string',
  'number',
  'boolean',
  'string[]',
  'number[]',
  'Record<string, string>',
];

export type PropertyTypeProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function PropertyType({ value, onChange, disabled }: PropertyTypeProps) {
  const [open, setOpen] = useState(false);
  const trimmed = value.trim();
  const matches = COMMON_PROPERTY_TYPES.filter((t) => t !== trimmed && t.startsWith(trimmed));

  return (
    <div className="cpp_type-field">
      <input
        value={value}
        disabled={disabled}
        placeholder="string"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && !disabled && matches.length > 0 && (
        <div className="cpp_type-suggestions" role="listbox">
          {matches.map((t) => (
            <button
              key={t}
              type="button"
              className="cpp_type-suggestion"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(t);
                setOpen(false);
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
