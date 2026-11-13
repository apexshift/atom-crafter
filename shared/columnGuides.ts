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
  /** Column index drawn in each band. */
  numbers: boolean;
  /** Inset of the grid from the iframe box. Any CSS length. */
  margin: string;
  /** Cap on the grid width. Any CSS length, or `none`. */
  maxWidth: string;
};

export const DEFAULT_COLUMN_GUIDES: ColumnGuidesSettings = {
  version: COLUMN_GUIDES_VERSION,
  visible: false,
  followSiteColumns: true,
  columns: 12,
  gutter: '24px',
  colour: '#22d3ee',
  opacity: 0.35,
  numbers: true,
  margin: 'var(--site-margin)',
  maxWidth: 'var(--max-width-main)',
};

type ColumnGuidesCore = {
  version: typeof COLUMN_GUIDES_VERSION;
  visible: boolean;
  followSiteColumns: boolean;
  columns: number;
  gutter: string;
  colour: string;
  opacity: number;
  numbers?: unknown;
  margin?: unknown;
  maxWidth?: unknown;
};

function field(value: object, key: string): unknown {
  return Reflect.get(value, key);
}

function coreColumnGuides(value: unknown): ColumnGuidesCore | null {
  if (value == null || typeof value !== 'object') return null;
  const version = field(value, 'version');
  const visible = field(value, 'visible');
  const followSiteColumns = field(value, 'followSiteColumns');
  const columns = field(value, 'columns');
  const gutter = field(value, 'gutter');
  const colour = field(value, 'colour');
  const opacity = field(value, 'opacity');
  if (
    version !== COLUMN_GUIDES_VERSION ||
    typeof visible !== 'boolean' ||
    typeof followSiteColumns !== 'boolean' ||
    typeof columns !== 'number' ||
    !Number.isInteger(columns) ||
    columns <= 0 ||
    typeof gutter !== 'string' ||
    gutter.trim() === '' ||
    typeof colour !== 'string' ||
    colour.trim() === '' ||
    typeof opacity !== 'number' ||
    opacity < 0 ||
    opacity > 1
  ) return null;
  return {
    version: COLUMN_GUIDES_VERSION,
    visible,
    followSiteColumns,
    columns,
    gutter,
    colour,
    opacity,
    numbers: field(value, 'numbers'),
    margin: field(value, 'margin'),
    maxWidth: field(value, 'maxWidth'),
  };
}

function filledLength(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback;
}

/** A file from before numbers, margin, and max width still loads. The missing parts use the defaults. */
export function columnGuidesFromUnknown(value: unknown): ColumnGuidesSettings | null {
  const o = coreColumnGuides(value);
  if (!o) return null;
  return {
    version: COLUMN_GUIDES_VERSION,
    visible: o.visible,
    followSiteColumns: o.followSiteColumns,
    columns: o.columns,
    gutter: o.gutter,
    colour: o.colour,
    opacity: o.opacity,
    numbers: typeof o.numbers === 'boolean' ? o.numbers : DEFAULT_COLUMN_GUIDES.numbers,
    margin: filledLength(o.margin, DEFAULT_COLUMN_GUIDES.margin),
    maxWidth: filledLength(o.maxWidth, DEFAULT_COLUMN_GUIDES.maxWidth),
  };
}

export function isColumnGuidesSettings(value: unknown): value is ColumnGuidesSettings {
  const o = coreColumnGuides(value);
  if (!o) return false;
  return (
    typeof o.numbers === 'boolean' &&
    typeof o.margin === 'string' &&
    o.margin.trim() !== '' &&
    typeof o.maxWidth === 'string' &&
    o.maxWidth.trim() !== ''
  );
}
