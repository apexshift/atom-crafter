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
  ratio?: number;              // modular scale ratio (fluid mode)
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

    const hsl = parseColorToHsl(token.value);
    if (!hsl) continue;
    const [h, s, l] = hsl;

    if (token.shadeCount) {
      const count = Math.min(token.shadeCount, 12);
      for (let i = 1; i <= count; i++) {
        const newL = Math.max(0, l - (l / (count + 1)) * i);
        lines.push(`  --${slug}-d-${i}: ${hslVar(h, s, newL)};`);
      }
    }

    if (token.tintCount) {
      const count = Math.min(token.tintCount, 12);
      for (let i = 1; i <= count; i++) {
        const newL = Math.min(100, l + ((100 - l) / (count + 1)) * i);
        lines.push(`  --${slug}-l-${i}: ${hslVar(h, s, newL)};`);
      }
    }

    if (token.generateTransparent) {
      for (let step = 1; step <= 9; step++) {
        lines.push(`  --${slug}-${step * 10}: ${hslVar(h, s, l, step / 10)};`);
      }
    }
  }

  return lines.join('\n');
}

// ─── Scale variable generation ────────────────────────────────────────────────

function roundTo4dp(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function generateScaleVariables(
  groups: FrameworkScaleGroup[],
  prefs: Required<FrameworkPreferencesSettings>
): string {
  const lines: string[] = [];
  const { rootFontSize, minScreenWidth, maxScreenWidth, isRem } = prefs;

  for (const group of groups) {
    const steps = group.steps.split(',').map((s) => s.trim()).filter(Boolean);
    const { namingConvention, baseScaleIndex, mode, ratio = 1.333, minSize = 16, maxSize = 20, manualSizes = [] } = group;
    const vpRange = maxScreenWidth - minScreenWidth;

    for (let i = 0; i < steps.length; i++) {
      let stepMin: number;
      let stepMax: number;

      if (mode === 'manual' && manualSizes[i]) {
        stepMin = manualSizes[i].min;
        stepMax = manualSizes[i].max;
      } else {
        const pow = i - baseScaleIndex;
        stepMin = minSize * Math.pow(ratio, pow);
        stepMax = maxSize * Math.pow(ratio, pow);
      }

      const slope = (stepMax - stepMin) / vpRange;
      const interceptPx = stepMin - slope * minScreenWidth;
      const slopeVw = roundTo4dp(slope * 100);
      const varName = `${namingConvention}-${steps[i]}`;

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

      lines.push(`  --${varName}: ${value};`);
    }
  }

  return lines.join('\n');
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function generateFrameworkCss(settings: FrameworkSettings): string {
  const prefs: Required<FrameworkPreferencesSettings> = {
    rootFontSize: settings.preferences?.rootFontSize ?? 10,
    minScreenWidth: settings.preferences?.minScreenWidth ?? 320,
    maxScreenWidth: settings.preferences?.maxScreenWidth ?? 1400,
    isRem: settings.preferences?.isRem ?? true,
  };

  const colorVars = generateColorVariables(settings.colors ?? []);
  const typographyVars = settings.typography ? generateScaleVariables(settings.typography, prefs) : '';
  const spacingVars = settings.spacing ? generateScaleVariables(settings.spacing, prefs) : '';

  const allVars = [colorVars, typographyVars, spacingVars].filter(Boolean).join('\n');
  return `:root {\n${allVars}\n}`;
}

// ─── Core Framework Preset ────────────────────────────────────────────────────

export const CORE_FRAMEWORK_PRESET: FrameworkSettings = {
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
