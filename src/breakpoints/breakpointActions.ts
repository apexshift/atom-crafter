// Engine-backed breakpoint actions (#214): pure transforms over style-model
// CSS (and Astro files that embed it), plus the multi-file impact counter the
// delete confirmation quotes. The popover / App wire these to IPC + undo;
// nothing here touches the filesystem.

import postcss from 'postcss';
import {
  applyModelToRoot,
  clearBreakpointFromModel,
  countModelRulesForBreakpoint,
  readModelFromRoot,
  recompileModelInRoot,
  type StyleModel,
} from '../style-panel/lib/style-model';
import { extractStyleRegions, parseRegion, renderEmbed, splitEmbed } from '../style-panel/lib/css';
import type { BreakpointId } from '../style-panel/lib/types';

const MODEL_MARKER = 'atomcrafter:model';

export type BreakpointAction =
  | { type: 'recompile' } // base flip / pause: media params already updated on BREAKPOINTS
  | { type: 'recompileWithModel'; model: StyleModel } // base flip: model read under the OLD base
  | { type: 'strip'; breakpointId: BreakpointId };

/** True when `css` holds a compiled model block the engine owns. */
export function cssHasStyleModel(css: string): boolean {
  return css.includes(`/* ${MODEL_MARKER} */`) || css.includes(MODEL_MARKER);
}

/** Apply an action to one CSS region. Returns null when the region has no model
 *  (or the action changes nothing). */
export function transformModelCss(css: string, action: BreakpointAction): string | null {
  if (!cssHasStyleModel(css)) return null;
  let root;
  try {
    root = postcss.parse(css);
  } catch {
    return null;
  }
  if (action.type === 'strip') {
    stripAndApply(root, action.breakpointId);
  } else if (action.type === 'recompileWithModel') {
    applyModelToRoot(root, action.model);
  } else {
    recompileModelInRoot(root);
  }
  const next = root.toString();
  return next === css ? null : next;
}

function stripAndApply(root: postcss.Root, breakpointId: BreakpointId): void {
  const model = readModelFromRoot(root);
  clearBreakpointFromModel(model, breakpointId);
  applyModelToRoot(root, model);
}

/** How many model rules a CSS region holds for `breakpointId`. */
export function countRulesInCss(css: string, breakpointId: BreakpointId): number {
  if (!cssHasStyleModel(css)) return 0;
  try {
    return countModelRulesForBreakpoint(readModelFromRoot(postcss.parse(css)), breakpointId);
  } catch {
    return 0;
  }
}

/** Read the model from CSS under the *current* BREAKPOINTS binding — call
 *  before flipping base so root-level rules keep their old base id. */
export function readModelFromCss(css: string): StyleModel | null {
  if (!cssHasStyleModel(css)) return null;
  try {
    return readModelFromRoot(postcss.parse(css));
  } catch {
    return null;
  }
}

/**
 * Transform a whole file. Plain CSS is one region; Astro files rewrite every
 * `<style>` region that carries a model and splice them back. Returns null
 * when nothing changed.
 *
 * For base-flip on Astro files, use `transformAstroWithModels` instead — each
 * region needs the model that was read under the *old* base.
 */
export function transformFileText(
  text: string,
  kind: 'css' | 'astro',
  action: Exclude<BreakpointAction, { type: 'recompileWithModel' }>,
): string | null {
  if (kind === 'css') return transformModelCss(text, action);
  if (!cssHasStyleModel(text)) return null;
  const { segments, regions } = splitEmbed(text);
  let changed = false;
  for (const region of regions) {
    parseRegion(region);
    if (!region.root || !cssHasStyleModel(region.css)) continue;
    const before = region.root.toString();
    if (action.type === 'strip') {
      stripAndApply(region.root, action.breakpointId);
    } else {
      recompileModelInRoot(region.root);
    }
    if (region.root.toString() !== before) changed = true;
  }
  if (!changed) return null;
  return renderEmbed(segments, regions);
}

/** Astro base-flip path: each style region keeps its own model, read before
 *  BREAKPOINTS changed. */
export function transformAstroWithModels(
  text: string,
  modelsByRegion: Array<StyleModel | null>,
): string | null {
  if (!cssHasStyleModel(text)) return null;
  const { segments, regions } = splitEmbed(text);
  let changed = false;
  regions.forEach((region, i) => {
    parseRegion(region);
    if (!region.root) return;
    const model = modelsByRegion[i];
    if (!model) return;
    const before = region.root.toString();
    applyModelToRoot(region.root, model);
    if (region.root.toString() !== before) changed = true;
  });
  if (!changed) return null;
  return renderEmbed(segments, regions);
}

/** Read per-region models from an Astro file (null where a region has none). */
export function readAstroModels(text: string): Array<StyleModel | null> {
  return extractStyleRegions(text).map((region) => {
    parseRegion(region);
    if (!region.root || !cssHasStyleModel(region.css)) return null;
    return readModelFromRoot(region.root);
  });
}

/** Count model rules for `breakpointId` across every style region in a file. */
export function countRulesInFile(text: string, kind: 'css' | 'astro', breakpointId: BreakpointId): number {
  if (kind === 'css') return countRulesInCss(text, breakpointId);
  return extractStyleRegions(text).reduce((sum, region) => sum + countRulesInCss(region.css, breakpointId), 0);
}

export type FileImpact = { path: string; rules: number };

/** Aggregate delete-confirmation scope: total rules + files that carry any. */
export function summarizeDeleteImpact(impacts: FileImpact[]): { rules: number; files: number } {
  const withRules = impacts.filter((i) => i.rules > 0);
  return {
    rules: withRules.reduce((sum, i) => sum + i.rules, 0),
    files: withRules.length,
  };
}
