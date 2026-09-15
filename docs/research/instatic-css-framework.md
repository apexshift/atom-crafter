# Instatic — CSS Framework System (CoreFramework) Research

**Source repo:** https://github.com/corebunch/instatic  
**Researched:** 2026-09-15  
**Primary sources:** repo source files fetched directly from GitHub raw content  
**Framework file tree:** https://github.com/CoreBunch/Instatic/tree/main/src/core/framework  
**Updated:** 2026-09-15 (confirmed against actual source files)

---

## What Instatic Is

Instatic is a self-hosted visual CMS and page builder that outputs clean static HTML/CSS. Built on Bun + TypeScript + SQLite/Postgres, it is positioned as a Webflow/Framer/WordPress alternative. Pages publish as plain HTML files with no framework runtime, no hydration step, no editor machinery left in the output. The admin UI is a canvas editor with breakpoint frames, drag-and-drop modules, visual components, loops, templates, forms, and an AI agent.

The project is made by the same team as **Core Framework** and **Motion.page** (tools widely used in the WordPress/Oxygen/Bricks world). Core Framework is explicitly built into Instatic as a first-class system, not a plugin.

---

## Yes — Core Framework Is Built In

Instatic has a dedicated, fully-implemented CSS framework engine modelled on [Core Framework](https://coreframework.com). The README describes it as "the design-token engine thousands of WordPress pros already use every day, and here it's a core system, not a plugin you install and pray over."

The implementation lives entirely under `src/core/framework/` and `src/core/framework-schema/`.

---

## Architecture Overview

The framework system has five distinct layers:

```
┌─────────────────────────────────────────────────────────┐
│ 1. Schema layer      src/core/framework-schema/         │
│    TypeBox schemas + derived TS types (pure leaf)       │
├─────────────────────────────────────────────────────────┤
│ 2. Engine layer      src/core/framework/                │
│    Color, typography, spacing math + CSS generators     │
├─────────────────────────────────────────────────────────┤
│ 3. Publisher layer   src/core/publisher/frameworkCss.ts │
│    Assembles framework.css for a published site         │
├─────────────────────────────────────────────────────────┤
│ 4. Editor store      src/admin/.../store/slices/site/   │
│    framework/                                           │
│    Redux-style slices driving live canvas preview       │
├─────────────────────────────────────────────────────────┤
│ 5. UI panels         src/admin/.../panels/FrameworkPanel│
│                      + FrameworkScalePanel              │
│    React UI for editing tokens in the admin             │
└─────────────────────────────────────────────────────────┘
```

---

## 1. Schema Layer — `src/core/framework-schema/schemas.ts`

All data contracts are defined once as TypeBox schemas; TypeScript types are derived via `Static<typeof Schema>`. There are no parallel TS interfaces — the schema IS the contract.

### Top-level type: `FrameworkSettings`

Stored at `site.settings.framework` (optional; absent = framework disabled).

```ts
FrameworkSettings {
  colors:      FrameworkColorSettings       // required
  typography?: FrameworkTypographySettings
  spacing?:    FrameworkSpacingSettings
  preferences?: FrameworkPreferencesSettings
}
```

### Colors — `FrameworkColorSettings`

An array of `FrameworkColorToken` objects. Each token has:

- `slug` — CSS variable name root (e.g. `"primary"` → `--primary`)
- `lightValue` / `darkValue` — authored color in any CSS color syntax (hex, hsl, rgb, or verbatim for oklch/named)
- `darkModeEnabled` — whether to emit a dark theme override
- `generateUtilities` — per-utility flags: `{ text, background, border, fill }`
- `generateTransparent` — emit 10 transparent steps (`--primary-10` … `--primary-90`)
- `generateShades` — emit up to 12 shade variants (`--primary-d-1` … `--primary-d-N`)
- `generateTints` — emit up to 12 tint variants (`--primary-l-1` … `--primary-l-N`)
- `category` — grouping label (e.g. "Brand", "Background", "Text")
- `order` — sort order

### Typography and Spacing — shared scale group shape

Both families share a nearly identical schema (`FrameworkTypographyGroup` / `FrameworkSpacingGroup`):

- `namingConvention` — CSS variable prefix (e.g. `"text"` → `--text-xs`, `--text-m`, …)
- `steps` — comma-separated step labels (default typography: `"xs,s,m,l,xl,2xl,3xl,4xl"`)
- `baseScaleIndex` — which step equals the base size
- `mode` — `"fluid"` (auto math) or `"fluid_manual"` (hand-authored min/max per step)
- `min` / `max` — breakpoint config: base size (px) + scale ratio
- `manualSizes` — manual mode entries with explicit `min` and `max` px values

Class generators (the "Class Generator" UI) define which CSS classes to emit per step:

```ts
FrameworkTypographyClassGenerator {
  name:     string       // e.g. "text-*" or "font-size-{step}"
  property: string[]     // CSS properties, e.g. ["font-size"]
  tabId:    string       // which scale group this targets
}
```

Default typography class generators include `.text-*` (font-size). Default spacing class generators include `padding-*`, `padding-top-*`, `padding-bottom-*`, `padding-left-*`, `padding-right-*`, `padding-horizontal-*`, `padding-vertical-*`, `margin-*`, `margin-*` variants, and `gap-*`.

### Preferences — `FrameworkPreferencesSettings`

```ts
{
  rootFontSize: 10,           // px→rem divisor (Core Framework default: 10)
  minScreenWidth: 320,        // lower clamp anchor (px)
  maxScreenWidth: 1400,       // upper clamp anchor (px)
  isRem: true,                // emit clamp() in rem (not px)
  treeShakeGeneratedFrameworkUtilities: true
}
```

---

## 2. Engine Layer — `src/core/framework/`

### Color generation (`colors.ts`)

The engine parses each token's `lightValue` into HSL channels (supporting hex, rgb/rgba, hsl/hsla — other formats like oklch pass through verbatim for the base variable but skip derived variants).

For each token it computes:

- **Base variable** — `--<slug>: <value>`
- **Transparent steps** — `--<slug>-10` … `--<slug>-90` (10% to 90% alpha)
- **Shades** — `--<slug>-d-1` … `--<slug>-d-N` (lightness shifted toward black)
- **Tints** — `--<slug>-l-1` … `--<slug>-l-N` (lightness shifted toward white)

Dark mode support emits an additional set of variables under a multi-selector theme scope:

```css
:root.theme-alt,
:root.theme-default .theme-inverted,
:root.theme-default .theme-always-alt,
:root.theme-alt .theme-inverted .theme-always-alt {
  --primary: hsla(...); /* dark value */
}
```

Utility classes per color token follow the pattern:

| Utility type | Class name pattern | CSS property |
|---|---|---|
| `text` | `.text-<slug>` | `color` |
| `background` | `.bg-<slug>` | `background-color` |
| `border` | `.border-<slug>` | `border-color` |
| `fill` | `.fill-<slug>` | `fill` |

Variant utility classes use the variant suffix: `.bg-primary-d-1`, `.text-primary-l-2`, `.bg-primary-50`, etc.

All generated class IDs follow the pattern `framework:color:<tokenId>:<variantId>:<utility>`. Classes carry a `locked: true` metadata flag and `tags: ['framework', 'utility', 'color']`.

Slug collision is resolved per-generation: two tokens whose slugs normalize to the same string get `-2`, `-3`, … suffixes in generation order.

### Fluid scale math (`scale.ts`)

The fluid scale math is explicitly ported verbatim from the Core Framework source so output is byte-identical for the same inputs. The engine computes `clamp(min, calc(slopeVw + intercept), max)` values.

The `computeFluidScale` function produces a per-step array of `{ min, max, preferred }` records based on:

- a modular scale ratio (e.g. `1.333` = Perfect Fourth)
- a base size at a given breakpoint
- min and max screen widths as clamp anchors

Available scale ratios span Minor Second (1.067) through Perfect Octave (2.0) plus the named musical intervals in between.

Variable names follow the convention `--<namingConvention>-<step>` or, if the naming convention contains `{step}`, it is substituted in place.

### Scale module factory (`scaleModule.ts`)

Typography and spacing are "thin adapters" over a shared `createFrameworkScaleModule` factory. The factory eliminates the duplication between the two families — sorting groups, parsing step labels, running fluid math, expanding class name patterns — while each adapter supplies its family-specific field extractors and CSS property map.

### Typography (`typography.ts`) and Spacing (`spacing.ts`)

Both modules use `createFrameworkScaleModule`. Output shape for both:

```css
:root {
  --text-xs: clamp(0.8rem, calc(0.17vw + 0.76rem), 0.89rem);
  --text-m:  clamp(1.6rem, calc(0.25vw + 1.54rem), 1.8rem);
  /* … */
}
.text-xs { font-size: var(--text-xs); }
.text-m  { font-size: var(--text-m); }
/* padding, margin, gap equivalents for spacing */
```

The comment in `typography.ts` states explicitly: *"so a published page from this builder is byte-compatible with a Core Framework stylesheet of the same configuration."*

### Framework generation entry point (`generate.ts`)

Two main public functions:

- `generateFrameworkRootCss(settings)` — returns the `:root {}` block + dark theme scopes as a CSS string
- `generateFrameworkUtilityClasses(settings)` — returns `Record<string, StyleRule>` of all generated utility classes
- `buildFrameworkPlan(settings)` — builds both outputs in one pass from shared per-family enumerations (colors, typography, spacing each walk their tokens once)

### Core Framework preset (`coreFrameworkPreset.ts`)

Ships the canonical "out of the box" framework data verbatim-ported from the Core Framework source (`packages/core/src/...`). Includes:

**13 default color tokens across 6 categories:**
- Brand: `primary` (blue), `secondary` (red), `tertiary` (cyan)
- Background: `bg-body`, `bg-surface`
- Text: `text-body`, `text-title`
- Base: `border-primary`, `shadow-primary`
- Neutral: `light`, `dark`
- Status: `success`, `error`

**Two import modes:**
- `includeUtilities: true` — full framework (`:root` variables + all utility classes), tree-shaking OFF
- `includeUtilities: false` — variables only (no `.text-*`, `.bg-*`, etc.), tree-shaking ON

**Default preferences:** `rootFontSize: 10`, screen 320–1400px, rem output.

### Tree shaking (`frameworkUsage.ts`)

When `treeShakeGeneratedFrameworkUtilities` is `true` (the default), the publisher only emits utility classes that are actually assigned to at least one node anywhere in the site (pages + visual components). Class IDs are collected via a walk of `node.classIds` on every node, filtered to those starting with the `"framework:"` prefix.

The full import mode disables tree shaking so the complete generated utility set is available as a stylesheet.

---

## 3. Publisher Layer

### `src/core/publisher/frameworkCss.ts`

`buildSiteFrameworkCss(site)` composes the `framework.css` output:
1. `generateFontsCss(fonts)` — `@font-face` rules + `--font-<slug>` tokens from the site's font library
2. `generateFrameworkCss(site)` — the framework `:root` block + (optionally tree-shaken) utility classes

### `server/publish/siteCssBundle.ts`

The server builds four content-hashed CSS files per published site:

| File | Content |
|---|---|
| `reset-<hash>.css` | Browser reset |
| `framework-<hash>.css` | Fonts + framework variables + utility classes |
| `style-<hash>.css` | Author-defined class rules |
| `userStyles-<hash>.css` | Page-scoped stylesheets |

Filenames are SHA-256 content hashes (12 hex chars) for CDN cache reuse. The `framework` and `style` bundles are page-invariant and are memoised by publish version for the hot path (`buildPublishedSiteCssBundle`), so the O(all-pages) tree-shaking walk runs once per publish, not once per request.

---

## 4. Editor Store — `src/admin/pages/site/store/slices/site/framework/`

The Redux-style editor store has dedicated slices for each framework concern:

- `colors.ts` — CRUD actions for color tokens (add/edit/delete/reorder)
- `typography.ts` — CRUD for typography groups and class generators
- `spacing.ts` — CRUD for spacing groups and class generators
- `preferences.ts` — update root font size, screen widths, rem/px, tree-shake flag
- `manage.ts` — import Core Framework preset, set utility state (full/variables/none)
- `reconcile.ts` — sync generated class IDs into the site's style rules registry after any framework change
- `scaleGroups.ts` — shared group management (add tab, reorder, disable)
- `shared.ts`, `preview.ts` — canvas preview utilities

Every mutating action runs `reconcileFrameworkClasses` to keep the site's style rule registry (`site.styleRules`) consistent with the generated utility classes.

---

## 5. UI Panels

### `FrameworkPanel` (`src/admin/pages/site/panels/FrameworkPanel/`)

A docked panel with a segmented control switching between four tabs:
- **Overview** (`FrameworkHome`) — summary state, import/remove actions
- **Colors** (`ColorsPanelBody`) — token list with color picker, shade/tint toggles, utility toggles
- **Type** (`TypographyTab`) — scale group editor
- **Space** (`SpacingTab`) — spacing scale editor

Header button opens `FrameworkManagerHost` — a dialog with three preset options: Full, Variables Only, None.

### `FrameworkScalePanel` (`src/admin/pages/site/panels/FrameworkScalePanel/`)

Shared scale editing UI used by both typography and spacing tabs:
- `BaseSettings` — base size and screen width preferences
- `FluidEditor` — automatic fluid scale editor (base size + ratio per breakpoint)
- `ManualEditor` — manual mode editor (explicit min/max per step)
- `ScalesEditor` — step list management
- `ClassGenerator` / `ClassGeneratorList` / `ClassGeneratorRow` — define which CSS classes to emit per step
- `StepList` — add/remove/reorder steps from the canonical t-shirt-size ring
- `ChartHost` — live visual scale preview

### `FrameworkChangeConfirmDialog`

Guards destructive framework changes (switching presets, removing tokens that are in use) with a confirmation dialog that lists what would be affected.

---

## Admin UI Design System (Separate From CoreFramework)

The admin interface itself uses a separate, Instatic-internal design token system — not CoreFramework tokens. These are defined in `src/styles/globals.css` and documented in `docs/reference/design-tokens.md` and `docs/design.md`.

Key properties:
- **One file** — all tokens in `src/styles/globals.css`
- **Two-layer color model** — achromatic base (surfaces, borders, text) + semantic/categorical color on top (accents, state)
- **Fluid type and spacing scales** — `--text-xs` through `--text-7xl`, `--space-4xs` through `--space-5xl`, implemented with `clamp()` inside `globals.css`
- **No Tailwind** — CSS Modules only, gated by architecture tests
- **No hardcoded hex/hsl** in admin CSS modules — gated by `src/__tests__/architecture/css-token-policy.test.ts`, `admin-typography-token-policy.test.ts`, and `admin-spacing-token-policy.test.ts`
- **Admin uses Inter Variable** for sans, system mono for monospace

The admin token system and the CoreFramework token system are entirely separate: admin tokens exist in the admin bundle only; CoreFramework tokens are generated at publish time into `framework.css` served to site visitors.

---

## Configuration Options and Extension Points

| Feature | Where |
|---|---|
| Add/remove/reorder color tokens | FrameworkPanel → Colors tab |
| Add/remove shade/tint variants per token | Per-token controls (count: 1–12) |
| Enable/disable utility classes per utility type | Per-token `generateUtilities` flags |
| Add/remove typography or spacing groups (tabs) | FrameworkScalePanel |
| Set base size + ratio per breakpoint | FluidEditor per group |
| Switch to manual step sizes | ManualEditor per group |
| Customise step labels | StepList (t-shirt-size ring) |
| Customise which CSS properties a step emits | ClassGenerator rows |
| rootFontSize / screen widths / rem vs px | Preferences settings |
| Tree-shake utility classes | `treeShakeGeneratedFrameworkUtilities` pref |
| Switch preset: Full / Variables Only / None | FrameworkManagerHost dialog |
| Import CoreFramework default preset | Merge action in manage store slice |
| Dark mode per color token | `darkModeEnabled` + `darkValue` per token |

---

## Key File Index

All files under `src/core/framework/` confirmed directly from source.

| Path | Role |
|---|---|
| `src/core/framework-schema/schemas.ts` | All TypeBox schemas and TS types |
| `src/core/framework/colors.ts` | Color variable + utility class generation; parses hex/rgb/hsl; drops oklch/named/color-mix for variant generation |
| `src/core/framework/scale.ts` | Fluid clamp math (ported verbatim from Core Framework); step management via t-shirt-size ring |
| `src/core/framework/scaleModule.ts` | Shared factory (`createFrameworkScaleModule`) for typography and spacing; builds group enumeration once for both passes |
| `src/core/framework/typography.ts` | Typography adapter over scaleModule |
| `src/core/framework/spacing.ts` | Spacing adapter over scaleModule |
| `src/core/framework/generate.ts` | `buildFrameworkPlan()` entry point; `composeFrameworkRootCss()` shared between plan and standalone generation |
| `src/core/framework/coreFrameworkPreset.ts` | 13 default color tokens + default preferences; two import modes (full/variables-only) |
| `src/core/framework/defaults.ts` | Seed arrays for manual sizes + class generator builders (padding/margin/gap variants) |
| `src/core/framework/cssVariables.ts` | CSS variable block formatter; strips declarations with semicolons to prevent injection |
| `src/core/framework/manageFramework.ts` | `frameworkUtilityState()`, `applyFrameworkPreset()`, `mergeCoreFrameworkSettings()` (add-missing merge by slug/namingConvention); all pure functions |
| `src/core/framework/frameworkUsage.ts` | Tree-shaking: collect used class IDs from node tree |
| `src/core/framework/describe.ts` | `describeFrameworkTokens()` — pairs CSS vars + utility class names into `TokenDescriptor`/`ColorTokenDescriptor` for agent use |
| `src/core/framework/changeImpact.ts` | Determines what is affected by a framework change (for confirmation dialogs) |
| `src/core/framework/preferences.ts` | Preference defaults and helpers |
| `src/core/framework/index.ts` | Public barrel export |
| `src/core/publisher/frameworkCss.ts` | Assemble `framework.css` for publisher |
| `server/publish/siteCssBundle.ts` | Four-file bundle build + server memoisation |
| `src/admin/pages/site/panels/FrameworkPanel/` | Admin panel UI (React) |
| `src/admin/pages/site/panels/FrameworkScalePanel/` | Scale editor UI (React) |
| `src/admin/pages/site/store/slices/site/framework/` | Editor store slices |
| `src/styles/globals.css` | Admin UI design tokens (separate from CoreFramework) |
| `docs/reference/design-tokens.md` | Admin token catalog |
| `docs/reference/css-class-registry.md` | Style rule registry documentation |

## Notable Implementation Details (confirmed from source)

- **`cssVariables.ts` injection guard** — any declaration whose value contains a semicolon is silently dropped. Prevents `--evil: url(x); --injected: red` style attacks in `:root {}` blocks.
- **`describe.ts` / `TokenDescriptor`** — designed explicitly for agent consumption: pairs the CSS variable name, `var(--…)` expression, and associated utility classes into a single descriptor so agents never reference tokens that aren't emitted.
- **`manageFramework.ts` merge strategy** — `mergeCoreFrameworkSettings()` matches color tokens by `slug` and scale groups by `namingConvention`, only adding missing entries. Existing custom tokens are preserved.
- **`scale.ts` step ring** — canonical t-shirt-size ring spans `25xs` to `25xl`; step additions/removals are deterministic relative to this ring, not free-form strings.
- **`scaleModule.ts` class pattern syntax** — class name patterns support both `*` (replaced with step label) and `{step}` (substituted in place) for flexible naming conventions.
