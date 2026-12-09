// Folder delete must be findable by role + accessible name (#765).

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { screen } from '@testing-library/react';
import PagesPanel from '../../electron-renderer/features/pages/PagesPanel.jsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent {
  if (typeof C !== 'function') throw new Error('expected component');
  return C as LooseComponent;
}

describe('PagesPanel folder delete', () => {
  test('folder delete button has an accessible name including the folder', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(asLoose(PagesPanel), {
          scan: {
            pages: [{ path: '/p/src/pages/about/index.astro', name: 'about/index.astro', route: '/about' }],
            pageFolders: ['about'],
          },
          currentPage: null,
          injectedRoutes: [],
          onSelectRoute: () => {},
          onSelect: () => {},
          onCreate: () => {},
          onDelete: () => {},
          onRescan: () => {},
          onMovePage: () => {},
          onCreateFolder: () => {},
          onRenameFolder: () => {},
          onDeleteFolder: () => {},
        })
      );
    });

    expect(screen.getByRole('button', { name: 'Delete folder about' })).toBeTruthy();

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
