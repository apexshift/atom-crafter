// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { fileKind, renameClassInExpression, renameClassInFile } from '../../engine/class/classUses.ts';

const astro = (text: string, from = 'card', to = 'tile') => renameClassInFile(text, 'markup', from, to);

describe('renameClassInFile — markup it rewrites', () => {
  test('static class attributes in every quoting', () => {
    const text = [
      '<div class="card big">',
      "<div class='big card'>",
      '<div class={"card"}>',
      '<div class={`card x`}>',
      '<Card className="card" />',
      '<div class="card-body cards">',
    ].join('\n');
    const out = astro(text);
    expect(out.text).toBe(
      [
        '<div class="tile big">',
        "<div class='big tile'>",
        '<div class={"tile"}>',
        '<div class={`tile x`}>',
        '<Card className="tile" />',
        '<div class="card-body cards">',
      ].join('\n'),
    );
    expect(out.rewrites).toEqual([
      { line: 1, excerpt: '<div class="card big">' },
      { line: 2, excerpt: "<div class='big card'>" },
      { line: 3, excerpt: '<div class={"card"}>' },
      { line: 4, excerpt: '<div class={`card x`}>' },
      { line: 5, excerpt: '<Card className="card" />' },
    ]);
    expect(out.blocked).toEqual([]);
  });

  test('selectors in a <style> block, with the file line', () => {
    const text = '---\n---\n<h1 class="card">Hi</h1>\n<style>\n  h1 { a: 1; }\n  .card:hover { a: 2; }\n</style>';
    const out = astro(text);
    expect(out.text).toBe('---\n---\n<h1 class="tile">Hi</h1>\n<style>\n  h1 { a: 1; }\n  .tile:hover { a: 2; }\n</style>');
    expect(out.rewrites.map((s) => s.line)).toEqual([3, 6]);
  });

  test('an element class becomes an ordinary one and a longer neighbour stays', () => {
    const out = renameClassInFile('<h1 class="ace-k3f9q28b">a</h1><p class="ace-k3f9q28bx">b</p>', 'markup', 'ace-k3f9q28b', 'hero-title');
    expect(out.text).toBe('<h1 class="hero-title">a</h1><p class="ace-k3f9q28bx">b</p>');
    expect(out.blocked).toEqual([]);
  });

  test('a stylesheet file', () => {
    expect(renameClassInFile('.card{a:1}', 'stylesheet', 'card', 'tile')).toEqual({
      text: '.tile{a:1}',
      rewrites: [{ line: 1, excerpt: '.card{a:1}' }],
      blocked: [],
    });
  });

  test('a data-class attribute is not a class', () => {
    expect(astro('<div data-class="card">').rewrites).toEqual([]);
  });
});

describe('renameClassInFile — uses it cannot rewrite', () => {
  test('a script string such as classList.add is listed and left alone', () => {
    const text = 'export function mark(el: Element) {\n  el.classList.add("card")\n}\n';
    const out = renameClassInFile(text, 'script', 'card', 'tile');
    expect(out.text).toBe(text);
    expect(out.rewrites).toEqual([]);
    expect(out.blocked).toEqual([{ line: 2, excerpt: 'el.classList.add("card")', reason: 'script-string' }]);
  });

  test('strings in frontmatter and <script> are script strings; comments and other words are not', () => {
    const text = [
      '---',
      "const cls = 'card';",
      '// "card" in a comment',
      "import img from './card.png';",
      '---',
      '<div class="card"></div>',
      '<script>',
      '  document.body.className = `card ${x}`;',
      '</script>',
    ].join('\n');
    const out = astro(text);
    expect(out.rewrites.map((s) => s.line)).toEqual([6]);
    expect(out.blocked).toEqual([
      { line: 2, excerpt: "const cls = 'card';", reason: 'script-string' },
      { line: 8, excerpt: 'document.body.className = `card ${x}`;', reason: 'script-string' },
    ]);
  });

  test('a dynamic class expression that names the class', () => {
    const out = astro('<div class={active ? "card on" : "card"}></div>');
    expect(out.text).toBe('<div class={active ? "card on" : "card"}></div>');
    expect(out.blocked).toEqual([{ line: 1, excerpt: '<div class={active ? "card on" : "card"}></div>', reason: 'class-expression' }]);
  });

  test('a template that builds the name from a prefix', () => {
    const out = astro('<button class={`btn-${variant}`}>Go</button>', 'btn-primary', 'cta');
    expect(out.blocked.map((s) => s.reason)).toEqual(['class-expression']);
    expect(astro('<button class={`btn-${variant}`}>Go</button>', 'card', 'tile').blocked).toEqual([]);
  });

  test('every class:list that names the class', () => {
    const out = astro('<div class:list={["card", { on }]}></div>');
    expect(out.text).toBe('<div class:list={["card", { on }]}></div>');
    expect(out.blocked.map((s) => s.reason)).toEqual(['class-expression']);
  });

  test('a Vue bound class is an expression', () => {
    expect(renameClassInFile(`<div :class="['card', x]"></div>`, 'markup', 'card', 'tile').blocked.map((s) => s.reason)).toEqual(['class-expression']);
  });

  test('in JSX, className is rewritten and other strings are script strings', () => {
    const text = 'const x = "card";\nexport const A = () => <p className="card">Don\'t</p>;';
    const out = renameClassInFile(text, 'jsx', 'card', 'tile');
    expect(out.text).toBe('const x = "card";\nexport const A = () => <p className="tile">Don\'t</p>;');
    expect(out.blocked).toEqual([{ line: 1, excerpt: 'const x = "card";', reason: 'script-string' }]);
  });
});

describe('renameClassInExpression', () => {
  test('renames a static literal and leaves anything else', () => {
    expect(renameClassInExpression(' "card big"', 'card', 'tile')).toBe(' "tile big"');
    expect(renameClassInExpression('`card`', 'card', 'tile')).toBe('`tile`');
    expect(renameClassInExpression('cx("card")', 'card', 'tile')).toBe('cx("card")');
  });
});

describe('fileKind', () => {
  test.each([
    ['a.css', 'stylesheet'],
    ['a.astro', 'markup'],
    ['a.tsx', 'jsx'],
    ['a.ts', 'script'],
    ['a.png', null],
  ])('%s is %s', (name, kind) => {
    expect(fileKind(name)).toBe(kind);
  });
});
