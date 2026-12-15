// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { isElementClass, mintElementClass } from '../../shared/elementClass.ts';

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
  test('a seeded body mints the same name twice', () => {
    expect(mintElementClass(new Set(), draws('8oo2er'))).toBe('ace-8oo2erj1');
    expect(mintElementClass(new Set(), draws('8oo2er'))).toBe('ace-8oo2erj1');
  });

  test('a minted name passes the check, carries a digit, and breaks on one wrong character or a neighbour swap', () => {
    for (let n = 0; n < 200; n += 1) {
      const name = mintElementClass(new Set());
      expect(name, name).toMatch(/^ace-[a-z0-9]{8}$/);
      expect(isElementClass(name), name).toBe(true);
      expect(name, name).toMatch(/[0-9]/);
      const payload = name.slice(4);
      for (let pos = 0; pos < payload.length; pos += 1) {
        const current = payload.charAt(pos);
        for (const ch of ALPHABET) {
          if (ch === current) continue;
          const next = `ace-${payload.slice(0, pos)}${ch}${payload.slice(pos + 1)}`;
          expect(isElementClass(next), next).toBe(false);
        }
      }
      for (let pos = 0; pos < payload.length - 1; pos += 1) {
        const left = payload.charAt(pos);
        const right = payload.charAt(pos + 1);
        if (left === right) continue;
        const swapped = `ace-${payload.slice(0, pos)}${right}${left}${payload.slice(pos + 2)}`;
        expect(isElementClass(swapped), swapped).toBe(false);
      }
    }
  });

  test('an all-letter draw is skipped, and a digit only in a check character still counts', () => {
    expect(mintElementClass(new Set(), draws('aaaaaabbbbbb'))).toBe('ace-bbbbbb1i');
    expect(isElementClass('ace-bbbbbczk')).toBe(false);
    expect(isElementClass('ace-bbbbba3g')).toBe(true);
  });

  test('a name in taken is never returned', () => {
    expect(mintElementClass(new Set(['ace-bbbbbb1i']), draws('bbbbbbk3m7pq'))).toBe('ace-k3m7pqvo');
  });
});

describe('isElementClass', () => {
  test('dictionary words and old names are not element classes', () => {
    for (const name of [
      'atom-header',
      'header',
      'button',
      'card',
      'atom-button',
      'atom-k3f9q2',
      'atom-aaaaaa',
      'ace-header',
      'title',
      'hero',
      'nav',
      'footer',
      'container',
    ]) {
      expect(isElementClass(name), name).toBe(false);
    }
  });

  test('the Luhn-invisible pair is not an element class, in the body or against the first check', () => {
    expect(isElementClass('ace-a9mmmmb9')).toBe(false);
    expect(isElementClass('ace-9ammmmb9')).toBe(false);
    expect(isElementClass('ace-b3txt9aa')).toBe(false);
    expect(isElementClass('ace-b3txta9a')).toBe(false);
  });
});
