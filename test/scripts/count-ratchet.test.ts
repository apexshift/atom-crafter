// @vitest-environment node
// The compare is the gate. These tests pin its rules: categories do not
// offset, a missing key is 0, and a fallen count is a pass that names the
// new baseline number.
import { describe, expect, it } from 'vitest';
import {
  compareCounts,
  countEslintResults,
  countTsDiagnostics,
  parseBaseline,
  readBaseline,
  report,
  unexpectedFailure,
} from '../../scripts/count-ratchet.mjs';



describe('compareCounts', () => {
  it('passes when every category matches', () => {
    expect(compareCounts({ 'max-lines': 8 }, { 'max-lines': 8 })).toEqual({
      ok: true,
      overs: [],
      unders: [],
    });
  });

  it('fails when a category goes up', () => {
    const result = compareCounts({ 'max-lines': 9 }, { 'max-lines': 8 });
    expect(result.ok).toBe(false);
    expect(result.overs).toEqual([{ key: 'max-lines', count: 9, max: 8 }]);
  });

  it('passes and records a fallen count so the baseline can be lowered', () => {
    const result = compareCounts({ 'max-lines': 7 }, { 'max-lines': 8 });
    expect(result.ok).toBe(true);
    expect(result.unders).toEqual([{ key: 'max-lines', count: 7, max: 8 }]);
  });

  it('treats a missing baseline key as 0, so a new category fails', () => {
    const result = compareCounts({ TS9999: 1 }, { TS2322: 7 });
    expect(result.ok).toBe(false);
    expect(result.overs).toEqual([{ key: 'TS9999', count: 1, max: 0 }]);
  });

  it('does not let one category falling pay for another rising', () => {
    const result = compareCounts(
      { TS2322: 8, TS2345: 4 },
      { TS2322: 7, TS2345: 5 },
    );
    expect(result.ok).toBe(false);
    expect(result.overs).toEqual([{ key: 'TS2322', count: 8, max: 7 }]);
    expect(result.unders).toEqual([{ key: 'TS2345', count: 4, max: 5 }]);
  });

  it('asks for the key to be removed when a category reaches 0', () => {
    const lines = report('typecheck', {}, { TS2339: 1 }).lines.join('\n');
    expect(lines).toContain('Lower "typecheck.TS2339"');
    expect(lines).toContain('to 0 (remove the key)');
  });
});

describe('countTsDiagnostics', () => {
  it('counts error headers and ignores continuation lines', () => {
    const output = [
      "src/a.ts(1,1): error TS2322: Type 'string' is not assignable to type 'number'.",
      "  Type 'string' is not assignable to type 'number'.",
      'src/b.ts(2,2): error TS2322: again',
      "src/c.ts(3,3): error TS2345: Argument of type 'x' is not assignable.",
    ].join('\n');

    expect(countTsDiagnostics(output)).toEqual({ TS2322: 2, TS2345: 1 });
  });
});

describe('countEslintResults', () => {
  it('counts errors by rule and ignores warnings', () => {
    const { counts, details } = countEslintResults([
      {
        filePath: '/repo/src/a.ts',
        errorCount: 2,
        messages: [
          { severity: 2, ruleId: 'max-lines', line: 1, column: 1, message: 'too long' },
          { severity: 1, ruleId: 'unused', line: 2, column: 1, message: 'warning' },
          { severity: 2, ruleId: null, line: 3, column: 1, message: 'parse failed' },
        ],
      },
    ]);

    expect(counts).toEqual({ 'max-lines': 1, '(fatal)': 1 });
    expect(details).toHaveLength(2);
  });

  it('refuses a result whose errorCount does not match the messages', () => {
    expect(() =>
      countEslintResults([
        {
          filePath: '/repo/src/a.ts',
          errorCount: 1,
          messages: [
            { severity: 2, ruleId: 'max-lines', message: 'a' },
            { severity: 2, ruleId: 'max-lines', message: 'b' },
          ],
        },
      ]),
    ).toThrow(/errorCount is 1/);
  });
});

describe('unexpectedFailure', () => {
  it('is a broken tool when the exit is non-zero and nothing was counted', () => {
    expect(unexpectedFailure(2, 0)).toBe(true);
    expect(unexpectedFailure(1, 4)).toBe(false);
    expect(unexpectedFailure(0, 0)).toBe(false);
  });
});

describe('readBaseline', () => {
  it('reads the committed file as two objects of non-negative integers', () => {
    const baseline = readBaseline();
    for (const section of [baseline.lint, baseline.typecheck]) {
      expect(Object.keys(section).length).toBeGreaterThan(0);
      for (const count of Object.values(section)) {
        expect(count).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(count)).toBe(true);
      }
    }
  });

  it('rejects a baseline count that is not a non-negative integer', () => {
    expect(() => parseBaseline({ lint: { 'max-lines': -1 }, typecheck: {} })).toThrow(
      /non-negative integer/,
    );
    expect(() => parseBaseline({ lint: [], typecheck: {} })).toThrow(/must be an object/);
  });
});
