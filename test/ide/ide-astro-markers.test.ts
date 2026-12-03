// Astro frontmatter marker remapping (#605): shadow TS model keeps in sync and
// markers are remapped from shadow line space back to real file line numbers.
// Real Monaco under jsdom; no editor mount — marker subscription only.

import { beforeAll, describe, expect, test, afterEach } from 'vitest';
import { loadMonaco } from './loadMonaco.ts';
import {
  attachAstroMarkers,
  buildShadowContent,
  configureAstroTypeScript,
  extractDeclaredNames,
  extractFrontmatter,
  shadowUriFor,
} from '../../src/ide/astroMarkers.ts';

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
  // jsdom has no Worker. Creating the shadow TS model makes Monaco's
  // TypeScript mode spin up its language-service worker for diagnostics;
  // without this, `new Worker` throws as an unhandled rejection that lands on
  // whichever test is running and fails the CI shard. These tests set markers
  // themselves and never need the worker, so a silent one is enough — its
  // requests simply never answer.
  if (typeof Reflect.get(globalThis, 'Worker') !== 'function') {
    Object.defineProperty(globalThis, 'Worker', {
      configurable: true,
      value: class SilentWorker {
        onmessage: unknown = null;
        onerror: unknown = null;
        postMessage() {}
        terminate() {}
        addEventListener() {}
        removeEventListener() {}
      },
    });
  }
  monaco = await loadMonaco();
}, 30_000);

const PATH = '/project/src/pages/index.astro';

function makeAstroModel(src: string) {
  const uri = monaco.Uri.file(PATH);
  monaco.editor.getModel(uri)?.dispose();
  return monaco.editor.createModel(src, 'astro', uri);
}

afterEach(() => {
  const uri = monaco.Uri.file(PATH);
  monaco.editor.getModel(uri)?.dispose();
  const shadow = shadowUriFor(monaco, PATH);
  monaco.editor.getModel(shadow)?.dispose();
});

// ─── extractFrontmatter ──────────────────────────────────────────────────────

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

// ─── extractDeclaredNames ────────────────────────────────────────────────────

describe('extractDeclaredNames', () => {
  test('captures default import', () => {
    expect(extractDeclaredNames("import Layout from '@/layouts/BaseLayout.astro';")).toContain('Layout');
  });

  test('captures namespace import', () => {
    expect(extractDeclaredNames("import * as Utils from './utils';")).toContain('Utils');
  });

  test('captures named imports', () => {
    const names = extractDeclaredNames("import { Section, ContentWrapper } from '@/components';");
    expect(names).toContain('Section');
    expect(names).toContain('ContentWrapper');
  });

  test('captures aliased named import (local name)', () => {
    expect(extractDeclaredNames("import { Foo as Bar } from './types';")).toContain('Bar');
    expect(extractDeclaredNames("import { Foo as Bar } from './types';")).not.toContain('Foo');
  });

  test('captures default + named combo', () => {
    const names = extractDeclaredNames("import X, { Y, Z } from './mod';");
    expect(names).toContain('X');
    expect(names).toContain('Y');
    expect(names).toContain('Z');
  });

  test('skips type-only imports', () => {
    expect(extractDeclaredNames("import type { Foo } from './types';")).not.toContain('Foo');
  });

  test('captures const declarations', () => {
    expect(extractDeclaredNames('const projects = await getCollection("projects");')).toContain('projects');
  });

  test('captures typed const declarations', () => {
    expect(extractDeclaredNames('const n: number = 42;')).toContain('n');
  });

  test('captures let and var declarations', () => {
    const names = extractDeclaredNames('let a = 1;\nvar b = 2;');
    expect(names).toContain('a');
    expect(names).toContain('b');
  });

  test('deduplicated when same name appears multiple times', () => {
    const names = extractDeclaredNames('import X from "./a";\nconst X = 1;');
    expect(names.filter((n) => n === 'X')).toHaveLength(1);
  });

  test('real Astro frontmatter pattern', () => {
    const fm = [
      "import Layout from '@/layouts/BaseLayout.astro';",
      "import { Section } from '@/components/wrapper/Section.astro';",
      'const projects = await getCollection("projects");',
      "import type { CollectionEntry } from 'astro:content';",
    ].join('\n');
    const names = extractDeclaredNames(fm);
    expect(names).toContain('Layout');
    expect(names).toContain('Section');
    expect(names).toContain('projects');
    expect(names).not.toContain('CollectionEntry'); // type-only
  });
});

// ─── buildShadowContent ──────────────────────────────────────────────────────

