// @vitest-environment node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { auditLegalPaths } from '../../scripts/legal-path.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(repo, 'scripts/legal-path.mjs');

const empty = { counts: {} };

describe('legal paths', () => {
  it('fails a fixture path outside the list and names the folder', () => {
    const verdict = auditLegalPaths(
      { files: ['electron-renderer/panels/dropped.tsx'], entries: ['electron-renderer/panels'] },
      empty,
    );

    expect(verdict.ok).toBe(false);
    const text = verdict.lines.join('\n');
    expect(text).toContain('electron-renderer/panels');
    expect(text).toContain('electron-renderer/framework');
    expect(text).toContain('electron-renderer/features');
    expect(text).not.toContain('electron-main/');
  });

  it('passes a path under electron-renderer/framework', () => {
    const verdict = auditLegalPaths(
      { files: ['electron-renderer/framework/schedule.ts'], entries: [] },
      empty,
    );

    expect(verdict.ok).toBe(true);
  });

  it('fails when a new extra directory appears', () => {
    const verdict = auditLegalPaths(
      { files: [], entries: ['electron-renderer/panels', 'electron-renderer/tmp'] },
      { counts: { 'electron-renderer/panels': 0 } },
    );

    expect(verdict.ok).toBe(false);
    const text = verdict.lines.join('\n');
    expect(text).toContain('electron-renderer/tmp');
    expect(text).toContain('electron-renderer/app');
    expect(text).not.toContain('electron-main/');
  });

  it('fails a new file inside an allowlisted directory and names the renderer folder', () => {
    const verdict = auditLegalPaths(
      {
        files: ['electron-renderer/panels/old.tsx', 'electron-renderer/panels/dropped.tsx'],
        entries: ['electron-renderer/panels'],
      },
      { counts: { 'electron-renderer/panels': 1 } },
    );

    expect(verdict.ok).toBe(false);
    const text = verdict.lines.join('\n');
    expect(text).toContain('electron-renderer/panels has 2 files, baseline is 1');
    expect(text).toContain('electron-renderer/client');
    expect(text).not.toContain('electron-main/');
  });

  it('fails a stale allowlist entry', () => {
    const verdict = auditLegalPaths({ files: [], entries: [] }, { counts: { 'electron-renderer/panels': 0 } });

    expect(verdict.ok).toBe(false);
    expect(verdict.lines.join('\n')).toContain('allowlist still contains electron-renderer/panels');
  });

  it('fails when a directory has fewer files than the allowlist records', () => {
    const verdict = auditLegalPaths(
      { files: ['electron-renderer/panels/old.tsx'], entries: ['electron-renderer/panels'] },
      { counts: { 'electron-renderer/panels': 2 } },
    );

    expect(verdict.ok).toBe(false);
    expect(verdict.lines.join('\n')).toContain('Lower the count to 1');
  });

  it('passes a named main boundary file and fails any other main root file', () => {
    const boundary = auditLegalPaths({ files: ['electron-main/preload.ts', 'electron-main/ipcHandle.ts'], entries: [] }, empty);
    expect(boundary.ok).toBe(true);

    const stray = auditLegalPaths(
      { files: ['electron-main/stray.ts'], entries: ['electron-main/stray.ts'] },
      empty,
    );
    expect(stray.ok).toBe(false);
    expect(stray.lines.join('\n')).toContain('legal-path: electron-main/stray.ts is outside the legal directories.');
  });

  it('passes electron-main/documents and fails the retired fs and formats folders', () => {
    expect(auditLegalPaths({ files: ['electron-main/documents/projectFs.ts'], entries: [] }, empty).ok).toBe(true);

    const retired = auditLegalPaths(
      {
        files: ['electron-main/fs/projectFs.ts', 'electron-main/formats/json.ts'],
        entries: ['electron-main/fs', 'electron-main/formats'],
      },
      empty,
    );
    expect(retired.ok).toBe(false);
    const text = retired.lines.join('\n');
    expect(text).toContain('electron-main/fs is outside the legal directories');
    expect(text).toContain('electron-main/formats is outside the legal directories');
    expect(text).toContain('electron-main/documents');
  });

  it('accepts the repo baseline', () => {
    const result = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8' });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('matching baseline');
  });
});
