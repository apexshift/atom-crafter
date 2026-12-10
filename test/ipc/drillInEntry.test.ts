// @vitest-environment node
// drillInEntry: the component entry pushed onto the edit stack on drill-in.

import { describe, test, expect, vi } from 'vitest';

vi.mock('../../electron-renderer/platform/ipc', () => ({ ipc: {} }));

import { drillInEntry, filePathOf, routeOf, type EditStackEntry } from '../../electron-renderer/client/page/usePageStore';

const page: EditStackEntry = { kind: 'page', name: 'index.astro', path: '/p/index.astro', route: '/' };
const target = { name: 'Card', path: '/c/Card.astro' };

describe('drillInEntry', () => {
  test('from a page, focus comes from the host instance', () => {
    expect(drillInEntry([page], target, { hostPath: '0.1', hostOcc: 2, hostIsLayout: false })).toEqual({
      kind: 'component',
      name: 'Card',
      path: '/c/Card.astro',
      focusPath: '0.1',
      focusOcc: 2,
      focusWhole: false,
      hostKey: '0.1',
    });
  });

  test('from inside a component, the outer focus carries over', () => {
    const outer: EditStackEntry = {
      kind: 'component', name: 'Outer', path: '/c/Outer.astro',
      focusPath: '3', focusOcc: 1, focusWhole: true, hostKey: '3',
    };
    expect(drillInEntry([page, outer], target, { hostPath: '0', hostOcc: 0, hostIsLayout: false })).toMatchObject({
      focusPath: '3', focusOcc: 1, focusWhole: true, hostKey: '0',
    });
  });

  test('a layout host frames the whole page', () => {
    expect(drillInEntry([page], target, { hostPath: null, hostOcc: 0, hostIsLayout: true })).toMatchObject({
      focusPath: null, focusWhole: true, hostKey: null,
    });
  });
});

describe('filePathOf / routeOf', () => {
  test('switch on kind', () => {
    expect(filePathOf(page)).toBe('/p/index.astro');
    expect(routeOf(page)).toBe('/');
    expect(filePathOf({ kind: 'route', name: '/x', route: '/x' })).toBeNull();
    expect(routeOf({ kind: 'component', name: 'C', path: '/c/C.astro' })).toBeNull();
    expect(filePathOf(null)).toBeNull();
  });
});
