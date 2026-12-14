// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { renameClassInCss } from '../../engine/css/renameClass.ts';

const rename = (css: string, from = 'card', to = 'tile') => renameClassInCss(css, from, to);

describe('renameClassInCss', () => {
  test('renames a plain rule and reports its line', () => {
    expect(rename('a { color: red; }\n.card { color: blue; }')).toEqual({
      css: 'a { color: red; }\n.tile { color: blue; }',
      lines: [2],
    });
  });

  test('renames states, pseudo-elements and combos', () => {
    const css = '.card:hover { a: 1; }\n.card::before { a: 2; }\n.big.card > .card-title { a: 3; }\n.card.big { a: 4; }';
    expect(rename(css).css).toBe(
      '.tile:hover { a: 1; }\n.tile::before { a: 2; }\n.big.tile > .card-title { a: 3; }\n.tile.big { a: 4; }',
    );
  });

  test('renames inside :is() and :not() and in selector lists', () => {
    expect(rename(':is(.card, .panel) a, li:not(.card) { a: 1; }').css).toBe(':is(.tile, .panel) a, li:not(.tile) { a: 1; }');
  });

  test('renames nested rules and rules inside at-rules', () => {
    const css = [
      '.card { & .card-body { a: 1; } .card & { a: 2; } }',
      '@media (min-width: 40rem) { .card { a: 3; } }',
      '@container side (width > 20rem) { .card { a: 4; } }',
      '@supports (display: grid) { .card { a: 5; } }',
      '@layer base { .card { a: 6; } }',
    ].join('\n');
    expect(rename(css)).toEqual({
      css: [
        '.tile { & .card-body { a: 1; } .tile & { a: 2; } }',
        '@media (min-width: 40rem) { .tile { a: 3; } }',
        '@container side (width > 20rem) { .tile { a: 4; } }',
        '@supports (display: grid) { .tile { a: 5; } }',
        '@layer base { .tile { a: 6; } }',
      ].join('\n'),
      lines: [1, 2, 3, 4, 5],
    });
  });

  test('renames the root of an @scope rule', () => {
    expect(rename('@scope (.card) to (.card-body) { img { a: 1; } }').css).toBe('@scope (.tile) to (.card-body) { img { a: 1; } }');
  });

  test('leaves a class that only shares a prefix', () => {
    const css = '.card-body { a: 1; }\n.cards { a: 2; }\n.ace-k3f9q28bx { a: 3; }';
    expect(rename(css)).toEqual({ css, lines: [] });
    expect(renameClassInCss(css, 'ace-k3f9q28b', 'hero-title')).toEqual({ css, lines: [] });
  });

  test('renames an element class and leaves its longer neighbour', () => {
    const css = '.ace-k3f9q28b { a: 1; }\n.ace-k3f9q28bx { a: 2; }';
    expect(renameClassInCss(css, 'ace-k3f9q28b', 'hero-title').css).toBe('.hero-title { a: 1; }\n.ace-k3f9q28bx { a: 2; }');
  });

  test('keeps formatting, comments and declarations untouched', () => {
    const css = '/* cards */\n.card,\n.panel {\n  color: red; /* keep */\n}\n';
    expect(rename(css)).toEqual({ css: '/* cards */\n.tile,\n.panel {\n  color: red; /* keep */\n}\n', lines: [2] });
  });

  test('reports the line of a class later in a multi-line selector list', () => {
    expect(rename('.panel,\n.card { a: 1; }').lines).toEqual([2]);
  });

  test('leaves unparseable text alone', () => {
    expect(rename('.card { a: 1;')).toEqual({ css: '.card { a: 1;', lines: [] });
  });
});
