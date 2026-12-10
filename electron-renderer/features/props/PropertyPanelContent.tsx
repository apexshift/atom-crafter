// Owns the panel's selection state (none / a named prop / "new") once data
// has loaded. Everything that actually touches disk goes back up through the
// single `save` function useComponentProperties hands out — this component
// just shapes PropertyChange values from user actions.

import React, { useState } from 'react';
import type { ComponentProperties, PropertyChange } from '../../../shared/componentProperties.ts';
import PropertyList from './PropertyList.tsx';
import PropertyEditor, { EMPTY_PROPERTY, type PropertyRename } from './PropertyEditor.tsx';
import { PlusIcon } from '../../primitives/icons/index.ts';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';

export type PropertyPanelContentProps = {
  data: ComponentProperties;
  busy: boolean;
  error: string | null;
  save: (change: PropertyChange) => Promise<boolean>;
  /** Project-wide prop rename (#274) — omit to leave an existing prop's
   *  name fixed. Renames only the name; `handleRename` below sequences a
   *  `save` first when the user also edited other fields in the same
   *  sitting, since the rename IPC itself only carries from/to. */
  rename?: (rename: { from: string; to: string }) => Promise<boolean>;
};

export default function PropertyPanelContent({ data, busy, error, save, rename }: PropertyPanelContentProps) {
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const advanced = data.advanced;

  const selectedProp =
    selected === 'new'
      ? EMPTY_PROPERTY
      : selected != null
        ? (data.props.find((p) => p.name === selected) ?? null)
        : null;

  const handleSave = async (change: Extract<PropertyChange, { kind: 'save' }>) => {
    if (await save(change)) setSelected(null);
  };

  const handleRename = async (change: PropertyRename) => {
    if (!rename) return;
    const original = data.props.find((p) => p.name === change.from);
    const otherFieldsChanged =
      !!original &&
      (change.type !== original.type ||
        change.optional !== original.optional ||
        change.readonly !== original.readonly ||
        (change.defaultValue ?? '') !== (original.defaultValue ?? '') ||
        (change.description ?? '') !== (original.description ?? ''));

    if (otherFieldsChanged) {
      // Rename itself only carries from/to — save the rest of the draft
      // first, under the still-current name, so it isn't silently dropped.
      const saved = await save({
        kind: 'save',
        name: change.from,
        type: change.type,
        optional: change.optional,
        readonly: change.readonly,
        defaultValue: change.defaultValue,
        description: change.description,
      });
      if (!saved) return;
    }
    if (await rename({ from: change.from, to: change.to })) setSelected(change.to);
  };

  const handleDelete = async (name: string) => {
    const ok = await save({ kind: 'remove', name });
    if (ok && selected === name) setSelected(null);
  };

  const handleReorder = (names: string[]) => {
    save({ kind: 'order', names });
  };

  /** Option reorder persists without closing the editor or waiting on Save. */
  const handleCommitOptions = (
    change: Extract<PropertyChange, { kind: 'options' } | { kind: 'save' }>
  ) => save(change);

  const drafting = selectedProp != null;
  const addTitle = advanced
    ? 'Add declarations to this combined type in source'
    : 'Add property';
  const canRenameSelected =
    !!rename && selected !== 'new' && selectedProp?.editing === 'editable';
  const canDeleteSelected =
    selected !== 'new' && selectedProp?.editing === 'editable';

  const addButton = (
    <button
      type="button"
      className="ghost"
      title={addTitle}
      aria-label="Add property"
      disabled={advanced || busy}
      onClick={() => setSelected('new')}
    >
      <PlusIcon size={12} />
    </button>
  );

  // App.tsx supplies the static "Component Props" title on Panel.View; while
  // drafting, clear title + actions so PropertyEditor owns the chrome.
  usePanelViewHead(drafting ? null : undefined, drafting ? null : addButton);

  return (
    <>
      {busy ? (
        <div className="panel-notice" role="status">
          Saving props…
        </div>
      ) : null}
      <div className="panel__body__view">
        {advanced && !drafting && (
          <div className="prop-note">
            This component&apos;s prop types are too complex to edit here — edit them in source.
          </div>
        )}

        {error && (
          <div className="prop-error" role="alert">
            {error}
          </div>
        )}

        {drafting ? (
          <PropertyEditor
            key={selected ?? 'new'}
            prop={selectedProp}
            isNew={selected === 'new'}
            busy={busy}
            frontmatter={data.frontmatter}
            onSave={handleSave}
            onCommitOptions={
              selected === 'new' || selectedProp.editing === 'restricted'
                ? undefined
                : handleCommitOptions
            }
            onRename={canRenameSelected ? handleRename : undefined}
            onDelete={canDeleteSelected ? () => void handleDelete(selectedProp.name) : undefined}
            onCancel={() => setSelected(null)}
          />
        ) : (
          <>
            {data.props.length > 0 ? (
              <div className="prop-list-container">
                <PropertyList
                  props={data.props}
                  selected={null}
                  busy={busy}
                  reorderDisabled={advanced}
                  onSelect={(name) => setSelected(name)}
                  onDelete={handleDelete}
                  onReorder={handleReorder}
                />
              </div>
            ) : (
              <PropertyList
                props={data.props}
                selected={null}
                busy={busy}
                reorderDisabled={advanced}
                onSelect={(name) => setSelected(name)}
                onDelete={handleDelete}
                onReorder={handleReorder}
              />
            )}
            {data.props.length > 0 && (
              <div className="prop-form-none">Select a prop to edit it, or add a new one.</div>
            )}
          </>
        )}
      </div>
    </>
  );
}
