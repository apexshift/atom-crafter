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

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function mintMany(count: number): string[] {
  const random = seeded(7);
  return Array.from({ length: count }, () => mintElementClass(new Set(), random));
}

describe('mintElementClass', () => {
  test('a seeded random gives ace-, the six drawn characters and two check characters', () => {
    expect(mintElementClass(new Set(), draws('k3f9q2'))).toBe('ace-k3f9q28b');
    expect(mintElementClass(new Set(), draws('ccccc3'))).toBe('ace-ccccc39a');
  });

  test('a draw whose name has no digit is redrawn', () => {
    expect(mintElementClass(new Set(), draws('abcdefk3f9q2'))).toBe('ace-k3f9q28b');
  });

  test('a name in taken is redrawn', () => {
    expect(mintElementClass(new Set(['ace-k3f9q28b']), draws('k3f9q2x1y2z3'))).toBe('ace-x1y2z3j1');
  });

  test('every minted name has a digit and is an element class', () => {
    for (const name of mintMany(2000)) {
      expect(name).toMatch(/^ace-[a-z0-9]{8}$/);
      expect(name.slice(4)).toMatch(/[0-9]/);
      expect(isElementClass(name)).toBe(true);
    }
  });
});

describe('isElementClass', () => {
  test('every single-character change to a minted name fails', () => {
    const passed: string[] = [];
    for (const name of mintMany(1000)) {
      for (let i = 4; i < name.length; i += 1) {
        for (const ch of ALPHABET) {
          if (ch === name[i]) continue;
          const typo = name.slice(0, i) + ch + name.slice(i + 1);
          if (isElementClass(typo)) passed.push(typo);
        }
      }
    }
    expect(passed).toEqual([]);
  });

  test('every swap of two different neighbouring characters fails, except a swap of a and 9', () => {
    const passedPairs = new Set<string>();
    for (const name of mintMany(3000)) {
      for (let i = 4; i < name.length - 1; i += 1) {
        const [left, right] = [name[i], name[i + 1]];
        if (left === right) continue;
        const swapped = name.slice(0, i) + right + left + name.slice(i + 2);
        if (isElementClass(swapped)) passedPairs.add([left, right].sort().join(''));
      }
    }
    expect([...passedPairs]).toEqual(['9a']);
  });

  test('a known a and 9 swap passes, the one gap of Luhn mod 36', () => {
    expect(isElementClass('ace-9ax2sch3')).toBe(true);
    expect(isElementClass('ace-a9x2sch3')).toBe(true);
  });

  test('hand-written names fail', () => {
    const handWritten = [
      'atom-header',
      'atom-k3f9q2',
      'ace-header',
      'ace-12345678',
      'ace-k3f9q29b',
      'ace-k3f9q28c',
      'ace-K3F9Q28B',
      'ACE-k3f9q28b',
      'ace-k3f9q28',
      'ace-k3f9q28bb',
      'k3f9q28b',
      'card',
      'grid12',
      'card01',
    ];
    for (const name of handWritten) expect(isElementClass(name), name).toBe(false);
  });

  test('a name with valid checks and no digit fails', () => {
    expect(isElementClass('ace-abcdefmy')).toBe(false);
  });

  test('dictionary words fail with or without the prefix', () => {
    const words = ['headline', 'training', 'painting', 'wireless', 'notebook', 'elements', 'carousel', 'skeleton', 'sidebars', 'portrait'];
    for (const word of words) {
      expect(isElementClass(word), word).toBe(false);
      expect(isElementClass(`ace-${word}`), word).toBe(false);
    }
  });
});
