// FrameworkSettings is the on-disk/IPC shape for a project's Core Framework
// config (#295) — shared so both the renderer's framework-engine business
// logic and the IPC bridge type against the same contract. The engine that
// interprets these settings stays in src/framework-engine.ts and imports
// the type back from here.

export interface FrameworkColorToken {
  slug: string;
  value: string;
  category?: string;         // grouping label (Brand, Background, …) — not emitted
  shadeCount?: number;       // 1–12 shades toward black
  tintCount?: number;        // 1–12 tints toward white
  generateTransparent?: boolean; // 9 alpha steps at 10–90%
}

export type FrameworkColorSettings = FrameworkColorToken[];

export interface FrameworkScaleGroup {
  namingConvention: string;   // e.g. "text" → --text-xs
  steps: string;               // comma-separated labels, e.g. "xs,s,m,l,xl"
  baseScaleIndex: number;      // 0-based index of the base step
  mode: 'fluid' | 'manual';
  ratio?: number;              // modular scale ratio (fluid mode; fallback for min and max)
  minRatio?: number;           // ratio at minScreenWidth; falls back to ratio
  maxRatio?: number;           // ratio at maxScreenWidth; falls back to ratio
  minSize?: number;            // base size px at minScreenWidth
  maxSize?: number;            // base size px at maxScreenWidth
  manualSizes?: Array<{ min: number; max: number }>; // per-step for manual mode
}

export type FrameworkTypographySettings = FrameworkScaleGroup[];
export type FrameworkSpacingSettings = FrameworkScaleGroup[];

export interface FrameworkPreferencesSettings {
  rootFontSize?: number;    // default 10
  minScreenWidth?: number;  // default 320
  maxScreenWidth?: number;  // default 1400
  isRem?: boolean;          // default true
}

export interface FrameworkSettings {
  colors: FrameworkColorSettings;
  typography?: FrameworkTypographySettings;
  spacing?: FrameworkSpacingSettings;
  preferences?: FrameworkPreferencesSettings;
}
