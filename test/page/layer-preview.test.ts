// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  beginPreview,
  diffStyleSnapshots,
  failPreview,
  idlePreview,
  parsePreviewResult,
  PREVIEW_FAIL_MESSAGE,
  previewWrapsOf,
  receivePreviewResult,
  setPreviewFace,
  stopPreview,
  wrapCompiledCss,
  wrapMatches,
  type StyleSnapshot,
} from '../../shared/layerPreview.ts';
import { stylesheetItemId, styleBlockItemId, thirdPartyItemId } from '../../engine/css/planLayerUpgrade.ts';
import { MSG } from '../../shared/canvasProtocol.ts';

function snap(
  styles: StyleSnapshot['styles'],
  parents: StyleSnapshot['parents'] = {},
  tags: StyleSnapshot['tags'] = {},
): StyleSnapshot {
  return { styles, parents, tags };
}

describe('wrapCompiledCss', () => {
  test('wraps compiled CSS in the shared layer and prefixes the order line', () => {
    const wrapped = wrapCompiledCss('.hero { color: red; }', 'shared');
    expect(wrapped.startsWith('@layer ac.reset, ac.framework, ac.theme, ac.shared;')).toBe(true);
    expect(wrapped).toContain('@layer ac.shared');
    expect(wrapped).toContain('.hero { color: red; }');
  });

  test('puts the design-system chunk in ac.framework', () => {
    const wrapped = wrapCompiledCss(':root { --ink: #111; }', 'framework');
    expect(wrapped).toContain('@layer ac.framework');
    expect(wrapped.includes('@layer ac.shared {')).toBe(false);
  });

  test('leaves already layered CSS alone', () => {
    const layered = '@layer ac.reset, ac.framework, ac.theme, ac.shared;\n@layer ac.shared {\n.a{}\n}';
    expect(wrapCompiledCss(layered, 'shared')).toBe(layered);
  });
});

describe('wrapMatches', () => {
  test('picks the longest matching wrap', () => {
    const wraps = [
      { match: 'demo-css', layer: 'framework' as const },
      { match: 'src/styles/demo-css.css', layer: 'shared' as const },
    ];
    expect(wrapMatches('/proj/src/styles/demo-css.css', wraps)?.layer).toBe('shared');
    expect(wrapMatches('/proj/node_modules/demo-css/index.css', wraps)?.layer).toBe('framework');
  });
});

describe('previewWrapsOf', () => {
  test('builds wraps only for ticked items', () => {
    const items = [
      { id: stylesheetItemId('src/styles/site.css'), kind: 'stylesheet' as const, rel: 'src/styles/site.css', css: '', layer: 'shared' as const },
      { id: styleBlockItemId('src/pages/index.astro', 0), kind: 'style-block' as const, rel: 'src/pages/index.astro', index: 0, scoped: true, css: '' },
      { id: thirdPartyItemId('src/styles/site.css', 'demo-css'), kind: 'third-party' as const, spec: 'demo-css', rel: 'src/styles/site.css', form: 'css-import' as const },
    ];
    const wraps = previewWrapsOf(items, new Set([items[0]!.id, items[2]!.id]));
    expect(wraps).toEqual([
      { match: 'src/styles/site.css', layer: 'shared' },
      { match: 'demo-css', layer: 'framework' },
    ]);
  });

  test('unticking one of two style blocks in a file wraps only the other', () => {
    const rel = 'src/layouts/VerifyLayout.astro';
    const items = [
      { id: styleBlockItemId(rel, 0), kind: 'style-block' as const, rel, index: 0, scoped: true, css: '' },
      { id: styleBlockItemId(rel, 1), kind: 'style-block' as const, rel, index: 1, scoped: false, css: '' },
    ];
    const wraps = previewWrapsOf(items, new Set([items[1]!.id]));
    expect(wraps).toEqual([{ match: `${rel}?astro&type=style&index=1&`, layer: 'shared' }]);
    const scoped = `/proj/${rel}?astro&type=style&index=0&lang.css`;
    const global = `/proj/${rel}?astro&type=style&index=1&lang.css`;
    const tenth = `/proj/${rel}?astro&type=style&index=10&lang.css`;
    expect(wrapMatches(scoped, wraps)).toBeNull();
    expect(wrapMatches(global, wraps)?.match).toBe(`${rel}?astro&type=style&index=1&`);
    expect(wrapMatches(tenth, wraps)).toBeNull();
  });
});

describe('diffStyleSnapshots', () => {
  test('lists each changed property once and skips inherited echoes', () => {
    const before = snap(
      {
        '0': { color: 'rgb(0, 0, 0)', 'background-color': 'rgba(0, 0, 0, 0)' },
        '0.0': { color: 'rgb(0, 0, 0)', 'background-color': 'rgba(0, 0, 0, 0)' },
      },
      { '0': null, '0.0': '0' },
      { '0': 'section', '0.0': 'h1' },
    );
    const after = snap(
      {
        '0': { color: 'rgb(255, 0, 0)', 'background-color': 'rgba(0, 0, 0, 0)' },
        '0.0': { color: 'rgb(255, 0, 0)', 'background-color': 'rgba(0, 0, 0, 0)' },
      },
      { '0': null, '0.0': '0' },
      { '0': 'section', '0.0': 'h1' },
    );
    expect(diffStyleSnapshots(before, after)).toEqual([
      { path: '0', tag: 'section', properties: ['color'] },
    ]);
  });

  test('drops colours that follow color', () => {
    const before = snap(
      { '0': { color: 'rgb(0, 0, 0)', 'border-top-color': 'rgb(0, 0, 0)' } },
      { '0': null },
      { '0': 'h1' },
    );
    const after = snap(
      { '0': { color: 'rgb(255, 0, 0)', 'border-top-color': 'rgb(255, 0, 0)' } },
      { '0': null },
      { '0': 'h1' },
    );
    expect(diffStyleSnapshots(before, after)).toEqual([
      { path: '0', tag: 'h1', properties: ['color'] },
    ]);
  });
});

describe('preview session', () => {
  test('a matching result becomes ready and a timeout becomes a visible failure', () => {
    const started = beginPreview(idlePreview());
    expect(started).toEqual({ status: 'comparing', requestId: 1, face: 'after' });
    const ready = receivePreviewResult(started, 1, [{ path: '0', tag: 'h1', properties: ['color'] }]);
    expect(ready.status).toBe('ready');
    if (ready.status !== 'ready') throw new Error('expected ready');
    expect(setPreviewFace(ready, 'before')).toEqual({ ...ready, face: 'before' });
    const timed = failPreview(started, 1);
    expect(timed).toEqual({ status: 'failed', requestId: 1, face: 'after', message: PREVIEW_FAIL_MESSAGE });
    expect(failPreview(ready, 1).status).toBe('ready');
    expect(stopPreview(ready).status).toBe('off');
  });

  test('parsePreviewResult reads the canvas payload and an error', () => {
    expect(
      parsePreviewResult({
        type: MSG.layerPreviewResult,
        requestId: 3,
        changes: [{ path: '0', tag: 'h1', properties: ['color', 'color'] }],
      }),
    ).toEqual({ requestId: 3, changes: [{ path: '0', tag: 'h1', properties: ['color'] }] });
    expect(parsePreviewResult({ type: MSG.layerPreviewResult, requestId: 3, error: true })).toEqual({
      requestId: 3,
      changes: null,
    });
  });
});
