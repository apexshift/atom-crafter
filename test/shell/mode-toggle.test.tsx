// @vitest-environment jsdom
// Seam: the title-bar mode toggle. Visual and Code each lead with their icon,
// the group keeps the name Editor mode, and the toggle sits beside the git chip.
// Traffic-light padding on the title bar stays.

import React from 'react';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import ModeToggle from '../../electron-renderer/features/ide/ModeToggle.tsx';
import { EditorTitlebar } from '../../electron-renderer/app/EditorTitlebar.tsx';

beforeEach(() => {
  vi.stubGlobal(
    'bridge',
    new Proxy(
      { platform: 'darwin' },
      {
        get(target, prop) {
          if (typeof prop === 'string' && prop in target) return target[prop as keyof typeof target];
          if (typeof prop === 'string' && prop.startsWith('on')) return () => () => {};
          return async () => null;
        },
      },
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function iconBeforeWord(name: string): SVGElement {
  const button = screen.getByRole('radio', { name });
  const icon = button.querySelector('svg');
  expect(icon).not.toBeNull();
  const text = [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent === name);
  expect(text).toBeTruthy();
  expect(icon!.compareDocumentPosition(text!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  return icon!;
}

describe('mode toggle', () => {
  test('shows a 13px canvas icon before Visual and a 13px code-bracket icon before Code', () => {
    render(<ModeToggle value="visual" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: 'Editor mode' })).toBeTruthy();

    const visual = iconBeforeWord('Visual');
    const code = iconBeforeWord('Code');
    expect(visual.getAttribute('width')).toBe('13');
    expect(visual.getAttribute('height')).toBe('13');
    expect(code.getAttribute('width')).toBe('13');
    expect(code.getAttribute('height')).toBe('13');
    expect(visual.querySelector('rect')).not.toBeNull();
    expect(code.querySelector('path')).not.toBeNull();
  });

  test('sits in the trailing cluster beside the git chip', () => {
    render(
      <EditorTitlebar
        project={{ path: '/proj', name: 'Site' }}
        editorMode="visual"
        ideMode={false}
        requestEditorMode={async () => {}}
        selectPage={async () => {}}
        closeComponent={async () => {}}
        liveUrl={null}
        goToUrl={() => {}}
        patternRoute={null}
        enterPreview={() => {}}
        exitPreview={() => {}}
        exitCommitPreview={() => {}}
        showToast={() => {}}
        flushSave={async () => {}}
        reloadFromDisk={async () => {}}
      />,
    );
    const title = document.querySelector('.titlebar__title');
    expect(title?.textContent).toBe('Site');
    expect(title?.parentElement?.classList.contains('titlebar__leading')).toBe(true);
    expect(title?.parentElement?.querySelector('.titlebar__home')).not.toBeNull();
    const trailing = document.querySelector('.titlebar__place')?.nextElementSibling;
    expect(trailing?.classList.contains('titlebar__trailing')).toBe(true);
    expect(trailing?.querySelector('.titlebar__mode')).not.toBeNull();
    expect(trailing?.firstElementChild?.querySelector('.mode-toggle')).not.toBeNull();
  });

  test('keeps the title-bar padding that clears the window traffic lights', () => {
    const css = readFileSync('electron-renderer/app/styles.css', 'utf8');
    const block = css.match(/\.titlebar \{[^}]*\}/)?.[0] ?? '';
    expect(block).toContain('padding: 0 12px 0 84px');
  });
});
