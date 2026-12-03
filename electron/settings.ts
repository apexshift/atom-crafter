import fs from 'node:fs';
import path from 'node:path';
import { writeHostBytes } from './fs/hostFs.ts';

export interface Settings {
  sound: boolean;
}

export const SETTINGS_DEFAULTS: Settings = { sound: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readSettings(file: string): Settings {
  try {
    const saved: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isRecord(saved) && typeof saved['sound'] === 'boolean'
      ? { sound: saved['sound'] }
      : { ...SETTINGS_DEFAULTS };
  } catch {
    return { ...SETTINGS_DEFAULTS };
  }
}

export function writeSettings(file: string, settings: Settings): void {
  try {
    fs.writeFileSync(file, JSON.stringify(settings, null, 2), 'utf8');
    writeHostBytes(path.dirname(file), file, Buffer.from(JSON.stringify(settings, null, 2), 'utf8'));
  } catch {
    return;
  }
}
