// The form shown when a prop row is selected, or "Add property" is tapped.
// Uncontrolled from the parent's perspective: it holds its own draft and
// only reports upward on Save, via `key={selection}` in PropertyPanelContent
// forcing a fresh mount (and fresh draft) whenever the selection changes.
// Option reorder on an existing prop commits immediately via onCommitOptions.

import React, { useCallback, useRef, useState } from 'react';
import type { ComponentProperty, PropertyChange } from '../../../shared/componentProperties.ts';
import {
  MAX_PROP_DESCRIPTION_LENGTH,
  MAX_PROP_NAME_LENGTH,
  propEditingReason,
} from '../../../shared/componentProperties.ts';
import { bareOptionValues, optionLabel } from '../../component-model/propertyOptions.ts';
import useDismiss from '../../primitives/ui/useDismiss.js';
import PropertyType from './PropertyType.tsx';
import PropertyDefault from './PropertyDefault.tsx';
import PropertyOptions, { type PropertyOptionChange } from './PropertyOptions.tsx';
import { TrashIcon } from '../../primitives/icons/index.ts';
import PropDocHint from '../../primitives/ui/PropDocHint.tsx';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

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
  busy?: boolean;
  /** Frontmatter of the open definition — scopes expression default chips. */
  frontmatter?: string;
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
  /** Delete from inside the settings draft when the prop is removable. */
  onDelete?: () => void;
  onCancel: () => void;
};

export type PropertyRename = {
  from: string;
  to: string;
  type: string;
  optional: boolean;
  readonly: boolean;
  defaultValue?: string;
  description?: string;
};

