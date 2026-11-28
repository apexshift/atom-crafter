// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseRendererBaseline,
  readRendererBaseline,
  rendererVerdict,
  syntacticDiagnosticCount,
} from '../../scripts/renderer-tsc-ratchet.mjs';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

describe('rendererVerdict', () => {
  it('fails when the count goes up and names both numbers', () => {
    const result = rendererVerdict(1061, 1060);
    expect(result.ok).toBe(false);
    expect(result.lines.join('\n')).toContain('1061 diagnostics, baseline is 1060');
  });

  it('passes when the count falls and tells the reader to lower the baseline', () => {
    const result = rendererVerdict(1059, 1060);
    expect(result.ok).toBe(true);
    const text = result.lines.join('\n');
    expect(text.toLowerCase()).toContain('lower the baseline');
    expect(text).toContain('to 1059');
  });

  it('passes when the count matches the baseline', () => {
    const result = rendererVerdict(1060, 1060);
    expect(result.ok).toBe(true);
    expect(result.lines.join('\n')).toContain('matching baseline');
  });

  it('fails when a parse error stops the checker, and does not ask to lower the baseline', () => {
    const result = rendererVerdict(1, 1060, true);
    expect(result.ok).toBe(false);
    const text = result.lines.join('\n').toLowerCase();
    expect(text).toContain('parse error');
    expect(text).not.toContain('lower the baseline');
  });
});

describe('syntacticDiagnosticCount', () => {
  it('counts a truncated declaration and ignores a definite-assignment grammar error', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'renderer-tsc-ratchet-'));
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { strict: true, noEmit: true }, include: ['src'] }),
    );
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src/parse.ts'), 'export const n: number =\n');
    fs.writeFileSync(path.join(dir, 'src/grammar.ts'), 'let value!;\n');

    expect(syntacticDiagnosticCount(path.join(dir, 'tsconfig.json'))).toBe(1);
  });
});

describe('parseRendererBaseline', () => {
  it('reads a non-negative integer maxCount', () => {
    expect(parseRendererBaseline({ maxCount: 1060 })).toEqual({ maxCount: 1060 });
  });

  it('rejects a missing, negative, or non-integer maxCount', () => {
    expect(() => parseRendererBaseline({})).toThrow(/maxCount/);
    expect(() => parseRendererBaseline({ maxCount: -1 })).toThrow(/maxCount/);
    expect(() => parseRendererBaseline({ maxCount: 1.5 })).toThrow(/maxCount/);
    expect(() => parseRendererBaseline(null)).toThrow(/object/);
  });

  it('reads the checked-in baseline as a non-negative integer', () => {
    const { maxCount } = readRendererBaseline();
    expect(Number.isInteger(maxCount)).toBe(true);
    expect(maxCount).toBeGreaterThanOrEqual(0);
  });
});
