// Column guides IPC — read/write .atomcrafter/column-guides.json.
// Unlike breakpoints, an absent file is not created on read.

import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import {
  DEFAULT_COLUMN_GUIDES,
  isColumnGuidesSettings,
  type ColumnGuidesSettings,
} from '../shared/columnGuides.ts';
import { markSelfWrite } from './watch.ts';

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
    if (isColumnGuidesSettings(parsed)) return documentOf(parsed);
  } catch {
    /* leave a bad file on disk; the canvas uses the defaults */
  }
  return { ...DEFAULT_COLUMN_GUIDES };
}

function documentOf(settings: ColumnGuidesSettings): ColumnGuidesSettings {
  return {
    version: settings.version,
    visible: settings.visible,
    followSiteColumns: settings.followSiteColumns,
    columns: settings.columns,
    gutter: settings.gutter,
    colour: settings.colour,
    opacity: settings.opacity,
  };
}

function writeSettings(jsonPath: string, settings: ColumnGuidesSettings): void {
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  markSelfWrite(jsonPath);
  fs.writeFileSync(jsonPath, JSON.stringify(documentOf(settings), null, 2) + '\n', 'utf8');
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
