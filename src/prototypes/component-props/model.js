// PROTOTYPE (throwaway) — shared state for ComponentPropertiesPanel variants.
// Delete when #261 is resolved.
import { useState, useCallback } from 'react';

export const COMMON_TYPES = ['string', 'number', 'boolean', 'string[]', 'number[]', 'Record<string, string>'];

const INIT_PROPS = [
  { id: 'p1', name: 'title', type: 'string', required: true, defaultVal: '', description: 'Page or card title' },
  { id: 'p2', name: 'count', type: 'number', required: false, defaultVal: '0', description: '' },
  { id: 'p3', name: 'items', type: 'string[]', required: true, defaultVal: '', description: 'List of item labels' },
  { id: 'p4', name: 'variant', type: "'primary' | 'ghost'", required: false, defaultVal: "'primary'", description: 'Button style' },
  { id: 'p5', name: 'disabled', type: 'boolean', required: false, defaultVal: 'false', description: '' },
];

export function useProps() {
  const [props, setProps] = useState(INIT_PROPS);
  const [selectedId, setSelectedId] = useState(null);
  const [renameState, setRenameState] = useState(null);

  const selected = props.find((p) => p.id === selectedId) ?? null;

  const update = useCallback((id, patch) => {
    setProps((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);

  const add = useCallback(() => {
    const id = `p${Date.now()}`;
    const newProp = { id, name: 'newProp', type: 'string', required: false, defaultVal: '', description: '' };
    setProps((ps) => [...ps, newProp]);
    setSelectedId(id);
  }, []);

  const remove = useCallback((id) => {
    setProps((ps) => ps.filter((p) => p.id !== id));
    setSelectedId((s) => (s === id ? null : s));
  }, []);

  const moveUp = useCallback((id) => {
    setProps((ps) => {
      const i = ps.findIndex((p) => p.id === id);
      if (i <= 0) return ps;
      const a = [...ps];
      [a[i - 1], a[i]] = [a[i], a[i - 1]];
      return a;
    });
  }, []);

  const moveDown = useCallback((id) => {
    setProps((ps) => {
      const i = ps.findIndex((p) => p.id === id);
      if (i >= ps.length - 1) return ps;
      const a = [...ps];
      [a[i], a[i + 1]] = [a[i + 1], a[i]];
      return a;
    });
  }, []);

  const startRename = useCallback(
    (id) => {
      const prop = props.find((p) => p.id === id);
      if (prop) setRenameState({ propId: id, newName: prop.name, step: 'input' });
    },
    [props],
  );

  const confirmRename = useCallback(() => {
    if (!renameState) return;
    update(renameState.propId, { name: renameState.newName });
    setRenameState({ ...renameState, step: 'done' });
    setTimeout(() => setRenameState(null), 1800);
  }, [renameState, update]);

  const cancelRename = useCallback(() => setRenameState(null), []);

  return {
    props,
    selected,
    selectedId,
    setSelectedId,
    update,
    add,
    remove,
    moveUp,
    moveDown,
    renameState,
    setRenameState,
    startRename,
    confirmRename,
    cancelRename,
  };
}
