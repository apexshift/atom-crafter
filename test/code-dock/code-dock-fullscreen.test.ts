// @vitest-environment node
// Code dock workspace fullscreen key policy (#110).

import { describe, expect, test } from 'vitest';
import {
  isCodeFullscreenEscape,
  isCodeFullscreenToggle,
} from '../../src/code-dock/codeDockFullscreen';

function key(partial: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  defaultPrevented?: boolean;
}) {
  return {
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    ...partial,
  };
}

describe('code dock fullscreen — ⌘⇧Enter', () => {
  test('toggles when the dock is already open', () => {
    expect(
      isCodeFullscreenToggle(key({ key: 'Enter', metaKey: true, shiftKey: true }), true)
    ).toBe(true);
    expect(
      isCodeFullscreenToggle(key({ key: 'Enter', ctrlKey: true, shiftKey: true }), true)
    ).toBe(true);
  });

  test('does nothing when the dock is closed', () => {
    expect(
      isCodeFullscreenToggle(key({ key: 'Enter', metaKey: true, shiftKey: true }), false)
    ).toBe(false);
  });

  test('does not steal ⌘Enter (class field) or plain Enter', () => {
    expect(isCodeFullscreenToggle(key({ key: 'Enter', metaKey: true }), true)).toBe(false);
    expect(isCodeFullscreenToggle(key({ key: 'Enter' }), true)).toBe(false);
  });
});

describe('code dock fullscreen — Esc', () => {
  test('restores when fullscreen, even if the event came from an editor', () => {
    expect(
      isCodeFullscreenEscape(key({ key: 'Escape' }), {
        fullscreen: true,
        inPreview: false,
        findOpen: false,
      })
    ).toBe(true);
  });

  test('yields to preview overlay and to an open find panel', () => {
    expect(
      isCodeFullscreenEscape(key({ key: 'Escape' }), {
        fullscreen: true,
        inPreview: true,
        findOpen: false,
      })
    ).toBe(false);
    expect(
      isCodeFullscreenEscape(key({ key: 'Escape' }), {
        fullscreen: true,
        inPreview: false,
        findOpen: true,
      })
    ).toBe(false);
  });

  test('is inert when not fullscreen', () => {
    expect(
      isCodeFullscreenEscape(key({ key: 'Escape' }), {
        fullscreen: false,
        inPreview: false,
        findOpen: false,
      })
    ).toBe(false);
  });
});
