// The form shown when a prop row is selected, or "Add property" is tapped.
// Uncontrolled from the parent's perspective: it holds its own draft and
// only reports upward on Save, via `key={selection}` in PropertyPanelContent
// forcing a fresh mount (and fresh draft) whenever the selection changes.
// Option reorder on an existing prop commits immediately via onCommitOptions.

import React, { useState } from 'react';
import type { ComponentProperty, PropertyChange } from '../../shared/componentProperties.ts';
import { bareOptionValues, optionLabel } from '../propertyOptions.ts';
import PropertyType from './PropertyType.tsx';
import PropertyDefault from './PropertyDefault.tsx';
import PropertyOptions, { type PropertyOptionChange } from './PropertyOptions.tsx';

export const EMPTY_PROPERTY: ComponentProperty = {
  name: '',
  type: 'string',
  optional: true,
  readonly: false,
  editing: 'editable',
};

export type PropertyEditorProps = {
  prop: ComponentProperty;
  /** True for "Add property" — false for an existing row. */
  isNew?: boolean;
  /** The prop's own `readonly` TypeScript modifier — distinct from `advanced`
   *  (the whole file being too complex). `saveDefinition`'s rewrite has no
   *  way to re-emit `readonly` (shared/componentProperties.ts's `save`
   *  change carries no such field), so saving any edit here would silently
   *  drop it. The form stays view-only until that round-trips. */
  readOnly?: boolean;
  busy?: boolean;
  onSave: (change: Extract<PropertyChange, { kind: 'save' }>) => void;
  /** Immediate option reorder for an existing prop — does not close the editor.
   *  Prefer `{ kind: 'options' }`; falls back to `{ kind: 'save' }` when the
   *  union cannot round-trip through the options IPC (e.g. boolean literals). */
  onCommitOptions?: (
    change: Extract<PropertyChange, { kind: 'options' } | { kind: 'save' }>
  ) => Promise<boolean>;
  /** Renames an existing prop everywhere in the project (#274) — the
   *  definition file and every consumer's call site. Omit to leave an
   *  existing prop's name fixed, e.g. when the host hasn't wired the
   *  project-wide rename IPC. Carries the rest of the draft too: the rename
   *  IPC itself only takes a from/to pair, but the user may have edited
   *  type/required/default/description in the same sitting, and the host is
   *  the one that can sequence "save those, then rename" without losing them. */
  onRename?: (rename: PropertyRename) => void;
  onCancel: () => void;
};

export type PropertyRename = {
  from: string;
  to: string;
  type: string;
  optional: boolean;
  defaultValue?: string;
  description?: string;
};

export default function PropertyEditor({
  prop,
  isNew,
  readOnly,
  busy,
  onSave,
  onCommitOptions,
  onRename,
  onCancel,
}: PropertyEditorProps) {
  const [name, setName] = useState(prop.name);
  const [type, setType] = useState(prop.type);
  const [required, setRequired] = useState(!prop.optional);
  const [defaultValue, setDefaultValue] = useState(prop.defaultValue ?? '');
  const [description, setDescription] = useState(prop.description ?? '');
  const [confirmingRename, setConfirmingRename] = useState<string | null>(null);

  const canRename = !isNew && !!onRename;
  const fieldsDisabled = !!busy || !!readOnly || confirmingRename !== null;
  const nameDisabled = fieldsDisabled || (!isNew && !canRename);
  const trimmedName = name.trim();
  const renaming = !isNew && trimmedName !== prop.name;
  const canSave = !readOnly && trimmedName.length > 0 && type.trim().length > 0 && !busy && !(renaming && !canRename);
  const otherFieldsChanged =
    type.trim() !== prop.type ||
    required === prop.optional ||
    defaultValue.trim() !== (prop.defaultValue ?? '') ||
    description.trim() !== (prop.description ?? '');

  const save = () => {
    if (!canSave) return;
    if (renaming) {
      setConfirmingRename(trimmedName);
      return;
    }
    onSave({
      kind: 'save',
      name: isNew ? trimmedName : prop.name,
      type: type.trim(),
      optional: !required,
      defaultValue: defaultValue.trim() || undefined,
      description: description.trim() || undefined,
    });
  };

  const confirmRename = () => {
    if (confirmingRename == null) return;
    onRename?.({
      from: prop.name,
      to: confirmingRename,
      type: type.trim(),
      optional: !required,
      defaultValue: defaultValue.trim() || undefined,
      description: description.trim() || undefined,
    });
  };

  const changeOptions = (change: PropertyOptionChange) => {
    const previousType = type;
    const previousDefault = defaultValue;
    const nextDefault =
      change.kind === 'draft' && change.rename
        ? defaultAfterOptionRename(defaultValue, change.rename.from, change.rename.to)
        : defaultValue;
    setType(change.type);
    if (nextDefault !== defaultValue) setDefaultValue(nextDefault);

    if (change.kind === 'reorder' && !isNew && onCommitOptions) {
      const options = bareOptionValues(change.type);
      const commit = options
        ? onCommitOptions({ kind: 'options', name: prop.name, options })
        : onCommitOptions({
            kind: 'save',
            name: prop.name,
            type: change.type,
            optional: !required,
            defaultValue: nextDefault.trim() || undefined,
            description: description.trim() || undefined,
          });
      void commit.then((saved) => {
        if (!saved) {
          setType((current) => (current === change.type ? previousType : current));
          setDefaultValue((current) => (current === nextDefault ? previousDefault : current));
        }
      });
    }
  };

  if (confirmingRename != null) {
    return (
      <div className="cpp_editor">
        <div className="cpp_advanced-note" role="alert">
          Rename <code>{prop.name}</code> to <code>{confirmingRename}</code> everywhere it’s used? This
          updates the component and every file that references it.
          {otherFieldsChanged && ' Your other changes to this prop are saved along with the rename.'}
        </div>
        <div className="cpp_editor-actions">
          <button type="button" className="ghost" disabled={busy} onClick={() => setConfirmingRename(null)}>
            Cancel
          </button>
          <button type="button" className="primary" disabled={busy} onClick={confirmRename}>
            Rename
          </button>
        </div>
      </div>
    );
  }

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
          title={!isNew && !canRename ? 'Renaming a prop everywhere it’s used isn’t available for this component.' : undefined}
          autoFocus={isNew}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <div className="cpp_field">
        <PropertyType
          value={type}
          onChange={setType}
          disabled={fieldsDisabled}
        />
      </div>

      <PropertyOptions type={type} disabled={fieldsDisabled} onChange={changeOptions} />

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
            {renaming ? 'Rename…' : 'Save'}
          </button>
        )}
      </div>
    </div>
  );
}

/** When an option that is the current default is renamed, keep the default in sync. */
function defaultAfterOptionRename(defaultValue: string, from: string, to: string): string {
  const trimmed = defaultValue.trim();
  if (!trimmed) return defaultValue;
  if (trimmed === from) return to;
  if (optionLabel(trimmed) === optionLabel(from) && looksLikeLiteral(trimmed)) return to;
  return defaultValue;
}

function looksLikeLiteral(value: string): boolean {
  return (
    /^(?:".*"|'.*'|-?\d+(?:\.\d+)?|true|false)$/.test(value) ||
    // bare identifier-ish defaults that match an unquoted option label
    /^[\w.-]+$/.test(value)
  );
}
