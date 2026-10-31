// Astro frontmatter marker remapping (#605): shadow TS model keeps in sync and
// markers are remapped from shadow line space back to real file line numbers.
// Real Monaco under jsdom; no editor mount — marker subscription only.

import { beforeAll, describe, expect, test, afterEach } from 'vitest';
import {
  attachAstroMarkers,
  configureAstroTypeScript,
  extractFrontmatter,
  shadowUriFor,
} from '../src/ide/astroMarkers.ts';

type Monaco = typeof import('monaco-editor');
let monaco: Monaco;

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
  monaco = await import('monaco-editor');
}, 30_000);

const PATH = '/project/src/pages/index.astro';

function makeAstroModel(src: string) {
  const uri = monaco.Uri.file(PATH);
  monaco.editor.getModel(uri)?.dispose();
  return monaco.editor.createModel(src, 'astro', uri);
}

afterEach(() => {
  // Clean up real and shadow models between tests.
  const uri = monaco.Uri.file(PATH);
  monaco.editor.getModel(uri)?.dispose();
  const shadow = shadowUriFor(monaco, PATH);
  monaco.editor.getModel(shadow)?.dispose();
});

describe('extractFrontmatter', () => {
  test('returns content string for valid frontmatter', () => {
    const src = '---\nconst x = 1;\n---\n<p>hi</p>';
    expect(extractFrontmatter(src)).toBe('const x = 1;');
  });

  test('returns null when file does not start with ---', () => {
    expect(extractFrontmatter('<p>hi</p>')).toBeNull();
  });

  test('returns null when closing fence is missing', () => {
    expect(extractFrontmatter('---\nconst x = 1;\n')).toBeNull();
  });

  test('handles empty frontmatter', () => {
    const src = '---\n---\n<p>hi</p>';
    expect(extractFrontmatter(src)).toBe('');
  });

  test('multi-line frontmatter', () => {
    const src = '---\nconst a = 1;\nconst b = 2;\n---\n<p />';
    expect(extractFrontmatter(src)).toBe('const a = 1;\nconst b = 2;');
  });
});

describe('shadowUriFor', () => {
  test('produces a deterministic .ts URI', () => {
    const uri = shadowUriFor(monaco, PATH);
    expect(uri.scheme).toBe('file');
    expect(uri.path).toMatch(/\.ts$/);
    expect(uri.path).toContain('shadow');
  });

  test('is the same for the same path', () => {
    expect(shadowUriFor(monaco, PATH).toString()).toBe(shadowUriFor(monaco, PATH).toString());
  });

  test('produces different URIs for paths that differ only in special chars', () => {
    const a = shadowUriFor(monaco, '/a/b.astro');
    const b = shadowUriFor(monaco, '/a_b.astro');
    expect(a.toString()).not.toBe(b.toString());
  });
});

