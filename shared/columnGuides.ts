// Column guides settings — the project file the canvas grid reads and writes.
// Absent file means these defaults. `columns` is the stored fallback. While
// following is on, the painted count is the preview's computed `--site-columns`
// when that value is a positive integer.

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

/** A trimmed base-10 integer greater than zero, or null. `12px`, `0`, `1.5`, and `""` are null. */
export function positiveColumnCount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

/** The count the grid paints. The token wins only while following, and only when it is a positive integer. */
export function columnGuideCount(
  settings: Pick<ColumnGuidesSettings, 'columns' | 'followSiteColumns'>,
  siteColumns: string | null,
): number {
  if (settings.followSiteColumns && siteColumns != null) {
    const fromToken = positiveColumnCount(siteColumns);
    if (fromToken != null) return fromToken;
  }
  return positiveColumnCount(String(settings.columns)) ?? DEFAULT_COLUMN_GUIDES.columns;
}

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

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isOpacity(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isFilled(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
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
    !isBoolean(visible) ||
    !isBoolean(followSiteColumns) ||
    !isPositiveInteger(columns) ||
    !isFilled(gutter) ||
    !isFilled(colour) ||
    !isOpacity(opacity)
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
  return isFilled(value) ? value : fallback;
}

function booleanField(value: unknown, fallback: boolean): boolean {
  return isBoolean(value) ? value : fallback;
}

function positiveIntegerField(value: unknown, fallback: number): number {
  return isPositiveInteger(value) ? value : fallback;
}

function opacityField(value: unknown, fallback: number): number {
  return isOpacity(value) ? value : fallback;
}

/** What a project file means. A non-object is the defaults. Each missing or invalid field is that field's default. Extra keys are dropped. */
export function columnGuidesFromFile(value: unknown): ColumnGuidesSettings {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_COLUMN_GUIDES };
  }
  return {
    version: COLUMN_GUIDES_VERSION,
    visible: booleanField(field(value, 'visible'), DEFAULT_COLUMN_GUIDES.visible),
    followSiteColumns: booleanField(field(value, 'followSiteColumns'), DEFAULT_COLUMN_GUIDES.followSiteColumns),
    columns: positiveIntegerField(field(value, 'columns'), DEFAULT_COLUMN_GUIDES.columns),
    gutter: filledLength(field(value, 'gutter'), DEFAULT_COLUMN_GUIDES.gutter),
    colour: filledLength(field(value, 'colour'), DEFAULT_COLUMN_GUIDES.colour),
    opacity: opacityField(field(value, 'opacity'), DEFAULT_COLUMN_GUIDES.opacity),
    numbers: booleanField(field(value, 'numbers'), DEFAULT_COLUMN_GUIDES.numbers),
    margin: filledLength(field(value, 'margin'), DEFAULT_COLUMN_GUIDES.margin),
    maxWidth: filledLength(field(value, 'maxWidth'), DEFAULT_COLUMN_GUIDES.maxWidth),
  };
}

/** A complete document, or null when a core field is missing or invalid. Optional fields still fill from the defaults. */
export function columnGuidesFromUnknown(value: unknown): ColumnGuidesSettings | null {
  if (!coreColumnGuides(value)) return null;
  return columnGuidesFromFile(value);
}

export function isColumnGuidesSettings(value: unknown): value is ColumnGuidesSettings {
  const o = coreColumnGuides(value);
  if (!o) return false;
  return isBoolean(o.numbers) && isFilled(o.margin) && isFilled(o.maxWidth);
}
