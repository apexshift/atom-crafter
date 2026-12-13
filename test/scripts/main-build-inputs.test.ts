// @vitest-environment node
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');

function mainBuildFiles(): { roots: Set<string>; compiled: string[] } {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    resolve(root, 'tsconfig.main.json'),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  );
  if (!parsed) throw new Error('tsconfig.main.json did not parse');
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const compiled = program
    .getSourceFiles()
    .map((file) => file.fileName)
    .filter((name) => !name.includes('/node_modules/'));
  return { roots: new Set(parsed.fileNames), compiled };
}

describe('tsconfig.main.json inputs', () => {
  it('lists every source file the main build compiles, so tsc -b rebuilds after an edit to any of them', () => {
    const { roots, compiled } = mainBuildFiles();
    const unlisted = compiled.filter((name) => !roots.has(name)).map((name) => name.slice(root.length + 1));
    expect(unlisted).toEqual([]);
  }, 30_000);
});
