// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { LayerUpgradeDialog } from '../../electron-renderer/features/layer-upgrade/LayerUpgradeDialog.tsx';
import { stylesheetItemId } from '../../engine/css/planLayerUpgrade.ts';
import { PREVIEW_FAIL_MESSAGE, type PreviewView } from '../../shared/layerPreview.ts';

afterEach(() => {
  cleanup();
});

const item = {
  id: stylesheetItemId('src/styles/verify.css'),
  kind: 'stylesheet' as const,
  rel: 'src/styles/verify.css',
  css: '.hero { color: red; }',
  layer: 'shared' as const,
};

const pages = [
  { name: 'index.astro', path: '/site/src/pages/index.astro', route: '/' },
  { name: 'about.astro', path: '/site/src/pages/about.astro', route: '/about' },
];

function renderDialog(preview: PreviewView, extras?: { onToggle?: () => void; onSelectPage?: () => void }) {
  return render(
    <LayerUpgradeDialog
      items={[item]}
      ticked={new Set([item.id])}
      busy={false}
      pages={pages}
      currentPagePath={pages[0]!.path}
      preview={preview}
      onToggle={extras?.onToggle ?? (() => {})}
      onFace={() => {}}
      onSelectPage={extras?.onSelectPage ?? (() => {})}
      onApply={() => {}}
      onCancel={() => {}}
    />,
  );
}

describe('LayerUpgradeDialog preview', () => {
  test('shows Before and After, the checklist, and a page select', () => {
    renderDialog({ status: 'ready', requestId: 1, face: 'after', changes: [{ path: '0', tag: 'h1', properties: ['color'] }] });
    expect(screen.getByRole('button', { name: 'Before' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'After' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('checkbox', { name: 'src/styles/verify.css' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Preview page' })).toBeTruthy();
    expect(screen.getByText('h1')).toBeTruthy();
    expect(screen.getByText('color')).toBeTruthy();
  });

  test('lists a visible failure when the canvas never reports', () => {
    renderDialog({ status: 'failed', requestId: 1, face: 'after', message: PREVIEW_FAIL_MESSAGE });
    expect(screen.getByRole('alert').textContent).toBe(PREVIEW_FAIL_MESSAGE);
    expect(screen.getByRole('button', { name: 'Apply upgrade' })).toBeTruthy();
  });

  test('unticking a file and changing page call through', () => {
    const onToggle = { n: 0 };
    const onSelectPage = { n: 0 };
    renderDialog(
      { status: 'comparing', requestId: 1, face: 'after' },
      {
        onToggle: () => {
          onToggle.n += 1;
        },
        onSelectPage: () => {
          onSelectPage.n += 1;
        },
      },
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'src/styles/verify.css' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Preview page' }), {
      target: { value: pages[1]!.path },
    });
    expect(onToggle.n).toBe(1);
    expect(onSelectPage.n).toBe(1);
  });
});
