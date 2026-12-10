// HTML structural marker tests (#606): validates open/close tag detection,
// Astro template extraction, and Monaco marker integration.
// Pure-function tests run without Monaco; attachHtmlMarkers tests use real Monaco.

import { beforeAll, describe, expect, test, afterEach } from 'vitest';
import { loadMonaco } from './loadMonaco.ts';
import {
  extractHtmlTemplate,
  parseHtmlErrors,
  attachHtmlMarkers,
} from '../../electron-renderer/features/ide/htmlMarkers.ts';

// ─── extractHtmlTemplate ─────────────────────────────────────────────────────

describe('extractHtmlTemplate', () => {
  test('returns null when file does not start with ---', () => {
    expect(extractHtmlTemplate('<p>hello</p>')).toBeNull();
  });

  test('returns null when closing fence is missing', () => {
    expect(extractHtmlTemplate('---\nconst x = 1;\n')).toBeNull();
  });

  test('strips frontmatter and reports correct lineOffset', () => {
    const src = '---\nimport X from "./X";\n---\n<p>hello</p>';
    const result = extractHtmlTemplate(src);
    expect(result).not.toBeNull();
    expect(result!.html).toBe('<p>hello</p>');
    expect(result!.lineOffset).toBe(3); // 3 lines of frontmatter block
  });

  test('handles empty frontmatter', () => {
    const src = '---\n---\n<p>hi</p>';
    const result = extractHtmlTemplate(src);
    expect(result!.lineOffset).toBe(2);
    expect(result!.html).toBe('<p>hi</p>');
  });

  test('multiline frontmatter produces correct offset', () => {
    const src = '---\nconst a = 1;\nconst b = 2;\n---\n<div />';
    const result = extractHtmlTemplate(src);
    expect(result!.lineOffset).toBe(4);
  });
});

// ─── parseHtmlErrors ─────────────────────────────────────────────────────────

describe('parseHtmlErrors', () => {
  test('returns no errors for valid HTML', () => {
    expect(parseHtmlErrors('<div><p>hello</p></div>')).toHaveLength(0);
  });

  test('detects unclosed tag', () => {
    const errors = parseHtmlErrors('<div>content');
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toMatch(/unclosed/i);
    expect(errors[0].message).toContain('div');
    expect(errors[0].startLineNumber).toBe(1);
  });

  test('detects mismatched closing tag', () => {
    const errors = parseHtmlErrors('<div><span></div>');
    expect(errors.length).toBeGreaterThanOrEqual(1);
    const mismatch = errors.find((e) => /mismatch/i.test(e.message));
    expect(mismatch).toBeDefined();
    expect(mismatch!.message).toContain('span');
  });

  test('void elements do not need closing', () => {
    expect(parseHtmlErrors('<div><br><hr><img src="x.png"></div>')).toHaveLength(0);
  });

  test('self-closing void syntax is also fine', () => {
    expect(parseHtmlErrors('<div><br /><input type="text" /></div>')).toHaveLength(0);
  });

  test('self-closing non-void (JSX/Astro style) does not produce errors', () => {
    expect(parseHtmlErrors('<Layout><Card /></Layout>')).toHaveLength(0);
  });

  test('tags inside HTML comments are ignored', () => {
    expect(parseHtmlErrors('<!-- <div> --><p>hello</p>')).toHaveLength(0);
  });

  test('tags inside <script> are ignored', () => {
    const src = '<script>const s = "<div>";</script><p>ok</p>';
    expect(parseHtmlErrors(src)).toHaveLength(0);
  });

  test('reports correct line number for unclosed tag on line 2', () => {
    const src = '<html>\n<div>content';
    const errors = parseHtmlErrors(src);
    const divError = errors.find((e) => e.message.includes('div'));
    expect(divError).toBeDefined();
    expect(divError!.startLineNumber).toBe(2);
  });

  test('lineOffset shifts reported line numbers for Astro template', () => {
    // Simulate HTML starting at line 4 (lineOffset=3)
    const errors = parseHtmlErrors('<div>content', 3);
    expect(errors[0].startLineNumber).toBe(4); // line 1 + offset 3
  });

  test('reports no errors for empty string', () => {
    expect(parseHtmlErrors('')).toHaveLength(0);
  });

  test('multiple unclosed tags are all reported', () => {
    const errors = parseHtmlErrors('<section><div>content');
    expect(errors).toHaveLength(2);
    expect(errors.some((e) => e.message.includes('section'))).toBe(true);
    expect(errors.some((e) => e.message.includes('div'))).toBe(true);
  });

  test('returns no errors for a valid multi-element document', () => {
    const html = [
      '<!DOCTYPE html>',
      '<html>',
      '<head><title>Test</title></head>',
      '<body><p>Hello</p></body>',
      '</html>',
    ].join('\n');
    expect(parseHtmlErrors(html)).toHaveLength(0);
  });
});

