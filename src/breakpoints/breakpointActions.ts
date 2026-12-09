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
} from '../features/style-panel/lib/style-model';
import type { BreakpointDef } from '../features/style-panel/lib/native-styles';
import { extractStyleRegions, parseRegion, renderEmbed, splitEmbed } from '../features/style-panel/lib/css';
import type { BreakpointId } from '../features/style-panel/lib/types';

const MODEL_MARKER = 'atomcrafter:model';

export type BreakpointAction =
  | { type: 'recompile' } // base flip / pause: media params already updated on the passed defs
  | { type: 'recompileWithModel'; model: StyleModel } // base flip: model read under the OLD base
  | { type: 'strip'; breakpointId: BreakpointId };

/** True when `css` holds a compiled model block the engine owns. */
export function cssHasStyleModel(css: string): boolean {
  return css.includes(`/* ${MODEL_MARKER} */`) || css.includes(MODEL_MARKER);
}

/** Apply an action to one CSS region. Returns null when the region has no model
 *  (or the action changes nothing). */
export function transformModelCss(
  css: string,
  action: BreakpointAction,
  defs: readonly BreakpointDef[],
): string | null {
  if (!cssHasStyleModel(css)) return null;
  let root;
  try {
    root = postcss.parse(css);
  } catch {
    return null;
  }
  if (action.type === 'strip') {
    stripAndApply(root, action.breakpointId, defs);
  } else if (action.type === 'recompileWithModel') {
    applyModelToRoot(root, action.model, defs);
  } else {
    recompileModelInRoot(root, defs);
  }
  const next = root.toString();
  return next === css ? null : next;
}

function stripAndApply(root: postcss.Root, breakpointId: BreakpointId, defs: readonly BreakpointDef[]): void {
  const model = readModelFromRoot(root, defs);
  clearBreakpointFromModel(model, breakpointId);
  applyModelToRoot(root, model, defs);
}

/** How many model rules a CSS region holds for `breakpointId`. */
export function countRulesInCss(
  css: string,
  breakpointId: BreakpointId,
  defs: readonly BreakpointDef[],
): number {
  if (!cssHasStyleModel(css)) return 0;
  try {
    return countModelRulesForBreakpoint(readModelFromRoot(postcss.parse(css), defs), breakpointId);
  } catch {
    return 0;
  }
}

/** Read the model from CSS under the given defs — call before flipping base so
 *  root-level rules keep their old base id. */
export function readModelFromCss(css: string, defs: readonly BreakpointDef[]): StyleModel | null {
  if (!cssHasStyleModel(css)) return null;
  try {
    return readModelFromRoot(postcss.parse(css), defs);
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
  defs: readonly BreakpointDef[],
): string | null {
  if (kind === 'css') return transformModelCss(text, action, defs);
  if (!cssHasStyleModel(text)) return null;
  const { segments, regions } = splitEmbed(text);
  let changed = false;
  for (const region of regions) {
    parseRegion(region);
    if (!region.root || !cssHasStyleModel(region.css)) continue;
    const before = region.root.toString();
    if (action.type === 'strip') {
      stripAndApply(region.root, action.breakpointId, defs);
    } else {
      recompileModelInRoot(region.root, defs);
    }
    if (region.root.toString() !== before) changed = true;
  }
  if (!changed) return null;
  return renderEmbed(segments, regions);
}

/** Astro base-flip path: each style region keeps its own model, read before
 *  the breakpoint list changed. */
export function transformAstroWithModels(
  text: string,
  modelsByRegion: Array<StyleModel | null>,
  defs: readonly BreakpointDef[],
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
    applyModelToRoot(region.root, model, defs);
    if (region.root.toString() !== before) changed = true;
  });
  if (!changed) return null;
  return renderEmbed(segments, regions);
}

/** Read per-region models from an Astro file (null where a region has none). */
export function readAstroModels(text: string, defs: readonly BreakpointDef[]): Array<StyleModel | null> {
  return extractStyleRegions(text).map((region) => {
    parseRegion(region);
    if (!region.root || !cssHasStyleModel(region.css)) return null;
    return readModelFromRoot(region.root, defs);
  });
}

/** Count model rules for `breakpointId` across every style region in a file. */
export function countRulesInFile(
  text: string,
  kind: 'css' | 'astro',
  breakpointId: BreakpointId,
  defs: readonly BreakpointDef[],
): number {
  if (kind === 'css') return countRulesInCss(text, breakpointId, defs);
  return extractStyleRegions(text).reduce(
    (sum, region) => sum + countRulesInCss(region.css, breakpointId, defs),
    0,
  );
}

export type FileImpact = { path: string; rules: number };

/** Aggregate delete-confirmation scope: total rules + files that carry any. */
export function summarizeDeleteImpact(impacts: FileImpact[]): { rules: number; files: number } {
  const rules = impacts.reduce((sum, f) => sum + f.rules, 0);
  const files = impacts.filter((f) => f.rules > 0).length;
  return { rules, files };
}
