// @vitest-environment jsdom
// Seam: the title-bar mode toggle. Visual and Code each lead with their icon,
// the group keeps the name Editor mode, and the toggle is the center of the
// title bar. Traffic-light padding on the title bar stays.

import React from 'react';
import { readFileSync } from 'node:fs';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import ModeToggle from '../../src/ide/ModeToggle.tsx';
import { EditorTitlebar } from '../../src/shell/EditorTitlebar.tsx';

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

  test('is the center of the title bar, with the place group on its left', () => {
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
    const title = document.querySelector('.app-title');
    expect(title?.textContent).toBe('Site');
    expect(title?.parentElement?.classList.contains('titlebar-place')).toBe(true);
    expect(title?.previousElementSibling?.querySelector('.home-btn')).not.toBeNull();
    expect(title?.parentElement?.nextElementSibling?.classList.contains('titlebar-leading')).toBe(true);
    expect(title?.parentElement?.nextElementSibling?.querySelector('.mode-toggle')).not.toBeNull();
    expect(title?.parentElement?.nextElementSibling?.nextElementSibling?.classList.contains('titlebar-trailing')).toBe(true);
  });

  test('keeps the title-bar padding that clears the window traffic lights', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const block = css.match(/\.titlebar \{[^}]*\}/)?.[0] ?? '';
    expect(block).toContain('padding: 0 12px 0 84px');
  });
});
