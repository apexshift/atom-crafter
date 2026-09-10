// @vitest-environment node
// Code dock accordion layout state (#101).

import { describe, expect, test } from 'vitest';
import {
  ALL_PANES,
  collapsePane,
  expandAll,
  expandPane,
  initialAccordion,
  isOpen,
  isSolo,
  soloPane,
  toggleMaximize,
  type AccordionState,
  type DockPaneId,
} from '../src/codeDockAccordion';

describe('code dock accordion — first open', () => {
  test('starts with all four panes expanded, not solo', () => {
    const state = initialAccordion();
    expect(state.open).toEqual(['frontmatter', 'html', 'css', 'js']);
    expect(isSolo(state)).toBe(false);
    for (const pane of ALL_PANES) expect(isOpen(state, pane)).toBe(true);
  });
});

describe('code dock accordion — expand / collapse', () => {
  test('collapse turns an open pane into a rail', () => {
    const next = collapsePane(initialAccordion(), 'css');
    expect(isOpen(next, 'css')).toBe(false);
    expect(next.open).toEqual(['frontmatter', 'html', 'js']);
  });

  test('expand opens a collapsed pane without closing others', () => {
    const collapsed = collapsePane(initialAccordion(), 'html');
    const next = expandPane(collapsed, 'html');
    expect(isOpen(next, 'html')).toBe(true);
    expect(next.open).toEqual(['frontmatter', 'html', 'css', 'js']);
  });

  test('collapse is a no-op when the pane is already a rail', () => {
    const collapsed = collapsePane(initialAccordion(), 'js');
    expect(collapsePane(collapsed, 'js')).toEqual(collapsed);
  });

  test('expand is a no-op when the pane is already open', () => {
    const state = initialAccordion();
    expect(expandPane(state, 'frontmatter')).toEqual(state);
  });
});

describe('code dock accordion — solo / expand all', () => {
  test('solo keeps only the chosen pane open', () => {
    const next = soloPane(initialAccordion(), 'html');
    expect(next.open).toEqual(['html']);
    expect(isSolo(next)).toBe(true);
  });

  test('expand all restores every pane', () => {
    const next = expandAll(soloPane(initialAccordion(), 'css'));
    expect(next.open).toEqual(['frontmatter', 'html', 'css', 'js']);
    expect(isSolo(next)).toBe(false);
  });

  test('maximize solos when more than one pane is open', () => {
    const next = toggleMaximize(initialAccordion(), 'js');
    expect(next.open).toEqual(['js']);
  });

  test('maximize expands all when already solo on that pane', () => {
    const solo = soloPane(initialAccordion(), 'js');
    expect(toggleMaximize(solo, 'js').open).toEqual(['frontmatter', 'html', 'css', 'js']);
  });

  test('maximize on a different pane while solo switches solo target', () => {
    const solo = soloPane(initialAccordion(), 'css');
    expect(toggleMaximize(solo, 'html').open).toEqual(['html']);
  });
});

describe('code dock accordion — identity', () => {
  test('open order always follows the dock left-to-right pane order', () => {
    let state: AccordionState = { open: [] };
    for (const pane of ['js', 'frontmatter', 'css', 'html'] as DockPaneId[]) {
      state = expandPane(state, pane);
    }
    expect(state.open).toEqual(['frontmatter', 'html', 'css', 'js']);
  });
});
