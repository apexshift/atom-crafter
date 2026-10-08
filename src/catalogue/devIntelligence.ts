import { filesMissingCoverage } from './coverage.ts';
import { lintTsxColors, lintTokens, lintScalePx, lintWidgetTokens } from '../tokens/tokenLint.ts';
import { entryByPath } from './tree.ts';
import widgetUsageRaw from './widget-usage.json';
import type { Problem } from '../tokens/tokenLint.ts';

const rawTsxSources = import.meta.glob<string>('../**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const rawCssSources = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function toSrcPath(p: string): string {
  return p.replace(/^\.\.\//, 'src/');
}

// Coverage across all src/ tsx files.
// Called at render time so Vite's glob HMR re-executes this module and the
// banner reflects the current file state without a full page reload.
const allCoverageFiles = Object.entries(rawTsxSources).map(([p, source]) => ({
  name: toSrcPath(p),
  source,
}));
export const missingCoverageCount: number = filesMissingCoverage(allCoverageFiles).length;

// Reverse-lookup: entry name → src path without extension (e.g. 'src/ui/Button')
export function entryPathFor(entryName: string): string | undefined {
  for (const [path, entry] of entryByPath.entries()) {
    if (entry.name === entryName) return path;
  }
  return undefined;
}

export type UsageData = { importers: string[]; count: number };
// eslint-disable-next-line local/no-unvalidated-assertion
const usageData = widgetUsageRaw as Record<string, UsageData>;

export function getWidgetUsage(entryName: string): UsageData | null {
  const path = entryPathFor(entryName);
  if (!path) return null;
  return usageData[`${path}.tsx`] ?? usageData[`${path}.ts`] ?? null;
}

export type ConformanceResult = { pass: boolean; problems: Problem[] };

export function getWidgetConformance(entryName: string): ConformanceResult | null {
  const path = entryPathFor(entryName);
  if (!path) return null;

  const rel = path.slice('src/'.length);
  const tsxGlobPath = `../${rel}.tsx`;
  const cssGlobPath = `../${rel}.css`;

  const problems: Problem[] = [];

  const tsxSource = rawTsxSources[tsxGlobPath];
  if (tsxSource) {
    problems.push(...lintTsxColors(`${path}.tsx`, tsxSource));
  }

  const cssSource = rawCssSources[cssGlobPath];
  if (cssSource) {
    const fullCssPath = `${path}.css`;
    problems.push(...lintTokens(fullCssPath, cssSource));
    problems.push(...lintScalePx(fullCssPath, cssSource));
    problems.push(...lintWidgetTokens(fullCssPath, cssSource));
  }

  return { pass: problems.length === 0, problems };
}

export type PropInfo = {
  description: string;
  defaultValue: { value: string } | null;
  required: boolean;
  type: { name: string };
};

export async function getWidgetProps(entryName: string): Promise<Record<string, PropInfo>> {
  const path = entryPathFor(entryName);
  if (!path) return {};
  const fullPath = `${path}.tsx`;
  try {
    const mod = await import(`virtual:props/${fullPath}`);
    // eslint-disable-next-line local/no-unvalidated-assertion
    return (mod.default as Record<string, PropInfo>) ?? {};
  } catch {
    return {};
  }
}