describe('buildShadowContent', () => {
  test('appends void reference for all declared names', () => {
    const result = buildShadowContent("import Layout from '@/layouts/BaseLayout.astro';");
    expect(result).toContain('// @ts-ignore');
    expect(result).toContain('void [Layout]');
  });

  test('returns frontmatter unchanged when no names are declared', () => {
    expect(buildShadowContent('')).toBe('');
    expect(buildShadowContent('// just a comment')).toBe('// just a comment');
  });

  test('void reference comes after frontmatter content', () => {
    const fm = 'const x = 1;';
    const result = buildShadowContent(fm);
    expect(result.indexOf('const x = 1;')).toBeLessThan(result.indexOf('void ['));
  });

  test('includes all names in the void expression', () => {
    const fm = "import A from './a';\nimport B from './b';\nconst c = 1;";
    const result = buildShadowContent(fm);
    expect(result).toContain('void [');
    expect(result).toMatch(/void \[.*A.*\]/);
    expect(result).toMatch(/void \[.*B.*\]/);
    expect(result).toMatch(/void \[.*c.*\]/);
  });
});

// ─── shadowUriFor ────────────────────────────────────────────────────────────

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

// ─── attachAstroMarkers ──────────────────────────────────────────────────────

describe('attachAstroMarkers', () => {
  const ASTRO_SRC = [
    '---',
    'const title: string = "Hello";',
    'const n: number = 42;',
    '---',
    '<h1>{title}</h1>',
  ].join('\n');

  const FRONTMATTER = 'const title: string = "Hello";\nconst n: number = 42;';

  test('creates a shadow TypeScript model with frontmatter + synthetic usage', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    const shadowModel = monaco.editor.getModel(shadowUri);
    expect(shadowModel).not.toBeNull();
    expect(shadowModel?.getValue()).toBe(buildShadowContent(FRONTMATTER));
    expect(shadowModel?.getValue()).toContain('void [');

    disposable.dispose();
  });

  test('shadow model updates when frontmatter changes', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    model.setValue('---\nconst x = 99;\n---\n<p />\n');

    const shadowUri = shadowUriFor(monaco, PATH);
    const shadowModel = monaco.editor.getModel(shadowUri);
    expect(shadowModel?.getValue()).toBe(buildShadowContent('const x = 99;'));

    disposable.dispose();
  });

  test('stale markers are cleared immediately when frontmatter changes', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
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

    model.setValue('---\nconst x = 99;\n---\n<p />\n');

    const markers = monaco.editor.getModelMarkers({
      resource: model.uri,
      owner: 'astro-frontmatter',
    });
    expect(markers).toHaveLength(0);
    expect(monaco.editor.getModel(shadowUri)?.getValue()).toBe(buildShadowContent('const x = 99;'));

    disposable.dispose();
  });

  test('shadow model is empty when file has no frontmatter', () => {
    const model = makeAstroModel('<p>no frontmatter</p>');
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
    expect(monaco.editor.getModel(shadowUri)?.getValue()).toBe('');

    disposable.dispose();
  });

  test('remaps shadow markers to real line numbers', () => {
    const model = makeAstroModel(ASTRO_SRC);
    const disposable = attachAstroMarkers(monaco, model);

    const shadowUri = shadowUriFor(monaco, PATH);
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
    // Template is not present in shadow model at all.
    expect(monaco.editor.getModel(shadowUri)?.getValue()).not.toContain('<h1>');

    disposable.dispose();
  });
});

// ─── configureAstroTypeScript ────────────────────────────────────────────────

describe('configureAstroTypeScript', () => {
  test('sets ESNext module and ES2022 target compiler options', () => {
    configureAstroTypeScript(monaco, null);
    const opts = monaco.typescript.typescriptDefaults.getCompilerOptions();
    expect(opts.module).toBe(99);   // ModuleKind.ESNext
    expect(opts.target).toBe(9);    // ScriptTarget.ES2022
    expect(opts.moduleResolution).toBe(100); // ModuleResolutionKind.Bundler (TS 5.x; absent from Monaco's .d.ts)
  });

  test('configures path aliases when importAliases are provided', () => {
    configureAstroTypeScript(monaco, {
      baseDir: '',
      paths: { '@/*': ['src/*'] },
    });
    const opts = monaco.typescript.typescriptDefaults.getCompilerOptions();
    expect(opts.paths).toEqual({ '@/*': ['src/*'] });
    expect(opts.baseUrl).toBe('.');
  });

  test('registers Astro shim declarations covering .astro and astro:content', () => {
    configureAstroTypeScript(monaco, null);
    const extras = monaco.typescript.typescriptDefaults.getExtraLibs();
    const shim = extras['file:///astro-shims.d.ts'];
    expect(shim).toBeDefined();
    expect(shim?.content).toContain("declare module '*.astro'");
    expect(shim?.content).toContain("declare module 'astro:content'");
    expect(shim?.content).toContain('getCollection');
  });

  test('CollectionEntry.data is Record<string, unknown> allowing property access', () => {
    configureAstroTypeScript(monaco, null);
    const extras = monaco.typescript.typescriptDefaults.getExtraLibs();
    const shim = extras['file:///astro-shims.d.ts'];
    expect(shim?.content).toContain('data: Record<string, unknown>');
    expect(shim?.content).not.toContain('data: unknown;');
  });
});
