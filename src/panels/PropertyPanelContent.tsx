// Owns the panel's selection state (none / a named prop / "new") once data
// has loaded. Everything that actually touches disk goes back up through the
// single `save` function useComponentProperties hands out — this component
// just shapes PropertyChange values from user actions.

import React, { useState } from 'react';
import type { ComponentProperties, PropertyChange } from '../../shared/componentProperties.ts';
import PropertyList from './PropertyList.tsx';
import PropertyEditor, { EMPTY_PROPERTY } from './PropertyEditor.tsx';
import { PlusIcon } from '../icons/index.ts';

export type PropertyPanelContentProps = {
  data: ComponentProperties;
  busy: boolean;
  error: string | null;
  save: (change: PropertyChange) => Promise<boolean>;
};

export default function PropertyPanelContent({ data, busy, error, save }: PropertyPanelContentProps) {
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

  const handleDelete = async (name: string) => {
    const ok = await save({ kind: 'remove', name });
    if (ok && selected === name) setSelected(null);
  };

  const handleReorder = (names: string[]) => {
    save({ kind: 'order', names });
  };

  return (
    <div className="cpp_content">
      <div className="cpp_head">
        Props
        <button
          type="button"
          className="ghost"
          title="Add prop"
          disabled={advanced || busy}
          onClick={() => setSelected('new')}
        >
          <PlusIcon size={12} />
        </button>
      </div>

      {advanced && (
        <div className="cpp_advanced-note">
          This Props type is too complex to edit here — edit it in source.
        </div>
      )}

      {error && (
        <div className="cpp_error" role="alert">
          {error}
        </div>
      )}

      <PropertyList
        props={data.props}
        selected={selected === 'new' ? null : selected}
        disabled={advanced || busy}
        onSelect={(name) => setSelected(name)}
        onDelete={handleDelete}
        onReorder={handleReorder}
      />

      {selectedProp ? (
        <PropertyEditor
          key={selected ?? 'new'}
          prop={selectedProp}
          isNew={selected === 'new'}
          readOnly={selected !== 'new' && selectedProp.readonly}
          busy={busy}
          onSave={handleSave}
          onCancel={() => setSelected(null)}
        />
      ) : (
        <div className="cpp_form-none">Select a prop to edit it, or add a new one.</div>
      )}
    </div>
  );
}
