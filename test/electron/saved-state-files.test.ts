// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { readRecents, writeRecents } from '../../electron-main/app/recents.ts';
import { readSettings, SETTINGS_DEFAULTS, writeSettings } from '../../electron-main/app/settings.ts';

describe('saved settings and recents files', () => {
  let dir: string;

  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  function file(name: string): string {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saved-state-'));
    return path.join(dir, name);
  }

  test('a missing or unreadable settings file stays sound off', () => {
    const missing = file('settings.json');
    expect(readSettings(missing)).toEqual(SETTINGS_DEFAULTS);
    fs.writeFileSync(missing, '{');
    expect(readSettings(missing)).toEqual({ sound: false });
    fs.writeFileSync(missing, JSON.stringify({ sound: 'yes' }));
    expect(readSettings(missing)).toEqual({ sound: false });
  });

  test('a saved sound preference round-trips', () => {
    const target = file('settings.json');
    writeSettings(target, { sound: true });
    expect(readSettings(target)).toEqual({ sound: true });
    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).toEqual({ sound: true });
  });

  test('recents keep only entries that have a path', () => {
    const target = file('recents.json');
    expect(readRecents(target)).toEqual([]);
    fs.writeFileSync(target, JSON.stringify({ path: '/nope' }));
    expect(readRecents(target)).toEqual([]);
    writeRecents(target, [
      { path: '/site', name: 'site' },
      { path: '/other', openedAt: 1 },
    ]);
    const raw = JSON.parse(fs.readFileSync(target, 'utf8'));
    raw.push({ name: 'nameless' });
    raw.push('nope');
    fs.writeFileSync(target, JSON.stringify(raw));
    expect(readRecents(target)).toEqual([
      { path: '/site', name: 'site' },
      { path: '/other', openedAt: 1 },
    ]);
  });
});
