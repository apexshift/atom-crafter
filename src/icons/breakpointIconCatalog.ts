// The icon choices the breakpoint manager popover (#211) picks from — the
// `ui/` folder of the existing SVG icon catalog (#186), not a new icon set.
// `elements/` (tag glyphs) and `style-panel/*` (control-specific glyphs)
// don't suit a breakpoint's meaning, so the catalog is scoped to `ui/`.
//
// A breakpoint stores the *id* (the kebab-case filename), not the component —
// see the `icon` field on shared/breakpoints.ts's Breakpoint interface. This
// module is the one place that id resolves to a drawable icon, so an id an
// older project saved that no longer exists still renders something instead
// of throwing.

import type { ComponentType } from 'react';
import * as Icons from './index.ts';
import { DesktopIcon } from './index.ts';
import type { IconProps } from './wrapIcon.tsx';

type IconComponent = ComponentType<IconProps>;

/** Every icon id the picker offers, in the order the grid shows them. */
export const BREAKPOINT_ICON_IDS = [
  'desktop', 'tablet', 'mobile-landscape', 'phone', 'phone-call', 'canvas', 'layout',
  'component', 'element-component', 'layers', 'structure', 'page-panel',
  'arrow-down', 'braces', 'branch', 'calendar', 'check', 'chevron-down',
  'chevron-left', 'chevron-right', 'chevron-up', 'close', 'cms', 'code',
  'collapse-vertical', 'collection', 'comment', 'component-fill', 'component-plus',
  'component-properties', 'copy', 'corner', 'css-spinner', 'drag', 'droplet',
  'ease', 'error', 'expand-vertical', 'external', 'eyedropper', 'field-number',
  'field-switch', 'file', 'folder-default', 'folder-open', 'folder-plus', 'folder',
  'framework', 'gear', 'help-circle', 'hide', 'history', 'keyboard', 'mail',
  'maximize', 'merge', 'minus', 'more', 'panel-collapse', 'paragraph', 'pencil',
  'plus', 'pointer-events-none', 'preview', 'refresh', 'repeat', 'reset-label',
  'reset', 'restore-dock', 'save', 'search', 'show', 'space', 'sparkle', 'spinner',
  'switch', 'tag', 'terminal', 'text', 'trash', 'unsaved', 'upload-cloud', 'upload',
  'variable-text-size', 'variable', 'warning', 'asset-manager',
] as const;

export type BreakpointIconId = (typeof BREAKPOINT_ICON_IDS)[number];

function pascalCase(id: string): string {
  return id
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

const BY_ID = new Map<string, IconComponent>(
  // eslint-disable-next-line local/no-unvalidated-assertion
  BREAKPOINT_ICON_IDS.map((id) => [id, (Icons as unknown as Record<string, IconComponent>)[`${pascalCase(id)}Icon`]])
);

/** Breakpoint icon ids saved before the page-tree glyph was renamed. */
const LEGACY_BREAKPOINT_ICON_IDS: Record<string, BreakpointIconId> = {
  navigator: 'structure',
};

/** The component for a catalog id, or the default glyph for an id that isn't
 *  (or is no longer) in the catalog — never null, so a button always draws. */
export function breakpointIconComponent(id: string | undefined | null): IconComponent {
  const resolved = id ? (LEGACY_BREAKPOINT_ICON_IDS[id] ?? id) : id;
  return (resolved && BY_ID.get(resolved)) || DesktopIcon;
}

// The icon each *default* breakpoint id shipped with before this ticket
// added the `icon` field — see DEFAULT_BREAKPOINTS in shared/breakpoints.ts.
// A project's atomcrafter.breakpoints.json written before #211 has no `icon` key
// on its entries at all (electron/breakpoints.js only seeds defaults into a
// *missing* file, never backfills an existing one), so falling straight
// through to breakpointIconComponent(undefined) would draw the desktop
// glyph on every button. This keeps a pre-existing project's tablet/phone/
// etc. buttons showing the icon they always showed.
const DEFAULT_ICON_BY_BREAKPOINT_ID: Record<string, string> = {
  desktop: 'desktop',
  tablet: 'tablet',
  'mobile-landscape': 'mobile-landscape',
  'mobile-portrait': 'phone',
};

/** The catalog id a breakpoint effectively draws — its own `icon` if set,
 *  else the glyph its id shipped with by default. May be an id outside
 *  BREAKPOINT_ICON_IDS (a stale save); compare against it loosely. */
export function breakpointIconIdFor(bp: { id: string; icon?: string | null }): string | undefined {
  return bp.icon ?? DEFAULT_ICON_BY_BREAKPOINT_ID[bp.id];
}

/** The component for a breakpoint — its own `icon` if set, else the glyph
 *  its id shipped with by default, else the fallback glyph. */
export function breakpointIconComponentFor(bp: { id: string; icon?: string | null }): IconComponent {
  return breakpointIconComponent(breakpointIconIdFor(bp));
}
