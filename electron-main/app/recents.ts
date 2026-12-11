import fs from 'node:fs';
import path from 'node:path';
import { writeHostBytes } from '../documents/hostFs.ts';

export interface Recent {
  path: string;
  [key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecent(value: unknown): value is Recent {
  return isRecord(value) && typeof value['path'] === 'string';
}

export function readRecents(file: string): Recent[] {
  try {
    const list: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(list) ? list.filter(isRecent) : [];
  } catch {
    return [];
  }
}

export function writeRecents(file: string, list: Recent[]): void {
  try {
    writeHostBytes(path.dirname(file), file, Buffer.from(JSON.stringify(list, null, 2), 'utf8'));
  } catch {
    return;
  }
}
