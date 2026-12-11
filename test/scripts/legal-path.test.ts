// @vitest-environment node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { auditLegalPaths } from '../../scripts/legal-path.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(repo, 'scripts/legal-path.mjs');

describe('legal paths', () => {
  it('fails a file under a renderer folder outside the list and names the legal folders', () => {
    const verdict = auditLegalPaths(['electron-renderer/panels/dropped.tsx']);

    expect(verdict.ok).toBe(false);
    const text = verdict.lines.join('\n');
    expect(text).toContain('legal-path: electron-renderer/panels is outside the legal directories.');
    expect(text).toContain('electron-renderer/framework');
    expect(text).toContain('electron-renderer/client');
    expect(text).not.toContain('electron-main/');
  });

  it('names a folder once however many files it holds', () => {
    const verdict = auditLegalPaths(['electron-renderer/drag/a.ts', 'electron-renderer/drag/b.ts']);

    expect(verdict.lines.filter((line) => line.includes('electron-renderer/drag is outside'))).toHaveLength(1);
  });

  it('passes a path under electron-renderer/framework', () => {
    expect(auditLegalPaths(['electron-renderer/framework/schedule.ts']).ok).toBe(true);
  });

  it('passes the renderer README and fails any other renderer root file', () => {
    expect(auditLegalPaths(['electron-renderer/README.md']).ok).toBe(true);

    const stray = auditLegalPaths(['electron-renderer/stray.ts']);
    expect(stray.ok).toBe(false);
    expect(stray.lines.join('\n')).toContain('legal-path: electron-renderer/stray.ts is outside the legal directories.');
  });

  it('passes a named main boundary file and fails any other main root file', () => {
    expect(auditLegalPaths(['electron-main/preload.ts', 'electron-main/ipcHandle.ts']).ok).toBe(true);

    const stray = auditLegalPaths(['electron-main/stray.ts']);
    expect(stray.ok).toBe(false);
    expect(stray.lines.join('\n')).toContain('legal-path: electron-main/stray.ts is outside the legal directories.');
  });

  it('passes electron-main/documents and fails the retired fs and formats folders', () => {
    expect(auditLegalPaths(['electron-main/documents/projectFs.ts']).ok).toBe(true);

    const retired = auditLegalPaths(['electron-main/fs/projectFs.ts', 'electron-main/formats/json.ts']);
    expect(retired.ok).toBe(false);
    const text = retired.lines.join('\n');
    expect(text).toContain('electron-main/fs is outside the legal directories');
    expect(text).toContain('electron-main/formats is outside the legal directories');
    expect(text).toContain('electron-main/documents');
  });

  it('passes the repo tree', () => {
    const result = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8' });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('all under a legal path');
  });
});
