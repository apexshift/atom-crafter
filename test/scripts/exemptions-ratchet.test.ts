// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkExemptions, filesForRule } from '../../scripts/exemptions.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(repo, 'scripts/exemptions-ratchet.mjs');

const entry = {
  file: 'electron-renderer/app/App.tsx',
  rule: 'max-lines',
  reason: 'Over the cap.',
  issue: 977,
  expiry: '2099-01-01',
};

let dir = '';

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = '';
});

function run(ledger: unknown, baseline: unknown) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exemptions-ratchet-'));
  const ledgerPath = path.join(dir, 'exemptions.json');
  const baselinePath = path.join(dir, 'baseline.json');
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger));
  fs.writeFileSync(baselinePath, JSON.stringify(baseline));
  return spawnSync(process.execPath, [script, ledgerPath, baselinePath], { encoding: 'utf8' });
}

describe('exemptions ratchet', () => {
  it('accepts the committed ledger', () => {
    const result = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8' });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('53 entries, matching baseline');
  });

  it('fails an entry with no reason', () => {
    const result = run([{ ...entry, reason: '  ' }], { maxCount: 1 });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('electron-renderer/app/App.tsx max-lines needs a reason');
  });

  it('fails an expired entry', () => {
    const result = run([{ ...entry, expiry: '2020-01-01' }], { maxCount: 1 });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('expired on 2020-01-01');
  });

  it('fails when the ledger grows past the baseline', () => {
    const result = run([entry, { ...entry, file: 'electron-renderer/page/pageModel.ts' }], { maxCount: 1 });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('2 entries, baseline is 1');
  });

  it('names the new count when an entry is removed', () => {
    const verdict = checkExemptions([entry], { maxCount: 2, today: '2026-12-02' });

    expect(verdict.ok).toBe(true);
    expect(verdict.lines.join('\n')).toContain('to 1');
  });

  it('still allows an entry on its expiry date', () => {
    const verdict = checkExemptions([{ ...entry, expiry: '2026-12-02' }], {
      maxCount: 1,
      today: '2026-12-02',
    });

    expect(verdict.ok).toBe(true);
  });

  it('rejects a rule eslint does not apply from the ledger', () => {
    const verdict = checkExemptions([{ ...entry, rule: 'no-explicit-any' }], {
      maxCount: 1,
      today: '2026-12-02',
    });

    expect(verdict.ok).toBe(false);
    expect(verdict.lines.join('\n')).toContain('not applied by eslint.config.js');
  });

  it('turns max-lines off for the ledger files and no others', () => {
    const ledger: unknown = JSON.parse(fs.readFileSync(path.join(repo, 'exemptions.json'), 'utf8'));
    const listed = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const config = (await import('./eslint.config.js')).default;
         const off = config.find((block) => block.rules && block.rules['max-lines'] === 'off');
         process.stdout.write(JSON.stringify(off.files));`,
      ],
      { cwd: repo, encoding: 'utf8' },
    );

    expect(listed.status).toBe(0);
    expect(JSON.parse(listed.stdout)).toEqual(filesForRule(ledger, 'max-lines'));
  });
});
