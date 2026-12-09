// @vitest-environment node
// Prop Schema rail gate helpers (#393). Seam: propSchemaGate module used by App.

import { describe, expect, test } from 'vitest';
import {
  PROP_SCHEMA_TAB,
  onPropSchemaGateEnter,
  onPropSchemaGateLeave,
} from '../../electron-renderer/features/props/propSchemaGate.ts';

describe('propSchemaGate — drill-in auto-open and leave restore', () => {
  test('entering a definition selects Prop Schema and remembers the prior tab', () => {
    expect(onPropSchemaGateEnter('structure')).toEqual({
      leftTab: PROP_SCHEMA_TAB,
      restoreTab: 'structure',
    });
    expect(onPropSchemaGateEnter('components')).toEqual({
      leftTab: PROP_SCHEMA_TAB,
      restoreTab: 'components',
    });
    expect(onPropSchemaGateEnter(null)).toEqual({
      leftTab: PROP_SCHEMA_TAB,
      restoreTab: null,
    });
  });

  test('entering while already on Prop Schema restores structure on leave', () => {
    expect(onPropSchemaGateEnter(PROP_SCHEMA_TAB)).toEqual({
      leftTab: PROP_SCHEMA_TAB,
      restoreTab: 'structure',
    });
  });

  test('leaving a definition restores the saved tab', () => {
    expect(onPropSchemaGateLeave('layouts')).toBe('layouts');
    expect(onPropSchemaGateLeave(null)).toBe('structure');
    expect(onPropSchemaGateLeave(PROP_SCHEMA_TAB)).toBe('structure');
  });
});
