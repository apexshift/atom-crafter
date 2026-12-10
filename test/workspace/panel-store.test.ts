// @vitest-environment node

import { describe, expect, test, beforeEach } from 'vitest';
import { useWorkspaceStore, type PanelName } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';

const view = (panel: PanelName) => useWorkspaceStore.getState()[panel].view;

beforeEach(() => {
  useWorkspaceStore.setState({
    manager: { view: null },
    inspector: { view: null },
  });
});

describe('useWorkspaceStore — panel views initial state', () => {
  test('manager starts with null view', () => {
    expect(view('manager')).toBeNull();
  });

  test('inspector starts with null view', () => {
    expect(view('inspector')).toBeNull();
  });

  test('available is not part of the store shape', () => {
    const state = useWorkspaceStore.getState();
    expect(state.manager).not.toHaveProperty('available');
    expect(state.inspector).not.toHaveProperty('available');
  });
});

describe('useWorkspaceStore — toggleView sets the view', () => {
  test('toggleView sets the view when currently null', () => {
    useWorkspaceStore.getState().toggleView('manager', 'properties');
    expect(view('manager')).toBe('properties');
  });

  test('toggleView switches to a different view', () => {
    useWorkspaceStore.getState().toggleView('inspector', 'styles');
    useWorkspaceStore.getState().toggleView('inspector', 'events');
    expect(view('inspector')).toBe('events');
  });

  test('toggleView does not affect the other panel', () => {
    useWorkspaceStore.getState().toggleView('manager', 'layers');
    expect(view('inspector')).toBeNull();
  });
});

describe('useWorkspaceStore — toggleView collapses on same view', () => {
  test('toggling the same view collapses it to null', () => {
    useWorkspaceStore.getState().toggleView('manager', 'properties');
    useWorkspaceStore.getState().toggleView('manager', 'properties');
    expect(view('manager')).toBeNull();
  });

  test('collapsing one panel does not affect the other', () => {
    useWorkspaceStore.getState().toggleView('manager', 'layers');
    useWorkspaceStore.getState().toggleView('inspector', 'styles');
    useWorkspaceStore.getState().toggleView('inspector', 'styles');
    expect(view('manager')).toBe('layers');
  });
});
