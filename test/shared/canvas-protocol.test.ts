// @vitest-environment node
// #767: canvas protocol strings live in shared/canvasProtocol.ts. Tests that
// speak the protocol should use MSG/ATTR/… (or the atom:* literals below).

import {
  ATTR,
  CACHE_DIR,
  COMMENT,
  CSS,
  DND,
  DOM_ID,
  EVENT,
  HASH,
  MSG,
  PROTOCOL_PREFIX,
  RAW_QUERY,
  RELOAD_QUERY,
  ROUTE,
  TEMPLATE_MARKERS_SELECTOR,
  VIRTUAL,
} from '../../shared/canvasProtocol.ts';

describe('canvas protocol', () => {
  test('prefix and message types use atom', () => {
    expect(PROTOCOL_PREFIX).toBe('atom');
    expect(MSG.keydown).toBe('atom:keydown');
    expect(MSG.query).toBe('atom:query');
    expect(MSG.patchNow).toBe('atom:patch-now');
    expect(EVENT.morphed).toBe('atom:morphed');
    expect(EVENT.pageChanged).toBe('atom:page-changed');
  });

  test('markers, hash, CSS hooks, and routes use atom', () => {
    expect(ATTR.path).toBe('data-atom-path');
    expect(ATTR.marker('s')).toBe('data-atom-start');
    expect(COMMENT.htmlStart('0.1')).toBe('<!--atom-start:0.1-->');
    expect(COMMENT.isAnchorData('atom-start:0')).toBe(true);
    expect(COMMENT.isAnchorData('legacy-s:0')).toBe(false);
    expect(HASH.design).toBe('atom-design');
    expect(CSS.vhVar).toBe('--atom-vh');
    expect(DOM_ID.stage).toBe('atom-stage');
    expect(VIRTUAL.morphId).toBe('virtual:atom-morph');
    expect(CACHE_DIR).toBe('.atom');
    expect(RAW_QUERY.mark).toBe('atom');
    expect(RELOAD_QUERY).toBe('atomReload');
    expect(ROUTE.preview).toBe('/__atom/preview');
    expect(DND.component).toBe('atom/component');
    expect(TEMPLATE_MARKERS_SELECTOR).toBe('template[data-atom-start],template[data-atom-end]');
  });
});
