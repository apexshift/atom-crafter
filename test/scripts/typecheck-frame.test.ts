// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { acceptFrameTypecheck, runFrameTypecheck } from '../../scripts/typecheck.mjs';

const noInputs =
  "error TS18003: No inputs were found in config file 'tsconfig.frame.json'. Specified 'include' paths were '[\"frame/**/*.ts\",\"frame/**/*.tsx\"]' and 'exclude' paths were '[]'.\n";

describe('frame typecheck', () => {
  it('accepts a clean run', () => {
    expect(acceptFrameTypecheck({ status: 0, output: '', sourceCount: 3 })).toBe(true);
  });

  it('accepts only TS18003 when frame/ has no TypeScript files', () => {
    expect(acceptFrameTypecheck({ status: 2, output: noInputs, sourceCount: 0 })).toBe(true);
  });

  it('rejects TS18003 when frame/ has a TypeScript file', () => {
    expect(acceptFrameTypecheck({ status: 2, output: noInputs, sourceCount: 1 })).toBe(false);
  });

  it('rejects a different error when frame/ has no TypeScript files', () => {
    const output = `${noInputs}tsconfig.frame.json(1,1): error TS5083: Cannot read file 'tsconfig.base.json'.\n`;
    expect(acceptFrameTypecheck({ status: 2, output, sourceCount: 0 })).toBe(false);
  });

  it('accepts this repo while frame/ has no TypeScript files', () => {
    const result = runFrameTypecheck();
    expect(result.sourceCount).toBe(0);
    expect(result.ok, result.output).toBe(true);
  }, 20_000);
});
