// Column guides IPC — read/write .atomcrafter/column-guides.json.
// Unlike breakpoints, an absent file is not created on read.
// A file that does not parse, and a file with a bad field, are left on disk.

import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import {
  DEFAULT_COLUMN_GUIDES,
  columnGuidesFromFile,
  columnGuidesFromUnknown,
  isColumnGuidesSettings,
  type ColumnGuidesSettings,
} from '../../shared/columnGuides.ts';
import { writeProjectText } from '../fs/projectText.ts';
import { markSelfWrite } from '../project/watch.ts';

export const COLUMN_GUIDES_JSON = path.join('.atomcrafter', 'column-guides.json');

type ProjectRoot = () => string | null;

let projectRoot: ProjectRoot = () => null;

function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

function readSettings(jsonPath: string): ColumnGuidesSettings {
  if (!fs.existsSync(jsonPath)) return { ...DEFAULT_COLUMN_GUIDES };
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    return columnGuidesFromFile(parsed);
  } catch {
    /* leave a bad file on disk; the canvas uses the defaults */
  }
  return { ...DEFAULT_COLUMN_GUIDES };
}

function documentOf(settings: ColumnGuidesSettings): ColumnGuidesSettings {
  return columnGuidesFromUnknown(settings) ?? { ...DEFAULT_COLUMN_GUIDES };
}

function writeSettings(jsonPath: string, settings: ColumnGuidesSettings): void {
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  markSelfWrite(jsonPath);
  writeProjectText(requireRoot(), jsonPath, JSON.stringify(documentOf(settings), null, 2) + '\n');
}

interface RegisterDeps {
  projectRoot: ProjectRoot;
  send?: (channel: string, payload?: unknown) => void;
  getWindow?: () => unknown;
}

export function registerColumnGuides({ projectRoot: pr }: RegisterDeps): void {
  projectRoot = pr;

  ipcMain.handle('column-guides:read', async (): Promise<ColumnGuidesSettings> => {
    return readSettings(path.join(requireRoot(), COLUMN_GUIDES_JSON));
  });

  ipcMain.handle(
    'column-guides:write',
    async (_e, payload: unknown): Promise<{ ok: true }> => {
      if (!isColumnGuidesSettings(payload)) {
        throw new Error('column-guides:write expects column guides settings');
      }
      writeSettings(path.join(requireRoot(), COLUMN_GUIDES_JSON), payload);
      return { ok: true };
    },
  );
}

export function cleanupColumnGuides(): void {}
