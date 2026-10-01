// @vitest-environment node

import { describe, expect, test, beforeEach } from 'vitest';
import { usePanelStore } from '../src/store/panels';

beforeEach(() => {
  usePanelStore.setState({
    manager: { view: null },
    inspector: { view: null },
  });
});

describe('usePanelStore — initial state', () => {
  test('manager starts with null view', () => {
    expect(usePanelStore.getState().manager.view).toBeNull();
  });

  test('inspector starts with null view', () => {
    expect(usePanelStore.getState().inspector.view).toBeNull();
  });

  test('available is not part of the store shape', () => {
    const state = usePanelStore.getState();
    expect(state.manager).not.toHaveProperty('available');
    expect(state.inspector).not.toHaveProperty('available');
  });
});

describe('usePanelStore — toggleView sets the view', () => {
  test('toggleView sets the view when currently null', () => {
    usePanelStore.getState().toggleView('manager', 'properties');
    expect(usePanelStore.getState().manager.view).toBe('properties');
  });

  test('toggleView switches to a different view', () => {
    usePanelStore.getState().toggleView('inspector', 'styles');
    usePanelStore.getState().toggleView('inspector', 'events');
    expect(usePanelStore.getState().inspector.view).toBe('events');
  });

  test('toggleView does not affect the other panel', () => {
    usePanelStore.getState().toggleView('manager', 'layers');
    expect(usePanelStore.getState().inspector.view).toBeNull();
  });
});

describe('usePanelStore — toggleView collapses on same view', () => {
  test('toggling the same view collapses it to null', () => {
    usePanelStore.getState().toggleView('manager', 'properties');
    usePanelStore.getState().toggleView('manager', 'properties');
    expect(usePanelStore.getState().manager.view).toBeNull();
  });

  test('collapsing one panel does not affect the other', () => {
    usePanelStore.getState().toggleView('manager', 'layers');
    usePanelStore.getState().toggleView('inspector', 'styles');
    usePanelStore.getState().toggleView('inspector', 'styles');
    expect(usePanelStore.getState().manager.view).toBe('layers');
  });
});
