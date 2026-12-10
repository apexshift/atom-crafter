// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import LayoutsPanel from '../../electron-renderer/features/layouts/LayoutsPanel.tsx';

const verify = {
  path: 'src/layouts/VerifyLayout.astro',
  name: 'VerifyLayout',
  folder: 'layouts',
};

afterEach(() => {
  cleanup();
});

describe('Layouts panel', () => {
  test('shows the spaced name and inserts the file name on double-click', () => {
    const onInsert = vi.fn();
    render(<LayoutsPanel layouts={[verify]} onInsert={onInsert} />);
    fireEvent.doubleClick(screen.getByText('Verify Layout'));
    expect(onInsert).toHaveBeenCalledOnce();
    expect(onInsert).toHaveBeenCalledWith('VerifyLayout');
  });

  test('a query that matches nothing says so, and one that matches keeps the layout', () => {
    render(<LayoutsPanel layouts={[verify]} onInsert={() => undefined} />);
    const search = screen.getByPlaceholderText('Search layouts');
    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(screen.getByText('No layouts match "zzzz".')).toBeTruthy();
    expect(screen.queryByText('Verify Layout')).toBeNull();
    fireEvent.change(search, { target: { value: 'Verify' } });
    expect(screen.getByText('Verify Layout')).toBeTruthy();
    expect(screen.queryByText(/No layouts match/)).toBeNull();
  });

  test('an empty library names the layouts folder', () => {
    render(<LayoutsPanel layouts={[]} onInsert={() => undefined} />);
    expect(screen.getByText(/No layouts found in/)).toBeTruthy();
    expect(screen.getByText('src/layouts')).toBeTruthy();
  });
});
