// consumer: WpCollectionView only — its Fields tab state.
// Field-mapping state for a WordPress collection's Fields tab: load the saved
// schema, infer from live data, toggle / retype / add mappings, save.
//
// Called by WpCollectionView (not the tab) so unsaved edits survive switching
// to Browse and back.

import { useMemo, useState } from 'react';
import { useLoad } from '../../framework';
import { ipc } from '../../platform/ipc';
import type { WpCollectionSchema, WpFieldMapping } from '../../platform/ipc';
import { labelize } from '../../../shared/cmsLabel.ts';
import { confirmDialog } from '../../primitives/ui/ConfirmDialog.tsx';
import { unmappedFieldKeys, type WpEntry, type WpMappableType } from './wpEntryFields.ts';

export function useWpFieldMappings(sourceId: string, restBase: string, allEntries: WpEntry[]) {
  const [localMappings, setLocalMappings] = useState<WpFieldMapping[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [inferring, setInferring] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inferError, setInferError] = useState<'unreachable' | 'no-entries' | null>(null);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [addPickerKey, setAddPickerKey] = useState('');
  const [addPickerType, setAddPickerType] = useState<WpMappableType>('text');

  // Load saved schema on mount or when sourceId/restBase changes
  const saved = useLoad(async () => {
    const result = await ipc.wordpress.readSources();
    if (!result.ok) throw new Error(result.error.message);
    const source = result.value.sources.find((s) => s.id === sourceId);
    const schema: WpCollectionSchema | undefined = source?.schemas?.[restBase];
    return schema?.mappings ?? null;
  }, [sourceId, restBase]);
  const [seenSaved, setSeenSaved] = useState(saved);
  if (seenSaved !== saved) {
    setSeenSaved(saved);
    if (saved.status === 'ready') {
      setLocalMappings(saved.value);
      setDirty(false);
    }
  }

  // Available fields for the "Add field" picker
  const availableFieldKeys = useMemo(
    () => unmappedFieldKeys(allEntries, localMappings),
    [allEntries, localMappings],
  );

  const handleInfer = async () => {
    if (dirty) {
      const ok = await confirmDialog({
        title: 'Discard changes?',
        body: 'Re-inferring will discard your changes — continue?',
        confirmLabel: 'Continue',
      });
      if (!ok) return;
    }
    setInferring(true);
    setInferError(null);
    const result = await ipc.wordpress.inferSchema({ sourceId, restBase });
    setInferring(false);
    if (!result.ok) {
      setInferError('unreachable');
      return;
    }
    if (!result.value.ok) {
      setInferError(result.value.kind === 'no-entries' ? 'no-entries' : 'unreachable');
      return;
    }
    setLocalMappings(result.value.schema.mappings);
    setDirty(true);
  };

  const handleSave = async () => {
    if (!localMappings) return;
    setSaving(true);
    const schema: WpCollectionSchema = {
      mappings: localMappings,
      inferredAt: new Date().toISOString(),
    };
    await ipc.wordpress.saveSchema({ sourceId, restBase, schema });
    setSaving(false);
    setDirty(false);
  };

  const handleToggleInclude = (key: string) => {
    setLocalMappings((prev) =>
      prev ? prev.map((m) => m.key === key ? { ...m, included: !m.included } : m) : prev
    );
    setDirty(true);
  };

  const handleTypeChange = (key: string, type: WpMappableType) => {
    setLocalMappings((prev) =>
      prev ? prev.map((m) => m.key === key ? { ...m, type } : m) : prev
    );
    setDirty(true);
  };

  const handleAddField = () => {
    if (!addPickerKey.trim()) return;
    const key = addPickerKey.trim();
    const isAcf = key.startsWith('acf.');
    const newMapping: WpFieldMapping = {
      key,
      namespace: isAcf ? 'acf' : 'core',
      type: addPickerType,
      label: labelize(isAcf ? key.slice(4) : key),
      included: true,
    };
    setLocalMappings((prev) => prev ? [...prev, newMapping] : [newMapping]);
    setDirty(true);
    setShowAddPicker(false);
    setAddPickerKey('');
    setAddPickerType('text');
  };

  const cancelAddField = () => {
    setShowAddPicker(false);
    setAddPickerKey('');
  };

  return {
    localMappings,
    dirty,
    inferring,
    saving,
    inferError,
    showAddPicker,
    addPickerKey,
    addPickerType,
    availableFieldKeys,
    setShowAddPicker,
    setAddPickerKey,
    setAddPickerType,
    handleInfer,
    handleSave,
    handleToggleInclude,
    handleTypeChange,
    handleAddField,
    cancelAddField,
  };
}

export type WpFieldMappings = ReturnType<typeof useWpFieldMappings>;
