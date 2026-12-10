# Design System: Three-Tier CSS Architecture

> Locked specification. This document is the single source of truth for CSS architecture decisions. Change it only by updating the underlying spec issue in the issue tracker (#236).

## Overview

The design system uses a three-tier cascade:

```
Primitive → Semantic → Component
```

**Primitive layer** (`electron-renderer/primitives/tokens/primitive.css`) — raw colour values. Named constants, never consumed by components directly. The entire primitive layer is colours; spacing, typography, and other non-colour tokens live at the semantic layer where they are defined once and never need theme variants.

**Semantic layer** (`electron-renderer/primitives/tokens/semantic.css`) — role-based design tokens. Colours are mapped from primitives to purpose (`--color-bg-surface`). Light/dark switching lives here and nowhere else: the `@media (prefers-color-scheme: light)` block overrides colour tokens only. All non-colour tokens (spacing, typography, radius, shadows, z-index) are defined here too — they are theme-invariant so they have no primitive counterparts.

**Component layer** (`electron-renderer/primitives/tokens/components/<group>.css`) — the public theme API. Each `--<component>-<property>` token points at a semantic token. Theme authors override component tokens only; they never touch primitives or semantic tokens directly.

**Widget rule** (`electron-renderer/primitives/ui/*.css`): a widget stylesheet references only its own component tokens — `--<widget>-*` tokens from the component layer. No semantic token, no primitive, no other widget's tokens. Enforced by the `widget-own-tokens` lint rule.

**Consumer rule** (all other component stylesheets — panels, shell, style panel): may reference semantic tokens (`--color-*`, `--space-*`, etc.) in addition to their own component tokens. Primitives are still off-limits outside `semantic.css`. Consumers can be tightened later by aliasing each semantic reference with a component token, with no visual change.

**Universal ban**: raw colour literals (hex, `rgb()`, `rgba()`) and raw spacing/font-size `px` values are banned everywhere except `primitive.css`. Enforced by the `no-raw-colors` and `no-raw-scale-px` lint rules (ratcheted — see `electron-renderer/primitives/tokens/README.md`).

---

## Primitive layer

**File:** `electron-renderer/primitives/tokens/primitive.css`

The primitive layer is colours only. It uses a sparse model: define values in use and add steps as components need them. There is no commitment to a fixed scale (no Tailwind-style 50–950 grid for every hue).

### Gray ramp

Named `gray`. A rationalised set of solid grays covering the full dark-to-light range used by dark- and light-mode surfaces.

| Token | Value |
|---|---|
| `--primitive-gray-50` | `#f5f5f5` |
| `--primitive-gray-100` | `#e0e0e0` |
| `--primitive-gray-200` | `#aaaaaa` |
| `--primitive-gray-300` | `#888888` |
| `--primitive-gray-400` | `#666666` |
| `--primitive-gray-500` | `#555555` |
| `--primitive-gray-700` | `#303030` |
| `--primitive-gray-800` | `#1a1a1a` |
| `--primitive-gray-900` | `#111111` |

Steps 600 and 850 are intentionally absent. Add a step only when a consuming semantic token needs a value that falls between existing entries.

### Alpha tokens

Alpha tokens represent translucency over dark or light surfaces. They are first-class primitives — never inline `rgba()` literals in semantic or component files.

**Alpha whites** (dark-surface overlays):

| Token | Value |
|---|---|
| `--primitive-white-05` | `rgba(255, 255, 255, 0.05)` |
| `--primitive-white-06` | `rgba(255, 255, 255, 0.06)` |
| `--primitive-white-08` | `rgba(255, 255, 255, 0.08)` |
| `--primitive-white-09` | `rgba(255, 255, 255, 0.09)` |
| `--primitive-white-14` | `rgba(255, 255, 255, 0.14)` |

**Alpha blacks** (light-surface overlays):

| Token | Value |
|---|---|
| `--primitive-black-04` | `rgba(0, 0, 0, 0.04)` |
| `--primitive-black-06` | `rgba(0, 0, 0, 0.06)` |
| `--primitive-black-08` | `rgba(0, 0, 0, 0.08)` |
| `--primitive-black-09` | `rgba(0, 0, 0, 0.09)` |
| `--primitive-black-14` | `rgba(0, 0, 0, 0.14)` |

The numeric suffix is the opacity percentage (integer, no leading zero). `white-06` = 6% white.

### Accent hues

Seven hues are named and reserved. Concrete hex values for each hue are deferred to the first implementation ticket that consumes it — no value is pre-declared without prototype validation.

| Hue | Status | First use |
|---|---|---|
| `blue` | Values defined | Interactive/CTA, selection highlight, focus rings |
| `red` | Values defined | Danger, destructive actions |
| `green` | Reserved | Success, component indicator |
| `amber` | Reserved | Warning |
| `purple` | Reserved | Collection pages, loop/map nodes |
| `fuchsia` | Reserved | Tag backgrounds |
| `orange` | Reserved | Provenance / embed properties |

**Blue** (prototype-validated in #238):

| Token | Value |
|---|---|
| `--primitive-blue-500` | `#0099ff` |
| `--primitive-blue-400` | `#24a8ff` |
| `--primitive-blue-16` | `rgba(0, 153, 255, 0.16)` |

**Red** (prototype-validated in #238):

| Token | Value |
|---|---|
| `--primitive-red-500` | `#ff453a` |

### Alpha accent variants

Alpha accent variants follow the same numeric suffix convention as alpha whites/blacks: `--primitive-blue-16` = 16% blue. Descriptive suffixes (`-soft`, `-wash`) are a semantic-layer concern, not primitive.

### Rules

- Components **never** reference `--primitive-*` tokens.
- A new primitive step is added only when no existing step covers the required value.
- Solid and alpha tokens for the same hue are separate namespaces: `--primitive-gray-*` vs `--primitive-white-*` / `--primitive-black-*`.

---

## Semantic layer

**File:** `electron-renderer/primitives/tokens/semantic.css`

The semantic layer maps primitives to purpose and is the sole source for all design tokens consumed by component stylesheets and by `electron-renderer/app/base.css`.

The canonical token file is `electron-renderer/primitives/tokens/semantic.css` (migration phase 2 is complete; `src/style-panel/tokens.css` is now empty).

### Colour tokens

Colour tokens follow `--color-{role}` naming. No `--color-black`, no `--color-gray-*` — names describe purpose, not value.

**Surfaces** — separation comes from tone, not strokes. Each step is a meaningful brightness shift; pick by role, not by lightness.

| Token | Role |
|---|---|
| `--color-bg-inset` | Recessed (deeper than page): inputs, fields, code blocks |
| `--color-bg-page` | App canvas — the base background |
| `--color-bg-surface` | Lifted one step: cards, buttons, tags |
| `--color-bg-surface-raised` | Lifted two steps: hover states, secondary surfaces |
| `--color-bg-surface-high` | Lifted three steps |
| `--color-bg-surface-overlay` | Top of stack: popovers, dropdowns (aliased to `raised`) |
| `--color-bg-hover` | Interactive hover wash |
| `--color-bg-active` | Interactive press wash |

**Surface context** — controls use these to lift one visible step above whatever surface they sit on, without hardcoding a colour. A container declares its surface by re-pointing these variables (via a `.u-surface-*` utility); the root declaration is the page surface.

| Token | Role |
|---|---|
| `--surface` | The container's own background (informational) |
| `--surface-control` | Raised control background (button, select) on this surface |
| `--surface-control-hover` | Raised control hover |
| `--surface-inset` | Recessed field background (input, slider track) |
| `--surface-inset-hover` | Recessed field hover |
| `--surface-overlay` | Popover/menu opened from this surface |

**Borders** — used sparingly. Default look has no border; reserve strokes for focus states, semantic accents, and explicit dividers.

| Token | Role |
|---|---|
| `--color-border-subtle` | Hairline dividers |
| `--color-border-default` | Standard dividers |
| `--color-border-strong` | Prominent separators |
| `--color-border-focus` | Focus outline on inputs and controls (aliases `--color-selection-bg`) |

**Text** — four emphasis levels.

| Token | Role |
|---|---|
| `--color-text-primary` | High-emphasis labels |
| `--color-text-secondary` | Dimmed labels, secondary information |
| `--color-text-tertiary` | Low-emphasis, decorative |
| `--color-text-disabled` | Disabled state |
| `--color-text-inverse` | Text on accent or inverted surfaces |

**Semantic status colours**

| Token | Role |
|---|---|
| `--color-accent` | Interactive CTA, primary action |
| `--color-accent-inverse` | Text on accent background |
| `--color-success` | Positive state |
| `--color-success-bg` | Success background tint |
| `--color-success-border` | Success border |
| `--color-danger` | Destructive / error state |
| `--color-danger-bg` | Danger background tint |
| `--color-danger-border` | Danger border |
| `--color-warning` | Caution state |
| `--color-warning-bg` | Warning background tint |
| `--color-warning-border` | Warning border |
| `--color-info` | Informational |
| `--color-info-bg` | Info background tint |
| `--color-info-border` | Info border |

**Selection and labelling**

| Token | Role |
|---|---|
| `--color-selection-bg` | Text selection highlight, focus rings |
| `--color-class-tag-bg` | CSS class tag background in class picker |
| `--color-tag-bg` | Generic tag (responsive breakpoint indicator) |
| `--color-component-tag` | Component indicator text |
| `--color-component-tag-bg` | Component indicator background |
| `--color-component-tag-bg-hover` | Component indicator hover |
| `--color-prop-orange` | Provenance / embed property label |
| `--color-prop-orange-bg` | Provenance background tint |
| `--color-prop-orange-bg-hover` | Provenance hover |

**Tokens to add during migration** — these are missing from the current `tokens.css` and are required by the component inventory. Add them in phase 2 before creating component token files.

| Token | Role | Current stand-in |
|---|---|---|
| `--color-collection` | Collection-route page labels in PagesPanel | `--collection-purple` (`#c4afff`) |
| `--color-loop-tag` | Loop/map node text in the navigator | Hardcoded `#c4afff` |
| `--color-loop-tag-bg` | Loop/map node selected background in the navigator | Hardcoded `rgba(146, 116, 255, 0.32)` |

These three map to `--primitive-purple-*` tokens, whose hex values are deferred to phase 2 implementation.

### Non-colour tokens

Non-colour tokens are theme-invariant — they appear only in the dark-mode `:root` block and are not repeated in the light override.

**Typography** — `--font-family-{sans|mono}`, `--font-size-{2xs|xs|sm|md|lg|xl|2xl|3xl|4xl}`, `--font-weight-{regular|medium|semibold|bold}`, `--line-height-{tight|normal|relaxed}`, `--letter-spacing-{tighter|tight|normal|wide|wider}`.

**Spacing** — `--space-{0–12}` on a 4 px base scale. Step positions: 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80 px.

**Border radius** — `--radius-{xs|sm|md|lg|xl|2xl|pill}` and `--radius-input` (aliases `--radius-md`; the canonical corner radius for all controls so they remain consistent).

**Border widths** — `--border-width-{thin|default|thick}`.

**Sizing** — `--size-control-{xs|sm|md|lg|xl}`, `--size-input` (aliases `--size-control-lg`; the canonical height for every text input, select, and slider), `--size-icon-{xs|sm|md|lg|xl}`, layout constants (`--size-sidebar`, `--size-content-max`, `--size-tooltip-reading`).

**Shadows** — `--shadow-{xs|sm|md|lg}` and `--shadow-focus`.

**Transitions** — `--transition-{fast|normal|slow}` and `--ui-anim` / `--ui-anim-duration` / `--ui-anim-ease`.

**Z-index layers** — `--z-{base|raised|overlay|modal|tooltip}`.

### Light/dark switching

The semantic layer's `:root` block establishes dark-mode values (the default). Light mode is a second `:root` block inside `@media (prefers-color-scheme: light)` that re-declares **colour tokens only**.

```css
/* electron-renderer/primitives/tokens/semantic.css */

:root {
  /* dark-mode defaults */
  --color-bg-page: var(--primitive-gray-900);
  /* … all colour tokens … */
  /* … all non-colour tokens (unchanged between themes) … */
}

@media (prefers-color-scheme: light) {
  :root {
    /* light-mode colour overrides — non-colour tokens are NOT repeated */
    --color-bg-page: var(--primitive-gray-100);
    /* … only --color-* tokens … */
  }
}
```

**Canvas/preview exclusion** — the renderer canvas and preview pane render user HTML in their own document context. The app-chrome media query does not apply to them. Canvas theming is out of scope for this system (see `docs/follow-ups.md`).

---

## Component layer

**File structure:** `electron-renderer/primitives/tokens/components/<group>.css`

Four files, one per product area:

| File | Components |
|---|---|
| `electron-renderer/primitives/tokens/components/shell.css` | PanelRail, GitChip, PageSwitcher |
| `electron-renderer/primitives/tokens/components/panels.css` | StructurePanel, PagesPanel, AssetsPanel, HistoryPanel, CmsPanel, ShortcutsPanel, WelcomeScreen, BreakpointManagerPopover |
| `electron-renderer/primitives/tokens/components/ui.css` | Dropdown, PopupSurface, ConfirmDialog, Code, MoreMenu, FluidBadge |
| `electron-renderer/primitives/tokens/components/style-panel.css` | ClassPicker, CodeEditor, EmbedEditor |

### Naming convention

`--<component>-<property>`

- `<component>` is a lower-case, hyphenated identifier (e.g. `rail`, `dropdown`, `modal`).
- `<property>` describes the CSS property and state/variant (e.g. `bg-hover`, `border-focus`, `color-danger`).
- Values must reference a semantic token — `var(--color-*)`, `var(--space-*)`, etc. Never `var(--primitive-*)` or a raw literal.

**Consumer note:** The restriction above applies to component token _declarations_ — i.e. what a token's value points at. Consumers (panels, shell, style-panel stylesheets) may also reference semantic tokens directly in their own rules in addition to their component tokens; only widget stylesheets (`electron-renderer/primitives/ui/*.css`) are limited exclusively to their own `--<widget>-*` component tokens. This is a deliberate, narrow relaxation recorded in issues #327 and #377.

### Comment convention (for docs generation)

Each token declaration is preceded by a `/* … */` block comment describing the token's purpose for theme authors. The comment appears on the line(s) immediately above the declaration; end-of-line comments on the same line as the declaration are not supported by the parser.

Multi-line block comments are collapsed to a single space-separated string in the generated manifest.

Section-heading comments (`/* ── Background ── */`) that appear without a declaration on the same line are captured as a `section` field and group the tokens that follow in the manifest and Markdown output.

### Full inventory

#### Shell / Navigation — `electron-renderer/primitives/tokens/components/shell.css`

| Token | Semantic reference | Role |
|---|---|---|
| `--rail-bg` | `var(--color-bg-page)` | PanelRail background |
| `--rail-border` | `var(--color-border-default)` | PanelRail border |
| `--rail-btn-color` | `var(--color-text-secondary)` | Rail button icon colour |
| `--rail-btn-bg-hover` | `var(--color-bg-hover)` | Rail button hover background |
| `--rail-btn-bg-active` | `var(--color-bg-active)` | Rail button active (selected) background |
| `--rail-divider-color` | `var(--color-border-default)` | Rail divider line |
| `--rail-btn-color-active` | `var(--color-text-primary)` | Rail button icon colour on hover and when on |
| `--git-chip-bg` | `var(--surface-control)` | GitChip container background |
| `--git-chip-color` | `var(--color-text-secondary)` | GitChip text |
| `--git-chip-dot-clean` | `var(--color-success)` | Clean-state dot colour |
| `--git-chip-dot-dirty` | `var(--color-warning)` | Dirty-state dot colour |
| `--git-dropdown-bg` | `var(--color-bg-surface-overlay)` | Git dropdown background |
| `--git-dropdown-border` | `var(--color-border-strong)` | Git dropdown border |
| `--page-switch-comp-bg` | `var(--color-component-tag-bg)` | Component-mode back button background |
| `--page-switch-comp-color` | `var(--color-component-tag)` | Component-mode back button text |
| `--page-menu-bg` | `var(--color-bg-surface-overlay)` | Page switcher dropdown background |
| `--page-menu-border` | `var(--color-border-strong)` | Page switcher dropdown border |

#### Content Panels — `electron-renderer/primitives/tokens/components/panels.css`

| Token | Semantic reference | Role |
|---|---|---|
| `--nav-node-color` | `var(--color-text-secondary)` | Navigator node default text |
| `--nav-node-bg-selected` | `var(--color-selection-bg)` at 16% | Navigator node selected background |
| `--nav-node-color-component` | `var(--color-component-tag)` | Component node text |
| `--nav-node-bg-component-selected` | `var(--color-component-tag-bg)` | Component node selected background |
| `--nav-node-color-map` | `var(--color-loop-tag)` | Loop/map node text (⚠ add `--color-loop-tag` to semantic layer) |
| `--nav-node-bg-map-selected` | `var(--color-loop-tag-bg)` | Loop/map node selected background (⚠ add `--color-loop-tag-bg`) |
| `--ctx-menu-item-bg-hover` | `var(--color-selection-bg)` | Context menu item hover |
| `--list-item-bg-hover` | `var(--color-bg-hover)` | List item hover |
| `--list-item-bg-active` | `var(--color-selection-bg)` at 16% | List item active state |
| `--list-item-collection-color` | `var(--color-collection)` | Collection page item colour (⚠ add `--color-collection`) |
| `--asset-folder-bg-drop` | `var(--color-selection-bg)` at 16% | Asset folder drop-target highlight |
| `--asset-tile-menu-bg` | semi-transparent surface scrim | Asset tile action menu background |
| `--asset-tile-menu-border` | `var(--color-border-default)` | Asset tile action menu border |
| `--history-dot-color` | `var(--color-text-tertiary)` | History timeline dot |
| `--history-commit-bg-preview` | `var(--color-selection-bg)` at 16% | History commit preview highlight |
| `--file-status-added-color` | `var(--color-success)` | Git file status: added |
| `--file-status-deleted-color` | `var(--color-danger)` | Git file status: deleted |
| `--file-status-unmerged-color` | `var(--color-warning)` | Git file status: unmerged |
| `--cms-collection-color-error` | `var(--color-danger)` | CMS collection broken-state colour |
| `--shortcuts-panel-bg` | `var(--color-bg-surface-overlay)` | Shortcuts panel background |
| `--shortcuts-group-sticky-bg` | `var(--color-bg-surface-overlay)` | Shortcuts group sticky header background |
| `--welcome-bg` | `var(--color-bg-inset)` | Welcome screen background |
| `--welcome-cta-bg` | `var(--color-accent)` | Welcome CTA button background |
| `--welcome-cta-color` | `var(--color-accent-inverse)` | Welcome CTA button text |
| `--recent-thumb-bg` | `var(--color-bg-page)` | Recent project thumbnail background |
| `--bp-manager-bg` | `var(--color-bg-surface-overlay)` | Breakpoint manager popover background |
| `--bp-icon-btn-bg` | `var(--surface-control)` | Breakpoint icon button background |
| `--bp-action-danger-color` | `var(--color-danger)` | Breakpoint delete action colour |

#### UI Primitives — `electron-renderer/primitives/tokens/components/ui.css`

| Token | Semantic reference | Role |
|---|---|---|
| `--dropdown-trigger-bg` | `var(--surface-control)` | Dropdown trigger background |
| `--dropdown-trigger-bg-hover` | `var(--color-bg-hover)` | Dropdown trigger hover |
| `--dropdown-trigger-border-focus` | `var(--color-border-focus)` | Dropdown trigger focus border |
| `--dropdown-option-color` | `var(--color-text-primary)` | Dropdown option text |
| `--dropdown-option-bg-hover` | `var(--color-selection-bg)` | Dropdown option hover background |
| `--popup-surface-bg` | `var(--color-bg-surface-overlay)` | Popup panel background |
| `--popup-surface-border-color` | `var(--color-border-strong)` | Popup panel border |
| `--popup-surface-border-width` | `1px` | Popup panel border width |
| `--popup-surface-radius` | `var(--radius-sm)` | Popup panel corner radius |
| `--popup-surface-padding` | `var(--space-2)` | Popup panel inner padding |
| `--popup-surface-z` | `400` | Popup panel stacking order |
| `--modal-bg` | `var(--color-bg-surface-overlay)` | Modal dialog background |
| `--modal-border` | `var(--color-border-strong)` | Modal dialog border |
| `--confirm-danger-bg` | `var(--color-danger)` | Confirm dialog danger button background |
| `--code-tooltip-bg` | `var(--color-bg-surface-overlay)` | Code editor tooltip background |
| `--code-search-match-bg` | `var(--color-selection-bg)` at 22% | Code editor search match highlight |
| `--code-search-selected-outline` | `var(--color-warning)` | Code editor selected match outline |
| `--more-menu-bg` | `var(--color-bg-surface-overlay)` | More-menu popup background |
| `--more-menu-item-bg-danger` | `var(--color-danger-bg)` | More-menu danger item hover background |
| `--more-menu-item-color-danger` | `var(--color-danger)` | More-menu danger item text |
| `--fluid-badge-error-color` | `var(--color-danger)` | FluidBadge error state |
| `--fluid-badge-warning-color` | `var(--color-warning)` | FluidBadge warning state |

#### Style Panel — `electron-renderer/primitives/tokens/components/style-panel.css`

| Token | Semantic reference | Role |
|---|---|---|
| `--class-picker-tag-bg` | `var(--color-class-tag-bg)` | CSS class tag background |
| `--class-picker-tag-bg-tag` | `var(--color-tag-bg)` | Generic tag background |
| `--class-picker-tag-bg-attr` | `var(--color-bg-surface-raised)` | Attribute tag background |
| `--code-editor-bg` | `var(--color-bg-surface)` | Code editor background |
| `--code-editor-focus-ring` | `var(--color-border-focus)` | Code editor focused box-shadow |
| `--embed-save-saved-color` | `var(--color-success)` | Embed editor saved indicator |
| `--embed-save-error-color` | `var(--color-danger)` | Embed editor error indicator |
| `--embed-pending-bg` | `var(--color-warning-bg)` | Embed pending note background |
| `--embed-pending-color` | `var(--color-warning)` | Embed pending note text |

---

## `electron-renderer/app/base.css`

`electron-renderer/app/base.css` holds browser-reset rules and global element defaults currently in `styles.css`. These are not design tokens — they are unstyled baseline rules applied before any component styles.

**Lives in `base.css`:**
- `* { box-sizing: border-box; margin: 0; padding: 0; }`
- `html, body, #root { height: 100%; }`
- `body` — font-family, font-size, background, color, overflow, user-select, -webkit-font-smoothing, referencing semantic tokens
- `button` — the global reset: font, size, weight, colour, background, border, radius, cursor, transition, flex layout; variants `.primary`, `.ghost`, `.danger` and their hover/disabled states
- `input, select, textarea` — the global field reset: font, colour, background, border, padding, outline, transition; focus state

**Does not live in `base.css`:**
- Design tokens of any tier (those belong in the three token files)
- Component-specific overrides (those belong in component stylesheets)
- The old `styles.css` `:root` block (retired in migration phase 4)

---

## Theme API

The component layer is the public theming surface. A theme author overrides `--<component>-<property>` tokens to restyle components without touching the semantic or primitive layers.

### Documentation generation

**Command:** `pnpm tokens:docs`

**Script:** `scripts/tokens-docs.mjs`

**Outputs:**

| File | Purpose |
|---|---|
| `docs/theme-api/tokens.json` | Machine-readable manifest: token name, default value, description, section, line number, group. Version and generation date pulled from `package.json`. |
| `docs/theme-api/<group>.md` | Markdown table per component group for theme authors. Auto-generated — do not edit by hand. |
| `docs/theme-api/README.md` | Index linking each group file. Auto-generated. |

**No new dependencies required.** Uses `postcss` and `postcss-value-parser` (both already in `dependencies`) to walk the CSS AST. No Vite plugin, no pre-commit hook — run explicitly after modifying a component token file.

**`docs/theme-api/` is git-tracked.** Checked in for GitHub browsing; regenerate and commit alongside any token change.

### Versioning and stability

Component tokens follow semver from `1.0.0`:
- **Breaking change** — removing or renaming a token
- **Minor** — adding a new token
- **Patch** — changing a default value

Pre-`1.0.0`: all changes are pre-release; no stability guarantee.

---

## Migration path

Four phases, each a discrete implementation unit and separate ticket.

### Phase 1 — Extract `electron-renderer/app/base.css`

Move the non-token rules from `styles.css` to `electron-renderer/app/base.css`:
- `*` reset
- `html, body, #root` height
- `body` typography defaults
- `button`, `input`, `select`, `textarea` element resets

Leave the `:root` token block in `styles.css` untouched in this phase.

### Phase 2 — Lay the primitive and semantic layers

1. Create `electron-renderer/primitives/tokens/primitive.css` with the initial colour palette (grays, alpha whites/blacks, blue, red). ✓ Complete.
2. Move `src/style-panel/tokens.css` to `electron-renderer/primitives/tokens/semantic.css`. ✓ Complete (`src/style-panel/tokens.css` is now empty; `electron-renderer/primitives/tokens/semantic.css` is the canonical file).
3. Wire each `--color-*` token in `semantic.css` to its primitive. ✓ Complete.
4. Add the three missing semantic tokens: `--color-collection`, `--color-loop-tag`, `--color-loop-tag-bg`. ✓ Complete.
5. Add the `@media (prefers-color-scheme: light)` override block to `semantic.css`. ✓ Complete.
6. Update all import paths that referenced `src/style-panel/tokens.css`. ✓ Complete.

### Phase 3 — Create component token groups

For each group in this order (style-panel first — already largely on semantic tokens, fewest changes):

1. Create `electron-renderer/primitives/tokens/components/<group>.css` using the inventory in this spec.
2. Add the `/* … */` block comment above each token declaration.
3. Update each component's stylesheet to reference only `--<component>-*` tokens — no semantic or primitive token references below the component token block.

Order: style-panel → shell → panels → ui.

### Phase 4 — Retire the `styles.css` `:root` block

Once all components reference only component tokens and no stylesheet references the old layer names (`--bg*`, `--text*`, `--border:`, `--accent*`, `--green`, `--red`, `--amber`, `--collection-purple`):

1. Delete the `:root` block from `styles.css`.
2. Grep for any remaining references to retired names; resolve any stragglers.
3. Run `pnpm tokens:docs` to generate the initial theme API documentation and commit the output.

---

## Light/dark

**Where the media query lives:** `electron-renderer/primitives/tokens/semantic.css` — and nowhere else.

**Which tokens it overrides:** colour tokens only. The `@media (prefers-color-scheme: light)` block inside a second `:root` rule re-declares every `--color-*` token with its light-mode value. Non-colour tokens are not repeated — they are identical between themes.

**Canvas/preview exclusion:** the renderer canvas and preview pane render user HTML in their own document context. The app-chrome media query does not reach them. Canvas theming is a separate document-context concern and is out of scope for this system (see `docs/follow-ups.md`).
