// @vitest-environment node
// Code dock edit-target chrome (#105).

import { describe, expect, test } from 'vitest';
import { editTargetChrome } from '../../electron-renderer/features/code/codeDockEditTarget';

describe('code dock edit-target chrome', () => {
  test('hides chrome for a page edit target', () => {
    expect(
      editTargetChrome({
        kind: 'page',
        name: 'index.astro',
        path: '/proj/src/pages/index.astro',
        projectPath: '/proj',
      })
    ).toBeNull();
  });

  test('hides chrome when there is no edit target', () => {
    expect(editTargetChrome(null)).toBeNull();
    expect(editTargetChrome({ kind: 'route', name: '/blog', path: null, projectPath: '/proj' })).toBeNull();
  });

  test('shows name + relative path for a drilled-in component', () => {
    expect(
      editTargetChrome({
        kind: 'component',
        name: 'Hero',
        path: '/proj/src/components/Hero.astro',
        projectPath: '/proj',
      })
    ).toEqual({ kind: 'component', name: 'Hero', path: 'src/components/Hero.astro' });
  });

  test('shows name + relative path for a layout file', () => {
    expect(
      editTargetChrome({
        kind: 'component',
        name: 'BaseLayout',
        path: '/proj/src/layouts/BaseLayout.astro',
        projectPath: '/proj',
      })
    ).toEqual({ kind: 'component', name: 'BaseLayout', path: 'src/layouts/BaseLayout.astro' });
  });

  test('falls back to basename when projectPath does not prefix the file', () => {
    expect(
      editTargetChrome({
        kind: 'component',
        name: 'Card',
        path: '/elsewhere/Card.astro',
        projectPath: '/proj',
      })
    ).toEqual({ kind: 'component', name: 'Card', path: 'Card.astro' });
  });
});
