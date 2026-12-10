// Astro language for the IDE (#591 follow-up): HTML highlighting for the
// template, TypeScript for the opening `---` frontmatter fence.
// Real Monaco tokenizer under jsdom — no editor mount.

import { beforeAll, describe, expect, test } from 'vitest';
import { loadMonaco } from './loadMonaco.ts';

type Monaco = typeof import('monaco-editor');
let monaco: Monaco;

beforeAll(async () => {
  // jsdom omits these; Monaco probes them on import.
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
  // The embedded TypeScript tokenizer loads lazily (the editor re-tokenizes
  // when it lands); colorize awaits it so tokenize below sees real tokens.
  await monaco.editor.colorize('const x = 1', 'typescript', {});
}, 60_000);

/** [line, text, token type] for each token. */
function tokens(src: string): Array<[number, string, string]> {
  const lines = src.split('\n');
  return monaco.editor.tokenize(src, 'astro').flatMap((lineTokens, i) =>
    lineTokens.map((t, j): [number, string, string] => {
      const line = lines[i] ?? '';
      const end = lineTokens[j + 1]?.offset ?? line.length;
      return [i, line.slice(t.offset, end), t.type];
    }),
  );
}

describe('astro language', () => {
  const SRC = [
    '---',
    "import Hero from '../components/Hero.astro';",
    'const title = "Hi";',
    '---',
    '<div class="x">{title}</div>',
  ].join('\n');

  test('frontmatter fences are delimiters', () => {
    const t = tokens(SRC);
    expect(t.filter(([line]) => line === 0 || line === 3).map(([, , type]) => type)).toEqual([
      'delimiter.frontmatter.astro',
      'delimiter.frontmatter.astro',
    ]);
  });

  test('frontmatter is tokenized as TypeScript, not HTML', () => {
    const fm = tokens(SRC).filter(([line]) => line === 1 || line === 2);
    expect(fm.find(([, text]) => text === 'import')?.[2]).toBe('keyword.ts');
    expect(fm.find(([, text]) => text === 'const')?.[2]).toBe('keyword.ts');
    expect(fm.some(([, , type]) => type.endsWith('.astro'))).toBe(false);
  });

  test('the template after the fence is HTML', () => {
    const body = tokens(SRC).filter(([line]) => line === 4);
    expect(body.find(([, text]) => text === 'div')?.[2]).toBe('tag.astro');
    expect(body.find(([, text]) => text === 'class')?.[2]).toBe('attribute.name.astro');
  });

  test('a file without frontmatter is plain HTML from the first line', () => {
    const t = tokens('<p>hi</p>\n---\n<p>x</p>');
    expect(t.find(([, text]) => text === 'p')?.[2]).toBe('tag.astro');
    // A later `---` is just text, not a fence.
    expect(t.some(([, , type]) => type.startsWith('delimiter.frontmatter'))).toBe(false);
  });
});
