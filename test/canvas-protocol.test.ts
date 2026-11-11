// @vitest-environment node
// #767 commit 1: canvas protocol strings stay on the historical `avb` spelling
// until the rename commit. Senders and receivers must import from
// shared/canvasProtocol.ts rather than inventing their own literals.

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
} from '../shared/canvasProtocol.ts';

describe('canvas protocol (centralised, pre-rename)', () => {
  test('prefix and message types keep the historical avb spelling', () => {
    expect(PROTOCOL_PREFIX).toBe('avb');
    expect(MSG.keydown).toBe('avb:keydown');
    expect(MSG.query).toBe('avb:query');
    expect(MSG.patchNow).toBe('avb:patch-now');
    expect(EVENT.morphed).toBe('avb:morphed');
    expect(EVENT.pageChanged).toBe('avb:page-changed');
  });

  test('markers, hash, CSS hooks, and routes stay avb-shaped', () => {
    expect(ATTR.path).toBe('data-avb-p');
    expect(ATTR.marker('s')).toBe('data-avb-s');
    expect(COMMENT.htmlStart('0.1')).toBe('<!--avb-s:0.1-->');
    expect(COMMENT.isAnchorData('avb-s:0')).toBe(true);
    expect(HASH.design).toBe('avb-design');
    expect(CSS.vhVar).toBe('--avb-vh');
    expect(DOM_ID.stage).toBe('avb-stage');
    expect(VIRTUAL.morphId).toBe('virtual:avb-morph');
    expect(CACHE_DIR).toBe('.avb');
    expect(RAW_QUERY.mark).toBe('avb');
    expect(RELOAD_QUERY).toBe('avbReload');
    expect(ROUTE.preview).toBe('/__avb/preview');
    expect(DND.component).toBe('avb/component');
    expect(TEMPLATE_MARKERS_SELECTOR).toBe('template[data-avb-s],template[data-avb-e]');
  });
});
