import { isColumnGuidesSettings, type ColumnGuidesSettings } from '../../shared/columnGuides.ts';

export function parseColumnGuidesRead(): undefined {
  return undefined;
}

export function parseColumnGuidesWrite(raw: unknown): ColumnGuidesSettings {
  if (!isColumnGuidesSettings(raw)) throw new Error('payload must be column guides settings');
  return raw;
}