describe('attachAstroMarkers', () => {
  const ASTRO_SRC = [
    '---',
    'const title: string = "Hello";',
    'const n: number = 42;',
    '---',
    '<h1>{title}</h1>',
  ].join('\n');

  test('creates a shadow TypeScript model with frontmatter content', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    const shadowModel = monaco.editor.getModel(shadowUri);
    expect(shadowModel).not.toBeNull();
    expect(shadowModel?.getValue()).toBe('const title: string = "Hello";\nconst n: number = 42;');

    disposable.dispose();
  });

  test('shadow model updates when frontmatter changes', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    model.setValue('---\nconst x = 99;\n---\n<p />\n');

    const shadowUri = shadowUriFor(monaco, PATH);
    const shadowModel = monaco.editor.getModel(shadowUri);
    expect(shadowModel?.getValue()).toBe('const x = 99;');

    disposable.dispose();
  });

  test('stale markers are cleared immediately when frontmatter changes', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    // Seed a marker on the real model as if it was previously remapped.
    monaco.editor.setModelMarkers(model, 'astro-frontmatter', [
      {
        severity: monaco.MarkerSeverity.Error,
        message: 'Old error',
        startLineNumber: 2,
        startColumn: 1,
        endLineNumber: 2,
        endColumn: 5,
      },
    ]);

    // Edit the frontmatter — stale markers should clear synchronously.
    model.setValue('---\nconst x = 99;\n---\n<p />\n');

    const markers = monaco.editor.getModelMarkers({
      resource: model.uri,
      owner: 'astro-frontmatter',
    });
    expect(markers).toHaveLength(0);

    // Shadow model content should also be up to date.
    expect(monaco.editor.getModel(shadowUri)?.getValue()).toBe('const x = 99;');

    disposable.dispose();
  });

  test('shadow model is empty when file has no frontmatter', () => {
    const model = makeAstroModel('<p>no frontmatter</p>');
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    const shadowModel = monaco.editor.getModel(shadowUri);
    expect(shadowModel?.getValue()).toBe('');

    disposable.dispose();
  });

  test('remaps shadow markers to real line numbers', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    // Simulate TS worker producing a marker on shadow line 1.
    monaco.editor.setModelMarkers(monaco.editor.getModel(shadowUri)!, 'typescript', [
      {
        severity: monaco.MarkerSeverity.Error,
        message: 'Type error',
        startLineNumber: 1,
        startColumn: 7,
        endLineNumber: 1,
        endColumn: 12,
      },
    ]);

    // Give onDidChangeMarkers a tick to fire.
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        // Shadow line 1 → real line 2 (FRONTMATTER_LINE_OFFSET = 1).
        const markers = monaco.editor.getModelMarkers({ resource: model.uri });
        const astroMarkers = markers.filter((m) => m.owner === 'astro-frontmatter');
        expect(astroMarkers).toHaveLength(1);
        expect(astroMarkers[0].startLineNumber).toBe(2);
        expect(astroMarkers[0].endLineNumber).toBe(2);
        expect(astroMarkers[0].message).toBe('Type error');

        disposable.dispose();
        resolve();
      }, 50);
    });
  });

  test('clears real model markers on dispose', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    monaco.editor.setModelMarkers(monaco.editor.getModel(shadowUri)!, 'typescript', [
      {
        severity: monaco.MarkerSeverity.Error,
        message: 'Type error',
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 5,
      },
    ]);

    disposable.dispose();

    const markers = monaco.editor.getModelMarkers({
      resource: model.uri,
      owner: 'astro-frontmatter',
    });
    expect(markers).toHaveLength(0);
  });

  test('shadow model is disposed on cleanup', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    expect(monaco.editor.getModel(shadowUri)).not.toBeNull();

    disposable.dispose();

    expect(monaco.editor.getModel(shadowUri)).toBeNull();
  });

  test('no markers emitted for HTML template lines', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    // Shadow model only contains frontmatter; template is not present in shadow.
    const shadowModel = monaco.editor.getModel(shadowUri);
    expect(shadowModel?.getValue()).not.toContain('<h1>');

    disposable.dispose();
  });
});

describe('configureAstroTypeScript', () => {
  test('sets ESNext module and ES2022 target compiler options', () => {
    configureAstroTypeScript(monaco, null);
    const opts = monaco.languages.typescript.typescriptDefaults.getCompilerOptions();
    expect(opts.module).toBe(99);   // ModuleKind.ESNext
    expect(opts.target).toBe(9);    // ScriptTarget.ES2022
  });

  test('disables noUnusedLocals and noUnusedParameters', () => {
    configureAstroTypeScript(monaco, null);
    const opts = monaco.languages.typescript.typescriptDefaults.getCompilerOptions();
    expect(opts.noUnusedLocals).toBe(false);
    expect(opts.noUnusedParameters).toBe(false);
  });

  test('configures path aliases when importAliases are provided', () => {
    configureAstroTypeScript(monaco, {
      baseDir: '',
      paths: { '@/*': ['src/*'] },
    });
    const opts = monaco.languages.typescript.typescriptDefaults.getCompilerOptions();
    expect(opts.paths).toEqual({ '@/*': ['src/*'] });
    expect(opts.baseUrl).toBe('.');
  });

  test('registers Astro shim declarations covering .astro and astro:content', () => {
    configureAstroTypeScript(monaco, null);
    const extras = monaco.languages.typescript.typescriptDefaults.getExtraLibs();
    const shim = extras['file:///astro-shims.d.ts'];
    expect(shim).toBeDefined();
    expect(shim?.content).toContain("declare module '*.astro'");
    expect(shim?.content).toContain("declare module 'astro:content'");
    expect(shim?.content).toContain('getCollection');
  });
});