// ─── attachHtmlMarkers (Monaco integration) ──────────────────────────────────

type Monaco = typeof import('monaco-editor');
let monaco: Monaco;

const HTML_PATH = '/project/public/index.html';
const ASTRO_PATH = '/project/src/pages/index.astro';

beforeAll(async () => {
  if (typeof document.queryCommandSupported !== 'function') {
    Object.defineProperty(document, 'queryCommandSupported', { value: () => false });
  }
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      }),
    });
  }
  monaco = await loadMonaco();
  const { registerAstroLanguage } = await import('../../electron-renderer/features/ide/astroLanguage.ts');
  registerAstroLanguage(monaco);
}, 60_000);

afterEach(() => {
  for (const path of [HTML_PATH, ASTRO_PATH]) {
    monaco.editor.getModel(monaco.Uri.file(path))?.dispose();
  }
});

function makeModel(path: string, value: string, language = 'html') {
  const uri = monaco.Uri.file(path);
  monaco.editor.getModel(uri)?.dispose();
  return monaco.editor.createModel(value, language, uri);
}

test('attachHtmlMarkers: sets error markers for unclosed tag immediately', () => {
  const model = makeModel(HTML_PATH, '<div>content');
  const d = attachHtmlMarkers(monaco, model);
  const markers = monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' });
  expect(markers.length).toBeGreaterThanOrEqual(1);
  expect(markers[0].message).toMatch(/unclosed/i);
  d.dispose();
});

test('attachHtmlMarkers: clears markers for valid HTML', () => {
  const model = makeModel(HTML_PATH, '<div>content</div>');
  const d = attachHtmlMarkers(monaco, model);
  const markers = monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' });
  expect(markers).toHaveLength(0);
  d.dispose();
});

test('attachHtmlMarkers: clears markers on dispose', () => {
  const model = makeModel(HTML_PATH, '<div>content');
  const d = attachHtmlMarkers(monaco, model);
  d.dispose();
  const markers = monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' });
  expect(markers).toHaveLength(0);
});

test('attachHtmlMarkers: markers update after content change (synchronous re-run)', async () => {
  const model = makeModel(HTML_PATH, '<div>content</div>');
  const d = attachHtmlMarkers(monaco, model);

  expect(
    monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' }),
  ).toHaveLength(0);

  model.setValue('<div>content');

  // Wait for debounce to fire.
  await new Promise((resolve) => setTimeout(resolve, 400));

  expect(
    monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' }),
  ).toHaveLength(1);

  d.dispose();
});

test('attachHtmlMarkers: coexists with other marker owners', () => {
  const model = makeModel(HTML_PATH, '<div>content');
  const d = attachHtmlMarkers(monaco, model);

  monaco.editor.setModelMarkers(model, 'css', [
    {
      severity: monaco.MarkerSeverity.Warning,
      message: 'unknown property',
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 5,
    },
  ]);

  const htmlMarkers = monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' });
  const cssMarkers = monaco.editor.getModelMarkers({ resource: model.uri, owner: 'css' });
  expect(htmlMarkers.length).toBeGreaterThanOrEqual(1);
  expect(cssMarkers).toHaveLength(1);

  d.dispose();
  // CSS markers should survive html-structural dispose.
  expect(monaco.editor.getModelMarkers({ resource: model.uri, owner: 'css' })).toHaveLength(1);
});

test('attachHtmlMarkers: Astro file reports template errors with correct line numbers', () => {
  const src = '---\nconst x = 1;\n---\n<div>broken';
  const model = makeModel(ASTRO_PATH, src, 'astro');
  const d = attachHtmlMarkers(monaco, model);

  const markers = monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' });
  expect(markers).toHaveLength(1);
  expect(markers[0].startLineNumber).toBe(4); // line 4 in the full .astro file
  d.dispose();
});

test('attachHtmlMarkers: Astro file with no frontmatter fence validates the whole source', () => {
  // An Astro file without --- fences is a pure template; parse the whole source.
  const src = '<div><p>valid</p></div>';
  const model = makeModel(ASTRO_PATH, src, 'astro');
  const d = attachHtmlMarkers(monaco, model);
  expect(monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' })).toHaveLength(0);
  d.dispose();
});

test('attachHtmlMarkers: Astro frontmatter does not produce spurious HTML markers', () => {
  // Frontmatter contains angle-bracket-like content (TS types) — must not trigger markers.
  const src = '---\nconst items: Array<string> = [];\n---\n<p>ok</p>';
  const model = makeModel(ASTRO_PATH, src, 'astro');
  const d = attachHtmlMarkers(monaco, model);

  const markers = monaco.editor.getModelMarkers({ resource: model.uri, owner: 'html-structural' });
  expect(markers).toHaveLength(0);
  d.dispose();
});
