# tokens

Design-token source of truth for the renderer's CSS. Everything here is plain CSS custom properties plus a small lint that enforces the layering — there's no JS/TS runtime consumption of these values beyond that lint.

## Layers

Three layers, imported in order from [`electron-renderer/app/main.tsx`](../../app/main.tsx):

1. [`primitive.css`](./primitive.css) — raw colour values (`--primitive-<hue>-<step>`). Never referenced outside `semantic.css`. Sparse by design: only hues/steps actually in use are defined, so don't add speculative ramp entries. Naming steps are arbitrary numbers (`--primitive-gray-155`), not a fixed 100-scale — they were added incrementally, not designed as a scale up front.
2. [`semantic.css`](./semantic.css) — the only place that maps `--color-*` (and other role-based) tokens to primitives. Also owns all non-colour scales (typography, spacing, radius, sizing, transitions, z-index) — these use raw values directly since they don't vary by theme. Ends with an `@media (prefers-color-scheme: light)` block that re-overrides every single `--color-*` token for light mode; dark values in the `:root` block are the defaults.
3. [`components/*.css`](./components) — one file per UI area (`panels.css`, `ui.css`, `style-panel.css`, `shell.css`), each defining component-scoped tokens (e.g. `--nav-node-color`, `--rail-bg`) that alias a `--color-*`/`--surface-*` token from `semantic.css`. Each declaration has a one-line comment above it describing what it controls — the comments call this out as read by "the docs generator," but no such generator exists in the codebase currently; treat the comments as documentation for humans only.

Component token groups roughly track the sibling UI directories: `panels.css` → `electron-renderer/features` panels, `style-panel.css` → `electron-renderer/features/style-panel`, `shell.css` → shell chrome (rail, git chip, page switcher), `ui.css` → generic `electron-renderer/primitives/ui` primitives (dropdown, modal, code overlays).

## Lint

[`tokenLint.ts`](./tokenLint.ts) implements four rules (plus the separate `lintScalePx`, `lintTsxColors` and `lintWidgetTokens` rules below), run over every `.css` file in `electron-renderer/` by `test/tokens/token-lint-repo.test.ts` (fixture-level behavior is covered separately by `test/tokens/token-lint.test.ts`):

- `no-old-tokens` — flags `var(--bg-*)`, `var(--text-*)`, `var(--border-*)` (but not `--border-width-*`), `var(--accent-*)` used outside `semantic.css`. These are a pre-refactor token layer being phased out; only `semantic.css` may still reference them.
- `no-raw-primitives` — flags `var(--primitive-*)` used anywhere outside `semantic.css`. Components must always go through a semantic or component token, never a primitive directly.
- `light-coverage` — for `semantic.css` only: every `--color-*` token defined in the `:root` block above the light-mode media query must have a matching override inside it. Catches a token added to dark mode and forgotten in light mode.
- `no-raw-colors` — flags raw hex, `rgb()` and `rgba()` colours in any CSS file except `primitive.css` (which exists to define them). Colours inside `/* */` comments, `#id` selectors and `url(#id)` refs are ignored.

`no-raw-colors` is a ratchet, like the `@ts-nocheck` one in [`scripts/`](../../../scripts). Legacy violations are recorded per file in [`rawColorBaseline.json`](./rawColorBaseline.json) and `test/tokens/token-lint-repo.test.ts` enforces it: a file whose count rises above its baseline (or a new file with any raw colour) fails; a file whose count falls passes. Workflow: replace raw colours with semantic tokens, then lower the file's number in the baseline to lock the improvement in (delete the entry at 0). Never raise a number.

The same ban covers TSX via `lintTsxColors` (inline style objects, CodeMirror and terminal themes, icon colours), sharing `rawColorBaseline.json` and the same workflow. Excluded: comments, `placeholder="..."` text, and any line marked `// token-lint: user-data` (a colour that is the user's data, such as the default of a colour input).

`lintScalePx` (`no-raw-scale-px`, #330) bans raw px in `padding*`, `margin*`, `gap` and `font-size` in CSS, so spacing and text sizes come from the spacing and font-size scales. `0` and `1px` hairlines are exempt; width, height, offsets, z-index, radius and shadow are not checked. It counts one problem per declaration, checks single-line declarations only (a value continued on the next line is missed), skips `scroll-padding`/`scroll-margin` and `font:` shorthand, and exempts only exactly `0` and `1px`. It and ratchets against its own per-file baseline, [`rawScalePxBaseline.json`](./rawScalePxBaseline.json), with the same workflow (lower the number as files are cleaned, never raise it).

`lintWidgetTokens` (`widget-own-tokens`, #331) is the dials-only rule: a `.css` file in the shared widget directory (`electron-renderer/primitives/ui/`) may `var()`-reference only its own widget's component tokens — `--<widget>` or `--<widget>-*`, with the widget being the file name in kebab-case (`Dropdown.css` → `--dropdown-*`) — plus custom properties the file declares itself. Semantic tokens, primitives and other widgets' tokens are flagged. Not baselined (no widget stylesheet exists yet). **Where widget tokens live:** all of them, in the single shared-widget component-token group, [`components/ui.css`](./components/ui.css) — one place for a theme author to look; a widget needing a new dial adds it there under its own prefix.

**Consumer rule:** non-widget component stylesheets (panels, shell, style panel) may `var()`-reference semantic tokens (`--color-*`, `--space-*`, etc.) directly — they are not required to go through component tokens first. They remain subject to the `no-raw-colors` and `no-raw-scale-px` ratchets. Consumers can be tightened later by introducing component tokens that alias the semantic ones, with no visual change.

**Baseline workflow (applies to `no-raw-colors`, `lintTsxColors`, `no-raw-scale-px`):** each rule ratchets against a per-file baseline JSON (`rawColorBaseline.json` or `rawScalePxBaseline.json`). To lock an improvement: fix the violations in a file, then lower (or delete at zero) the file's entry in the relevant baseline. Never raise a number. New files with any violation fail immediately — no opt-in.

The lint is regex-based, not a real CSS parser — it works line-by-line and tracks brace depth just enough to find the extent of the light-mode media block, so keep declarations one-per-line and don't nest another `@media` inside the light-mode block.

## Gotchas

- Colour tokens with `color-mix(...)` (e.g. `--color-binding-bg`) are still colour tokens for lint purposes but don't reference a primitive directly — they mix a primitive-backed token with `transparent`, which is fine (the token itself, `--color-binding`, still resolves to a primitive).
- `--radius-*` scale is currently flat at `4px` for every step (`xs` through `pill`) — not yet differentiated, don't assume the names imply different values.
- `--shadow-*` tokens are all `none` except `--shadow-focus`; shadows are effectively unused as a visual language right now.
