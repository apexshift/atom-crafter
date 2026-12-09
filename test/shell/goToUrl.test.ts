// @vitest-environment node
// URL-bar navigation (#699): typed URL or path selects the matching scanned
// page. Tests inject collaborators and never load the compositor.

import { describe, expect, test, vi } from 'vitest';
import { goToUrl } from '../../electron-renderer/shell/goToUrl.ts';

type Page = { name: string; route: string; path: string };

type Harness = {
  pages: Page[];
  selectPage: ReturnType<typeof vi.fn<(page: Page) => void>>;
  showToast: ReturnType<typeof vi.fn<(msg: string, kind?: string) => void>>;
  setUrlDraft: ReturnType<typeof vi.fn<(draft: string | null) => void>>;
};

function harness(pages: Page[] = []): Harness {
  return {
    pages,
    selectPage: vi.fn(),
    showToast: vi.fn(),
    setUrlDraft: vi.fn(),
  };
}

const about: Page = { name: 'about.astro', route: '/about', path: '/proj/src/pages/about.astro' };
const home: Page = { name: 'index.astro', route: '/', path: '/proj/src/pages/index.astro' };

describe('goToUrl', () => {
  test('clears the URL draft even when the field is empty', () => {
    const d = harness([about]);
    goToUrl(d, '   ');
    expect(d.setUrlDraft).toHaveBeenCalledWith(null);
    expect(d.selectPage).not.toHaveBeenCalled();
    expect(d.showToast).not.toHaveBeenCalled();
  });

  test('selects the page whose route matches a typed path', () => {
    const d = harness([home, about]);
    goToUrl(d, '/about');
    expect(d.selectPage).toHaveBeenCalledWith(about);
    expect(d.showToast).not.toHaveBeenCalled();
  });

  test('accepts a path without a leading slash', () => {
    const d = harness([about]);
    goToUrl(d, 'about');
    expect(d.selectPage).toHaveBeenCalledWith(about);
  });

  test('reads the path out of a full preview URL', () => {
    const d = harness([about]);
    goToUrl(d, 'http://localhost:4321/about');
    expect(d.selectPage).toHaveBeenCalledWith(about);
  });

  test('a host-only URL is the site root', () => {
    const d = harness([home, about]);
    goToUrl(d, 'https://localhost:4321');
    expect(d.selectPage).toHaveBeenCalledWith(home);
  });

  test('strips query and hash before matching', () => {
    const d = harness([about]);
    goToUrl(d, '/about?ref=nav#top');
    expect(d.selectPage).toHaveBeenCalledWith(about);
  });

  test('trailing slashes do not distinguish pages', () => {
    const d = harness([about]);
    goToUrl(d, '/about/');
    expect(d.selectPage).toHaveBeenCalledWith(about);
  });

  test('the site root keeps its slash', () => {
    const d = harness([home]);
    goToUrl(d, '/');
    expect(d.selectPage).toHaveBeenCalledWith(home);
  });

  test('toasts when no scanned page matches', () => {
    const d = harness([about]);
    goToUrl(d, '/missing');
    expect(d.selectPage).not.toHaveBeenCalled();
    expect(d.showToast).toHaveBeenCalledWith('No page matches /missing', 'error');
  });
});
