// Pure CSS framework engine — no DOM, no IPC.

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

// Canonical t-shirt-size ring: 25xs … 2xs, xs, s, m, l, xl, 2xl … 25xl.
export const TSHIRT_RING: string[] = (() => {
  const steps: string[] = [];
  for (let n = 25; n >= 2; n--) steps.push(`${n}xs`);
  steps.push('xs', 's', 'm', 'l', 'xl');
  for (let n = 2; n <= 25; n++) steps.push(`${n}xl`);
  return steps;
})();

export function parseScaleSteps(steps: string): string[] {
  return String(steps || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function sortStepsByRing(steps: string[]): string[] {
  const rank = new Map(TSHIRT_RING.map((s, i) => [s, i]));
  return [...new Set(steps)].sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
}

// Steps next to one that is already present, and not already present themselves.
export function adjacentRingSteps(present: string[]): string[] {
  const have = new Set(present);
  if (have.size === 0) return ['m'];
  const out: string[] = [];
  for (let i = 0; i < TSHIRT_RING.length; i++) {
    const step = TSHIRT_RING[i];
    if (have.has(step)) continue;
    const left = i > 0 && have.has(TSHIRT_RING[i - 1]);
    const right = i < TSHIRT_RING.length - 1 && have.has(TSHIRT_RING[i + 1]);
    if (left || right) out.push(step);
  }
  return out;
}

function ringNeighbor(step: string, delta: number): string | null {
  const at = TSHIRT_RING.indexOf(step);
  if (at < 0) return null;
  return TSHIRT_RING[at + delta] ?? null;
}

// Core Framework grows a scale from its ends: + above prepends the next-smaller
// ring step, + below appends the next-larger.
export function prependRingStep(steps: string[]): string[] {
  const sorted = sortStepsByRing(steps);
  if (!sorted.length) return ['m'];
  const prev = ringNeighbor(sorted[0], -1);
  return prev ? [prev, ...sorted] : sorted;
}

export function appendRingStep(steps: string[]): string[] {
  const sorted = sortStepsByRing(steps);
  if (!sorted.length) return ['m'];
  const next = ringNeighbor(sorted[sorted.length - 1], 1);
  return next ? [...sorted, next] : sorted;
}

export const SCALE_RATIOS = [
  { name: 'Minor Second', value: 1.067 },
  { name: 'Major Second', value: 1.125 },
  { name: 'Minor Third', value: 1.200 },
  { name: 'Major Third', value: 1.250 },
  { name: 'Perfect Fourth', value: 1.333 },
  { name: 'Augmented Fourth', value: 1.414 },
  { name: 'Perfect Fifth', value: 1.500 },
  { name: 'Golden Ratio', value: 1.618 },
  { name: 'Major Sixth', value: 1.667 },
  { name: 'Minor Seventh', value: 1.778 },
  { name: 'Major Seventh', value: 1.875 },
  { name: 'Octave', value: 2.000 },
] as const;

export function namedScaleRatio(value: number): (typeof SCALE_RATIOS)[number] | undefined {
  return SCALE_RATIOS.find((r) => Math.abs(r.value - value) < 0.002);
}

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

// ─── Color helpers ────────────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const short = /^#([a-f\d])([a-f\d])([a-f\d])$/i.exec(hex);
  if (short) {
    return [
      parseInt(short[1] + short[1], 16),
      parseInt(short[2] + short[2], 16),
      parseInt(short[3] + short[3], 16),
    ];
  }
  const full = /^#([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (full) {
    return [parseInt(full[1], 16), parseInt(full[2], 16), parseInt(full[3], 16)];
  }
  return null;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return [h * 360, s * 100, l * 100];
}

