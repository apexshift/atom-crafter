import { beforeEach, describe, expect, test } from 'vitest';
import {
  keptCanvasIdentity,
  resetReportedIdentityForTests,
  type CanvasIdentity,
} from '../../electron-renderer/features/style-panel/lib/embed-sources';

const hero: CanvasIdentity = {
  tag: 'div',
  classes: ['button_wrap'],
  attributes: {},
};

describe('keptCanvasIdentity', () => {
  beforeEach(() => resetReportedIdentityForTests());

  test('a failed read keeps the last class the preview reported', () => {
    expect(keptCanvasIdentity('src/pages/index.astro|0', hero)?.classes).toEqual(['button_wrap']);
    expect(keptCanvasIdentity('src/pages/index.astro|0', null)?.classes).toEqual(['button_wrap']);
  });

  test('a path the preview has never answered has no class to keep', () => {
    expect(keptCanvasIdentity('src/pages/index.astro|1', null)).toBeNull();
  });
});
