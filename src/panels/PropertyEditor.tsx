// The form shown when a prop row is selected, or "Add property" is tapped.
// Uncontrolled from the parent's perspective: it holds its own draft and
// only reports upward on Save, via `key={selection}` in PropertyPanelContent
// forcing a fresh mount (and fresh draft) whenever the selection changes.

import React, { useState } from 'react';
import type { ComponentProperty, PropertyChange } from '../../shared/componentProperties.ts';
import PropertyType from './PropertyType.tsx';
import PropertyDefault from './PropertyDefault.tsx';

export const EMPTY_PROPERTY: ComponentProperty = {
  name: '',
  type: 'string',
  optional: true,
  readonly: false,
  editing: 'editable',
};

export type PropertyEditorProps = {
  prop: ComponentProperty;
  /** True for "Add property" — false for an existing row. `save` has no
   *  rename kind (that's project-wide rename, #274), so an existing prop's
   *  name is fixed here: editing it would add a new member under the new
   *  name and leave the old one behind rather than renaming it in place. */
  isNew?: boolean;
  /** The prop's own `readonly` TypeScript modifier — distinct from `advanced`
   *  (the whole file being too complex). `saveDefinition`'s rewrite has no
   *  way to re-emit `readonly` (shared/componentProperties.ts's `save`
   *  change carries no such field), so saving any edit here would silently
   *  drop it. The form stays view-only until that round-trips. */
  readOnly?: boolean;
  busy?: boolean;
  onSave: (change: Extract<PropertyChange, { kind: 'save' }>) => void;
  onCancel: () => void;
};

export default function PropertyEditor({ prop, isNew, readOnly, busy, onSave, onCancel }: PropertyEditorProps) {
  const [name, setName] = useState(prop.name);
  const [type, setType] = useState(prop.type);
  const [required, setRequired] = useState(!prop.optional);
  const [defaultValue, setDefaultValue] = useState(prop.defaultValue ?? '');
  const [description, setDescription] = useState(prop.description ?? '');

  const fieldsDisabled = !!busy || !!readOnly;
  const nameDisabled = fieldsDisabled || !isNew;
  const canSave = !readOnly && name.trim().length > 0 && type.trim().length > 0 && !busy;

  const save = () => {
    if (!canSave) return;
    onSave({
      // An existing prop's name is fixed (see isNew above) — send the
      // original, not whatever the disabled field happens to hold.
      kind: 'save',
      name: isNew ? name.trim() : prop.name,
      type: type.trim(),
      optional: !required,
      defaultValue: defaultValue.trim() || undefined,
      description: description.trim() || undefined,
    });
  };

  return (
    <div className="cpp_editor">
      {readOnly && (
        <div className="cpp_advanced-note">
          This prop is declared <code>readonly</code> — edit it in source.
        </div>
      )}

      <label className="cpp_field">
        Name
        <input
          value={name}
          disabled={nameDisabled}
          title={!isNew ? 'Renaming a prop everywhere it’s used is a separate action, not available yet.' : undefined}
          autoFocus={isNew}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <label className="cpp_field">
        Type
        <PropertyType value={type} onChange={setType} disabled={fieldsDisabled} />
      </label>

      <label className="cpp_check-row">
        <input
          type="checkbox"
          checked={required}
          disabled={fieldsDisabled}
          onChange={(e) => setRequired(e.target.checked)}
        />
        Required
      </label>

      <label className="cpp_field">
        Default
        <PropertyDefault type={type} value={defaultValue} onChange={setDefaultValue} disabled={fieldsDisabled} />
      </label>

      <label className="cpp_field">
        Description
        <input
          value={description}
          disabled={fieldsDisabled}
          placeholder="Optional JSDoc description"
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <div className="cpp_editor-actions">
        <button type="button" className="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        {!readOnly && (
          <button type="button" className="primary" disabled={!canSave} onClick={save}>
            Save
          </button>
        )}
      </div>
    </div>
  );
}
