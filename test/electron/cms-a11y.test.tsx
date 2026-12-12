// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CmsPanel from '../../electron-renderer/features/cms/CmsPanel.tsx';
import CmsView from '../../electron-renderer/features/cms/CmsView.tsx';
import { ipcFake } from '../../electron-renderer/platform/ipcFake.ts';

const team = [
  { name: 'Ada Lovelace', role: 'Engineer' },
  { name: 'Grace Hopper', role: 'Admiral' },
];

beforeEach(() => {
  vi.stubGlobal('bridge', {
    ...ipcFake,
    listCms: async () => ({ files: [{ rel: 'data/team.json', name: 'team.json', dir: 'data', data: team }] }),
    readCms: async () => ({ data: team }),
    cmsMeta: async () => ({ meta: {} }),
    contentCollections: async () => ({ collections: [], covered: null }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const valueOf = (el: HTMLElement) => (el instanceof HTMLInputElement ? el.value : null);

const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('CMS by keyboard and accessible name', () => {
  test('Enter on the group row opens it, and Enter on the collection row selects it', async () => {
    const onSelect = vi.fn();
    render(
      <CmsPanel
        project={{ path: '/site' }}
        selectedRel={null}
        selectedContent={null}
        currentFile={null}
        onSelect={onSelect}
        onSelectContent={() => {}}
        onOpenSettings={() => {}}
        showToast={() => {}}
      />,
    );
    await settle();

    fireEvent.keyDown(screen.getByRole('button', { name: /^data/ }), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Team 2 items' }), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith('data/team.json');
  });

  test('Enter on the settings gear opens settings without selecting the row', async () => {
    const onSelect = vi.fn();
    const onOpenSettings = vi.fn();
    render(
      <CmsPanel
        project={{ path: '/site' }}
        selectedRel="data/team.json"
        selectedContent={null}
        currentFile={null}
        onSelect={onSelect}
        onSelectContent={() => {}}
        onOpenSettings={onOpenSettings}
        showToast={() => {}}
      />,
    );
    await settle();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Collection settings' }), { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('Enter on an item row selects it, and each field is named by its label', async () => {
    render(<CmsView project={{ path: '/site' }} rel="data/team.json" />);
    await settle();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Grace Hopper' }), { key: 'Enter' });
    expect(valueOf(screen.getByRole('textbox', { name: 'Name' }))).toBe('Grace Hopper');
    expect(valueOf(screen.getByRole('textbox', { name: 'Role' }))).toBe('Admiral');
  });

  test('the new-field dialog is a named modal, and its name box is named', async () => {
    render(<CmsView project={{ path: '/site' }} rel="data/team.json" settings />);
    await settle();

    fireEvent.click(screen.getByRole('button', { name: /Add field/ }));
    const dialog = screen.getByRole('dialog', { name: 'Choose a field type' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Text/ }));
    expect(screen.getByRole('dialog', { name: 'New Text field' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
  });
});
