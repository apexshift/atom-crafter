// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { ELEMENT_CLASS, isElementClass, mintElementClass } from '../../shared/elementClass.ts';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function draws(text: string): () => number {
  const values = [...text].map((ch) => (ALPHABET.indexOf(ch) + 0.5) / ALPHABET.length);
  return () => {
    const value = values.shift();
    if (value === undefined) throw new Error('random was drawn more times than seeded');
    return value;
  };
}

describe('mintElementClass', () => {
  test('a minted name matches ELEMENT_CLASS', () => {
    for (let i = 0; i < 200; i += 1) expect(mintElementClass(new Set())).toMatch(ELEMENT_CLASS);
  });

  test('a seeded random gives a fixed name', () => {
    expect(mintElementClass(new Set(), draws('az09ak'))).toBe('atom-az09ak');
    expect(mintElementClass(new Set(), draws('az09ak'))).toBe('atom-az09ak');
  });

  test('a name in taken is never returned', () => {
    const random = draws('aaaaaabbbbbb');
    expect(mintElementClass(new Set(['atom-aaaaaa']), random)).toBe('atom-bbbbbb');
  });
});

describe('isElementClass', () => {
  test('accepts atom- and six lowercase letters or digits, and nothing else', () => {
    expect(isElementClass('atom-a1b2c3')).toBe(true);
    expect(isElementClass('atom-A1B2C3')).toBe(false);
    expect(isElementClass('atom-a1b2c')).toBe(false);
    expect(isElementClass('atom-a1b2c3d')).toBe(false);
    expect(isElementClass('card')).toBe(false);
  });
});
