// @vitest-environment jsdom
// Design System is on the rail, in the palette, and on Alt+D only when
// project meta grants entitlement. An open Design System view clears otherwise.

import { describe, expect, test } from 'vitest';
import { railGroups } from '../../electron-renderer/primitives/ui/managerGroups.ts';
import { commandIsOffered, matchEvent, type AppMode } from '../../electron-renderer/app/shortcuts/matcher.ts';
import { BY_ID } from '../../shared/shortcuts/registry.ts';
import { viewWithoutDesignSystem } from '../../electron-renderer/features/pages/designSystemGate.ts';

const mode = (designSystem: boolean): AppMode => ({
  preview: false,
  cms: false,
  codeDock: false,
  codeFullscreen: false,
  drilledIn: false,
  designSystem,
});

function altD(): KeyboardEvent {
  return new KeyboardEvent('keydown', { key: 'd', code: 'KeyD', altKey: true });
}

describe('Design System entitlement gate', () => {
  test('the rail, the command, and the shortcut follow entitlement', () => {
    const hidden = railGroups(false).flat().map((tab) => tab.id);
    const shown = railGroups(false, true).flat().map((tab) => tab.id);
    expect(hidden).not.toContain('design-system');
    expect(shown).toContain('design-system');

    const command = BY_ID.toggleDesignSystemPanel;
    expect(commandIsOffered(command, mode(false))).toBe(false);
    expect(commandIsOffered(command, mode(true))).toBe(true);
    expect(matchEvent(altD(), mode(false))).toBeNull();
    expect(matchEvent(altD(), mode(true))).toBe('toggleDesignSystemPanel');
  });

  test('an open Design System view clears when entitlement is absent', () => {
    expect(viewWithoutDesignSystem('design-system', false)).toBeNull();
    expect(viewWithoutDesignSystem('design-system', true)).toBe('design-system');
    expect(viewWithoutDesignSystem('structure', false)).toBe('structure');
  });
});
