# Refactors

Deliberate refactoring work — not bugs, not features, but structural improvements worth doing when the time is right.

---

## CSS token consolidation

**Status:** Planned — prerequisite for light/dark theming.

### The problem

The app has two parallel CSS custom property systems:

- **`src/styles.css`** — the original system. Simple, flat names: `--bg`, `--text`, `--border`, `--accent`, `--radius`, `--font`. About 1 400 usages across the main app shell and several panel CSS files.
- **`src/style-panel/tokens.css`** — a newer, more principled design token system: `--color-bg-page`, `--color-text-primary`, `--surface-control`, etc. A similar number of usages, concentrated in the style panel.

Both systems are now roughly equally embedded in the codebase. That's the sign of a split that has calcified rather than one system winning out.

### Why this matters

**Theming is the immediate trigger.** Adding light/dark mode means defining a second set of colour values. With two systems, that work must be done twice and maintained in sync forever — two `@media (prefers-color-scheme: light)` blocks, two sets of light values, two places to forget.

**The deeper issue is semantic drift.** The old and new systems have diverged in meaning, not just name. The most dangerous example: `--accent` in `styles.css` is `#0099ff` (a blue call-to-action colour), while `--color-accent` in `tokens.css` is `#ffffff` (a white emphasis colour — a completely different semantic role). Any component that reads `--accent` and one that reads `--color-accent` are operating on different mental models of what "accent" means.

**The new system is better.** `tokens.css` has the right instincts:
- Role-based names, not literal ones (`--color-bg-page` not `--color-dark-grey`)
- A clear, named surface elevation ramp (`inset → page → surface → raised → overlay`) that components inherit rather than hardcode
- The surface context system (`--surface-control`, `--surface-inset`, etc.) is genuinely clever — a container declares its elevation once and controls inside it lift themselves automatically
- Comprehensive coverage of spacing, typography, radius, border width, and z-index alongside colour

The old system's simplicity was fine when the style panel was small. It isn't now.

### What the refactor involves

1. **Gap analysis** — identify every old var (`--bg`, `--text-dim`, `--collection-purple`, etc.) and find or create its `tokens.css` equivalent. The missing ones (`--collection-purple`, `--green`, `--red`, `--amber`, `--selection-text`) need to be added as new tokens with principled names before any renaming starts.
2. **Resolve the accent split** — decide what `--color-accent` means in the new system. Currently `#ffffff` (emphasis white). If the blue CTA colour needs to live on, it should become `--color-interactive` or `--color-cta`, not `--accent`.
3. **Mechanical rename** — find/replace across ~13 files. Low creative effort, moderate review burden.
4. **Remove `src/styles.css` `:root` block** — the token definitions move to `tokens.css`. The rest of `styles.css` (base resets, `body`, `button`, etc.) stays, now reading from `tokens.css` vars.

### Risks

The main risk is visual regression in the files that still use the old system (`embed-editor.css`, `utilities.css`, `clip-path.css`, `BreakpointManagerPopover.css`). A careful before/after visual check of each panel is worth doing — this isn't a change a type-checker can validate.

### Why do it before light/dark

Light/dark requires defining two complete colour palettes. If that work is done against a unified system, the palette lives in one place and the media query is one block. If done against two systems, the palette is split and permanently harder to reason about. The consolidation is a small investment that makes every future theming, branding, or design-system decision cheaper.
