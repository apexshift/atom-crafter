import { describe, test, expect } from 'vitest';
import {
  bareOptionValues,
  literalOptions,
  optionLabel,
  UNION_TYPE_SEED,
} from '../../electron-renderer/features/props/component-model/propertyOptions.ts';

describe('literalOptions', () => {
  test('parses string literal unions and preserves quotes', () => {
    expect(literalOptions('"primary" | "ghost"')).toEqual(['"primary"', '"ghost"']);
    expect(literalOptions("'sm' | 'md'")).toEqual(["'sm'", "'md'"]);
  });

  test('parses mixed boolean/number/string literals without collapsing labels', () => {
    expect(literalOptions('true | false | "true" | 1 | "1"')).toEqual([
      'true',
      'false',
      '"true"',
      '1',
      '"1"',
    ]);
  });

  test('rejects non-literal unions', () => {
    expect(literalOptions('string')).toBeUndefined();
    expect(literalOptions('string | number')).toBeUndefined();
    expect(literalOptions('typeof designTheme')).toBeUndefined();
    expect(literalOptions('"a" | { tag: "b" }')).toBeUndefined();
  });

  test('UNION_TYPE_SEED is itself a literal union', () => {
    expect(literalOptions(UNION_TYPE_SEED)).toEqual(['"Option 1"', '"Option 2"']);
  });
});

describe('optionLabel / bareOptionValues', () => {
  test('optionLabel strips quotes for display', () => {
    expect(optionLabel('"ghost"')).toBe('ghost');
    expect(optionLabel("'ghost'")).toBe('ghost');
    expect(optionLabel('true')).toBe('true');
    expect(optionLabel('42')).toBe('42');
  });

  test('bareOptionValues yields IPC-ready string/number values', () => {
    expect(bareOptionValues('"ghost" | "primary" | "outline"')).toEqual([
      'ghost',
      'primary',
      'outline',
    ]);
    expect(bareOptionValues('1 | 2 | 3')).toEqual(['1', '2', '3']);
  });

  test('bareOptionValues refuses boolean tokens that optionsTypeString would re-quote', () => {
    expect(bareOptionValues('true | false')).toBeUndefined();
  });
});