function parseColorToHsl(value: string): [number, number, number] | null {
  const v = value.trim();
  if (v.startsWith('#')) {
    const rgb = hexToRgb(v);
    return rgb ? rgbToHsl(...rgb) : null;
  }
  const hslMatch = /^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i.exec(v);
  if (hslMatch) {
    return [parseFloat(hslMatch[1]), parseFloat(hslMatch[2]), parseFloat(hslMatch[3])];
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(v);
  if (rgbMatch) {
    return rgbToHsl(parseFloat(rgbMatch[1]), parseFloat(rgbMatch[2]), parseFloat(rgbMatch[3]));
  }
  return null; // oklch, named, color-mix — pass through verbatim
}

function hslVar(h: number, s: number, l: number, alpha?: number): string {
  const hs = `${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%`;
  return alpha !== undefined ? `hsla(${hs}, ${alpha})` : `hsl(${hs})`;
}

export function colorRamp(token: FrameworkColorToken): {
  shades: string[];
  tints: string[];
  transparents: string[];
} {
  const shades: string[] = [];
  const tints: string[] = [];
  const transparents: string[] = [];
  const hsl = parseColorToHsl(token.value);
  if (!hsl) return { shades, tints, transparents };
  const [h, s, l] = hsl;
  if (token.shadeCount) {
    const count = Math.min(token.shadeCount, 12);
    for (let i = 1; i <= count; i++) {
      shades.push(hslVar(h, s, Math.max(0, l - (l / (count + 1)) * i)));
    }
  }
  if (token.tintCount) {
    const count = Math.min(token.tintCount, 12);
    for (let i = 1; i <= count; i++) {
      tints.push(hslVar(h, s, Math.min(100, l + ((100 - l) / (count + 1)) * i)));
    }
  }
  if (token.generateTransparent) {
    for (let step = 1; step <= 9; step++) {
      transparents.push(hslVar(h, s, l, step / 10));
    }
  }
  return { shades, tints, transparents };
}

// ─── Color variable generation ────────────────────────────────────────────────

function generateColorVariables(tokens: FrameworkColorToken[]): string {
  const seen = new Map<string, number>();
  const lines: string[] = [];

  for (const token of tokens) {
    const base = token.slug;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const slug = n === 0 ? base : `${base}-${n + 1}`;

    lines.push(`  --${slug}: ${token.value};`);

    const ramp = colorRamp(token);
    ramp.shades.forEach((value, i) => lines.push(`  --${slug}-d-${i + 1}: ${value};`));
    ramp.tints.forEach((value, i) => lines.push(`  --${slug}-l-${i + 1}: ${value};`));
    ramp.transparents.forEach((value, i) => lines.push(`  --${slug}-${(i + 1) * 10}: ${value};`));
  }

  return lines.join('\n');
}

// ─── Scale variable generation ────────────────────────────────────────────────

function roundTo4dp(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function computeScaleStepBounds(
  group: FrameworkScaleGroup
): Array<{ step: string; min: number; max: number }> {
  const steps = parseScaleSteps(group.steps);
  const {
    baseScaleIndex,
    mode,
    ratio = 1.333,
    minRatio,
    maxRatio,
    minSize = 16,
    maxSize = 20,
    manualSizes = [],
  } = group;
  const rMin = minRatio ?? ratio;
  const rMax = maxRatio ?? ratio;
  return steps.map((step, i) => {
    if (mode === 'manual' && manualSizes[i]) {
      return { step, min: manualSizes[i].min, max: manualSizes[i].max };
    }
    const pow = i - baseScaleIndex;
    return {
      step,
      min: minSize * Math.pow(rMin, pow),
      max: maxSize * Math.pow(rMax, pow),
    };
  });
}

export function computeScaleStepValues(
  group: FrameworkScaleGroup,
  prefs: Required<FrameworkPreferencesSettings>
): Array<{ step: string; value: string }> {
  const { rootFontSize, minScreenWidth, maxScreenWidth, isRem } = prefs;
  const vpRange = maxScreenWidth - minScreenWidth;
  return computeScaleStepBounds(group).map(({ step, min: stepMin, max: stepMax }) => {
    const slope = (stepMax - stepMin) / vpRange;
    const interceptPx = stepMin - slope * minScreenWidth;
    const slopeVw = roundTo4dp(slope * 100);
    let value: string;
    if (isRem) {
      const minRem = roundTo4dp(stepMin / rootFontSize);
      const maxRem = roundTo4dp(stepMax / rootFontSize);
      const interceptRem = roundTo4dp(interceptPx / rootFontSize);
      value = `clamp(${minRem}rem, calc(${slopeVw}vw + ${interceptRem}rem), ${maxRem}rem)`;
    } else {
      const interceptRnd = roundTo4dp(interceptPx);
      value = `clamp(${roundTo4dp(stepMin)}px, calc(${slopeVw}vw + ${interceptRnd}px), ${roundTo4dp(stepMax)}px)`;
    }
    return { step, value };
  });
}

function generateScaleVariables(
  groups: FrameworkScaleGroup[],
  prefs: Required<FrameworkPreferencesSettings>
): string {
  const lines: string[] = [];
  for (const group of groups) {
    for (const row of computeScaleStepValues(group, prefs)) {
      lines.push(`  --${group.namingConvention}-${row.step}: ${row.value};`);
    }
  }
  return lines.join('\n');
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function resolveFrameworkPreferences(
  prefs?: FrameworkPreferencesSettings
): Required<FrameworkPreferencesSettings> {
  return {
    rootFontSize: prefs?.rootFontSize ?? 10,
    minScreenWidth: prefs?.minScreenWidth ?? 320,
    maxScreenWidth: prefs?.maxScreenWidth ?? 1400,
    isRem: prefs?.isRem ?? true,
  };
}

export function generateFrameworkCss(settings: FrameworkSettings): string {
  const prefs = resolveFrameworkPreferences(settings.preferences);

  const colorVars = generateColorVariables(settings.colors ?? []);
  const typographyVars = settings.typography ? generateScaleVariables(settings.typography, prefs) : '';
  const spacingVars = settings.spacing ? generateScaleVariables(settings.spacing, prefs) : '';

  const allVars = [colorVars, typographyVars, spacingVars].filter(Boolean).join('\n');
  return `:root {\n${allVars}\n}`;
}

// ─── Atom Framework Preset ────────────────────────────────────────────────────

export const ATOM_FRAMEWORK_PRESET: FrameworkSettings = {
  colors: [
    { slug: 'primary',        value: '#2563EB', category: 'Brand',      shadeCount: 3, tintCount: 3, generateTransparent: true },
    { slug: 'secondary',      value: '#DC2626', category: 'Brand',      shadeCount: 3, tintCount: 3, generateTransparent: true },
    { slug: 'tertiary',       value: '#06B6D4', category: 'Brand',      shadeCount: 3, tintCount: 3, generateTransparent: true },
    { slug: 'bg-body',        value: '#FFFFFF', category: 'Background' },
    { slug: 'bg-surface',     value: '#F8F9FA', category: 'Background' },
    { slug: 'text-body',      value: '#374151', category: 'Text' },
    { slug: 'text-title',     value: '#111827', category: 'Text' },
    { slug: 'border-primary', value: '#E5E7EB', category: 'Base' },
    { slug: 'shadow-primary', value: '#000000', category: 'Base' },
    { slug: 'light',          value: '#F9FAFB', category: 'Neutral' },
    { slug: 'dark',           value: '#111827', category: 'Neutral' },
    { slug: 'success',        value: '#16A34A', category: 'Status' },
    { slug: 'error',          value: '#DC2626', category: 'Status' },
  ],
  typography: [
    {
      namingConvention: 'text',
      steps: 'xs,s,m,l,xl,2xl,3xl,4xl',
      baseScaleIndex: 2,
      mode: 'fluid',
      ratio: 4 / 3,
      minSize: 16,
      maxSize: 20,
    },
  ],
  spacing: [
    {
      namingConvention: 'space',
      steps: '4xs,3xs,2xs,xs,s,m,l,xl,2xl,3xl,4xl',
      baseScaleIndex: 5,
      mode: 'fluid',
      ratio: 4 / 3,
      minSize: 16,
      maxSize: 20,
    },
  ],
  preferences: {
    rootFontSize: 10,
    minScreenWidth: 320,
    maxScreenWidth: 1400,
    isRem: true,
  },
};
