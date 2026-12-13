// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { APPROVED_EFFECT_HOOKS } from '../../scripts/use-effect-hooks.mjs';
import { checkUseEffects, fileHasUseEffectCall, findUseEffectFiles } from '../../scripts/use-effect-ratchet.mjs';
import * as framework from '../../electron-renderer/framework';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

describe('findUseEffectFiles', () => {
  it('names hooks that exist', () => {
    const hooks: Record<string, unknown> = { ...framework };
    const exported = Object.keys(hooks).filter((name) => /^use[A-Z]/.test(name));
    expect([...APPROVED_EFFECT_HOOKS].sort()).toEqual(exported.sort());
    for (const name of APPROVED_EFFECT_HOOKS) {
      expect(typeof hooks[name]).toBe('function');
    }
  });

  it('counts a call that follows a template literal', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('src/after-template.tsx', 'const id = `${name}`;\nuseEffect(() => {}, []);\n');

    expect(findUseEffectFiles(dir, ['src'])).toEqual(['src/after-template.tsx']);
  });

  it('does not count the usePageStore comment that only mentions useEffect', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile(
      'electron-renderer/page/usePageStore.ts',
      '// exported so App.tsx can call it inside a useEffect([project?.path]) if needed.\nexport const x = 1;\n',
    );

    expect(findUseEffectFiles(dir, ['electron-renderer'])).toEqual([]);
    expect(
      fileHasUseEffectCall(
        'usePageStore.ts',
        '// exported so App.tsx can call it inside a useEffect([project?.path]) if needed.\n',
      ),
    ).toBe(false);
  });

  it('counts a file once when it calls useEffect twice, including React.useEffect', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('electron-renderer/primitives/ui/AssetThumb.tsx', 'useEffect(() => {}, []);\nReact.useEffect(() => {}, []);\n');

    expect(findUseEffectFiles(dir, ['electron-renderer'])).toEqual(['electron-renderer/primitives/ui/AssetThumb.tsx']);
  });

  it('counts useLayoutEffect, React.useLayoutEffect, and useInsertionEffect', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('electron-renderer/a/Layout.tsx', 'useLayoutEffect(() => {}, []);\n');
    makeFile('electron-renderer/a/MemberLayout.tsx', 'React.useLayoutEffect(() => {}, []);\n');
    makeFile('electron-renderer/a/Insertion.tsx', 'useInsertionEffect(() => {});\n');

    expect(findUseEffectFiles(dir, ['electron-renderer'])).toEqual([
      'electron-renderer/a/Insertion.tsx',
      'electron-renderer/a/Layout.tsx',
      'electron-renderer/a/MemberLayout.tsx',
    ]);
  });

  it('does not count useLayoutEffect or useInsertionEffect named only in a comment or a string', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile(
      'electron-renderer/a/Mentions.tsx',
      "// useLayoutEffect(() => {}, []);\n/* React.useInsertionEffect() */\nconst a = 'useLayoutEffect()';\nconst b = `useInsertionEffect(${a})`;\n",
    );

    expect(findUseEffectFiles(dir, ['electron-renderer'])).toEqual([]);
  });

  it('skips electron-renderer/framework and still counts electron-renderer/core/framework', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('electron-renderer/framework/index.ts', 'useEffect(() => subscribe(), deps);\n');
    makeFile('electron-renderer/core/framework/colors.ts', 'React.useEffect(() => {}, []);\n');

    expect(findUseEffectFiles(dir, ['electron-renderer'])).toEqual(['electron-renderer/core/framework/colors.ts']);
  });

  it('ignores an import of useEffect that is never called', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('src/hook.ts', "import { useEffect } from 'react';\nexport const x = 1;\n");

    expect(findUseEffectFiles(dir, ['src'])).toEqual([]);
  });

  it('only scans the given directories, and only script files', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('src/a.tsx', 'useEffect(() => {}, []);\n');
    makeFile('src/b.md', 'useEffect(() => {}, []);\n');
    makeFile('test/c.tsx', 'useEffect(() => {}, []);\n');

    expect(findUseEffectFiles(dir, ['src'])).toEqual(['src/a.tsx']);
  });

  it('tolerates a scan directory that does not exist', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));

    expect(findUseEffectFiles(dir, ['src'])).toEqual([]);
  });
});

describe('checkUseEffects', () => {
  it('passes when no file outside framework calls an effect hook', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('electron-renderer/framework/effects.ts', 'useEffect(() => {}, []);\n');
    makeFile('electron-renderer/features/a/Panel.tsx', 'useSubscription(() => () => {}, []);\n');

    expect(checkUseEffects(dir).ok).toBe(true);
  });

  it('fails on one file outside framework and names it with the hooks to use', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'use-effect-ratchet-'));
    makeFile('electron-renderer/features/a/Panel.tsx', 'useLayoutEffect(() => {}, []);\n');

    const result = checkUseEffects(dir);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('electron-renderer/features/a/Panel.tsx');
    expect(result.message).toContain('useBeforePaint');
  });

  it('passes on this repo', () => {
    const result = checkUseEffects(path.resolve(import.meta.dirname, '../..'));
    expect(result.ok, result.message).toBe(true);
  });
});