export default function PropertyEditor({
  prop,
  isNew,
  busy,
  frontmatter = '',
  onSave,
  onCommitOptions,
  onRename,
  onDelete,
  onCancel,
}: PropertyEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(prop.name);
  const [type, setType] = useState(prop.type);
  const [required, setRequired] = useState(!prop.optional);
  const [readonlyFlag, setReadonlyFlag] = useState(prop.readonly);
  const [defaultValue, setDefaultValue] = useState(prop.defaultValue ?? '');
  const [description, setDescription] = useState(prop.description ?? '');
  const [confirmingRename, setConfirmingRename] = useState<string | null>(null);
  const [nameError, setNameError] = useState('');

  // Stand down while a write is in flight so a stray outside click cannot
  // drop the draft mid-save (checklist: dismiss inactive when access=saving).
  const dismiss = useCallback(() => {
    if (!busy) onCancel();
  }, [busy, onCancel]);
  useDismiss(editorRef, !busy, dismiss);

  const restricted = !isNew && prop.editing === 'restricted';
  const inheritedOverride = !isNew && prop.editing === 'override';
  const editingReason = !isNew ? propEditingReason(prop) : undefined;
  const canRename = !isNew && !!onRename && !inheritedOverride && !restricted;
  const fieldsDisabled = !!busy || confirmingRename !== null || restricted;
  const nameDisabled =
    fieldsDisabled || inheritedOverride || (!isNew && !canRename);
  const trimmedName = name.trim();
  const renaming = !isNew && trimmedName !== prop.name;
  const canSave =
    !restricted &&
    trimmedName.length > 0 &&
    type.trim().length > 0 &&
    !busy &&
    !(renaming && !canRename);
  const otherFieldsChanged =
    type.trim() !== prop.type ||
    required === prop.optional ||
    readonlyFlag !== prop.readonly ||
    defaultValue.trim() !== (prop.defaultValue ?? '') ||
    description.trim() !== (prop.description ?? '');

  const draftSave = (): Extract<PropertyChange, { kind: 'save' }> => ({
    kind: 'save',
    name: isNew ? trimmedName : prop.name,
    type: type.trim(),
    optional: !required,
    readonly: readonlyFlag,
    defaultValue: defaultValue.trim() || undefined,
    description: description.trim() || undefined,
  });

  const save = () => {
    if (!canSave) return;
    if (!IDENTIFIER.test(trimmedName)) {
      setNameError('Use a name such as title, imageUrl, or isVisible.');
      return;
    }
    setNameError('');
    if (renaming) {
      setConfirmingRename(trimmedName);
      return;
    }
    onSave(draftSave());
  };

  const confirmRename = () => {
    if (confirmingRename == null) return;
    onRename?.({
      from: prop.name,
      to: confirmingRename,
      type: type.trim(),
      optional: !required,
      readonly: readonlyFlag,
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
            ...draftSave(),
            name: prop.name,
            type: change.type,
            defaultValue: nextDefault.trim() || undefined,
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
      <div className="prop-editor" ref={editorRef}>
        <div className="prop-note" role="alert">
          Rename <code>{prop.name}</code> to <code>{confirmingRename}</code> everywhere it's used? This
          updates the component and every file that references it.
          {otherFieldsChanged && ' Your other changes to this prop are saved along with the rename.'}
        </div>
        <div className="prop-editor-actions">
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

  const nameTitle = inheritedOverride
    ? 'Inherited HTML attributes cannot be renamed.'
    : !isNew && !canRename
      ? "Renaming a prop everywhere it's used isn't available for this component."
      : undefined;

  return (
    <div className="prop-editor" ref={editorRef}>
      <header className="prop-editor-header">
        <strong className="prop-editor-title">{isNew ? 'New property' : 'Property settings'}</strong>
        <button
          type="button"
          className="ghost"
          aria-label="Close property settings"
          disabled={busy}
          onClick={onCancel}
        >
          ×
        </button>
      </header>

      {editingReason && (
        <p className="prop-note" role="note">
          {editingReason}
        </p>
      )}

      <label className="prop-field">
        <span>Name<PropDocHint text="A valid JavaScript identifier used in JSX, e.g. title, imageUrl, or isVisible." /></span>
        <input
          value={name}
          disabled={nameDisabled}
          maxLength={MAX_PROP_NAME_LENGTH}
          title={nameTitle}
          autoFocus={isNew && !inheritedOverride}
          onChange={(e) => {
            setName(e.target.value);
            if (nameError) setNameError('');
          }}
        />
      </label>
      {renaming && (
        <p className="prop-field-help">
          Renaming updates this component's prop references and its instances across the website.
        </p>
      )}
      {nameError && (
        <p className="prop-error" role="alert">
          {nameError}
        </p>
      )}

      <div className="prop-field">
        <PropertyType value={type} onChange={setType} disabled={fieldsDisabled} />
      </div>

      <PropertyOptions type={type} disabled={fieldsDisabled} onChange={changeOptions} />

      <div className="prop-flags">
        <div className="prop-check-row">
          <label>
            <input
              type="checkbox"
              checked={required}
              disabled={fieldsDisabled}
              onChange={(e) => setRequired(e.target.checked)}
            />
            Required
          </label>
          <PropDocHint text="When checked, callers must always provide a value for this prop." />
        </div>
        <div className="prop-check-row">
          <label>
            <input
              type="checkbox"
              checked={readonlyFlag}
              disabled={fieldsDisabled}
              onChange={(e) => setReadonlyFlag(e.target.checked)}
            />
            Readonly
          </label>
          <PropDocHint text="When checked, this prop can be read but not changed at runtime." />
        </div>
      </div>

      <PropertyDefault
        key={type}
        type={type}
        value={defaultValue}
        frontmatter={frontmatter}
        onChange={setDefaultValue}
        disabled={fieldsDisabled}
      />

      <label className="prop-field">
        <span>Tooltip<PropDocHint text="A short description shown to designers when they hover this prop in the editor." /></span>
        <textarea
          value={description}
          disabled={fieldsDisabled}
          rows={5}
          maxLength={MAX_PROP_DESCRIPTION_LENGTH}
          placeholder="Describe how to use this property…"
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <div className="prop-editor-actions">
        {!isNew && onDelete && (
          <button
            type="button"
            className="ghost danger"
            aria-label={`Delete ${prop.name}`}
            title="Delete property"
            disabled={busy}
            onClick={onDelete}
          >
            <TrashIcon size={12} />
          </button>
        )}
        {!restricted && (
          <button type="button" className="primary" disabled={!canSave} onClick={save}>
            {renaming ? 'Rename…' : 'Save property'}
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
