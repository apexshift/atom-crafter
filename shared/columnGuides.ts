// Column guides settings — the project file the canvas grid reads and writes.
// Absent file means these defaults. Following `--site-columns` is stored here;
// reading that custom property is a later step, so the painted count is `columns`.

export const COLUMN_GUIDES_VERSION = 1 as const;

export type ColumnGuidesSettings = {
  version: typeof COLUMN_GUIDES_VERSION;
  visible: boolean;
  followSiteColumns: boolean;
  columns: number;
  gutter: string;
  colour: string;
  opacity: number;
};

export const DEFAULT_COLUMN_GUIDES: ColumnGuidesSettings = {
  version: COLUMN_GUIDES_VERSION,
  visible: false,
  followSiteColumns: true,
  columns: 12,
  gutter: '24px',
  colour: '#22d3ee',
  opacity: 0.35,
};

export function isColumnGuidesSettings(value: unknown): value is ColumnGuidesSettings {
  if (value == null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    o.version === COLUMN_GUIDES_VERSION &&
    typeof o.visible === 'boolean' &&
    typeof o.followSiteColumns === 'boolean' &&
    typeof o.columns === 'number' &&
    Number.isInteger(o.columns) &&
    o.columns > 0 &&
    typeof o.gutter === 'string' &&
    o.gutter.trim() !== '' &&
    typeof o.colour === 'string' &&
    o.colour.trim() !== '' &&
    typeof o.opacity === 'number' &&
    o.opacity >= 0 &&
    o.opacity <= 1
  );
}
