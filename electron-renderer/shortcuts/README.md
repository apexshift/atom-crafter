# electron-renderer/shortcuts

Renderer-side implementation of the keyboard shortcut system described in
[CONTEXT.md](../../CONTEXT.md). The registry's *data* lives outside this tree, in
[`shared/shortcuts/registry.ts`](../../shared/shortcuts/registry.ts) — it has to be
readable from both the Electron main process (native menu accelerators) and the
renderer with no IPC round trip, and `src/` is not in `build.files`, so anything
here never ships to a packaged build. This directory holds everything that
*acts on* that data at dev time or at runtime: the matcher, the two dev-only
checks, focus-context/app-mode plumbing, and the shortcuts-panel UI.

## Mapping to CONTEXT.md concepts

| Concept | File |
|---|---|
| Registry (data) | [`../../shared/shortcuts/registry.ts`](../../shared/shortcuts/registry.ts) — `SHORTCUTS`, `CATEGORIES`, `BY_ID`, `acceleratorFor` |
| Matcher | [`matcher.ts`](./matcher.ts) — `matchEvent`, `commandIsActive` |
| Registry validation | [`validateRegistry.ts`](./validateRegistry.ts) |
| Declaration lint | [`declarationLint.ts`](./declarationLint.ts) |
| Focus-context axis | [`focus-context.ts`](./focus-context.ts) |
| App-mode axis (data carrier) | [`appModeContext.ts`](./appModeContext.ts) (type itself is defined in `matcher.ts`) |
| Accelerator → display glyphs | [`acceleratorParts.ts`](./acceleratorParts.ts) |

## Key files

- **[`matcher.ts`](./matcher.ts)** — the seam from ADR-0004/CONTEXT.md. `matchEvent(e, mode)`
  walks `SHORTCUTS` in order and returns the first command id whose accelerator
  matches the event *and* whose scope is satisfied, or `null`. `commandIsActive(id, target, mode)`
  is the eventless twin (used to answer "would this fire here" without a real
  keypress); both share `scopeSatisfied`, so they can't disagree. `modal` is not
  part of `AppMode` — it's queried fresh from the DOM per call via
  `MODAL_SELECTOR` (role conjoined with `aria-modal`, per ADR-0001 as amended by
  ADR-0008). Accelerator parsing distinguishes letter/digit/named/punctuation
  keys and matches on `e.code` only when `Alt` is held (Option rewrites `e.key`
  into a produced character) — this is ADR-0004 verbatim.

- **[`validateRegistry.ts`](./validateRegistry.ts)** — pure, static checks over
  `SHORTCUTS`: duplicate ids, unknown categories, unknown/misused scope terms,
  unparseable accelerators, `Alt` on a key with no physical code, `Shift` on a
  key it rewrites (both ADR-0004 corollaries), and **collisions** — two different
  commands whose accelerators normalize to the same combination on some platform
  *and* whose scopes intersect (empty/no-scope intersects everything). Checked
  per platform because `CmdOrCtrl` expands differently on macOS vs Windows/Linux
  (ADR-0002/0003 territory — collision is always a defect, never an allowlist
  entry). This file duplicates a small accelerator parser rather than importing
  `matcher.ts`'s — deliberately: it needs to *describe* problems (raw + normalized
  form) rather than just answer true/false.

- **[`declarationLint.ts`](./declarationLint.ts)** — the other check from
  ADR-0005: a regex-based line scanner (not a real parser — it never reads a
  handler body) over source text, looking for `window`/`document.addEventListener('keydown', ...)`
  registrations that aren't `element.addEventListener`. Every such registration
  must be preceded by a `// global-shortcut: <reason>`, `// widget-local: <reason>`,
  or (electron-main/ only) `// key-relay: <reason>` comment (ADR-0007's key-relay
  concept). It fails closed: an unreadable event name or a marker with no reason
  is reported, not skipped, because a lint that silently misses cases can't be
  trusted. Run against real source trees by `test/shortcuts/declaration-sweep.test.ts`.

- **[`focus-context.ts`](./focus-context.ts)** — `isInTextField`, `isInCodeEditor`,
  `isOnActivatable`: the three `not-in-*`/`not-on-*` scope predicates, each taking
  a `target` rather than reading `document.activeElement`. Per ADR-0006 this is a
  sibling of the matcher, not an export of it — widget-local key handlers (which
  aren't commands, so have no id) import these directly, and the matcher is just
  one more caller. Each predicate is contractually safe for non-`Element`
  targets (`document`, `window` — what a relayed canvas key arrives as per
  ADR-0007) and returns `false` rather than throwing.

- **[`appModeContext.ts`](./appModeContext.ts)** — the React context carrying the
  `AppMode` object (`preview`, `cms`, `codeDock`, `codeFullscreen`, `drilledIn`),
  assembled once per render in `App` and read by anything that needs "what mode
  is the app in" without threading props. Kept separate from `matcher.ts` so
  the matcher itself stays a pure, React-free function.

- **[`acceleratorParts.ts`](./acceleratorParts.ts)** — turns a stored accelerator
  string into an ordered array of *display* parts for the current platform
  (`⌘⇧Z` vs `Ctrl+Shift+Z`), returning parts (not a joined string) because the
  chip UI renders each one separately. Platform must be passed in from
  `ipc.platform` — never read from `navigator.platform`. Throws on any token it
  doesn't recognize, by design (a typo in the registry should fail loud here,
  not render a blank chip).

- **[`shortcutRows.ts`](./shortcutRows.ts)** — pure filter/group logic for the
  shortcuts panel (search across label/description/accelerator tokens, grouped
  by `CATEGORIES`, `devOnly` gated by `import.meta.env.DEV`). Extracted from the
  panel component so it's testable against fixture registries without mounting
  anything.

- **[`ShortcutTooltip.tsx`](./ShortcutTooltip.tsx)** / **[`KeycapChip.tsx`](./KeycapChip.tsx)** /
  **[`tooltipTimings.ts`](./tooltipTimings.ts)** — the two-stage tooltip UI
  (label+keycap immediately, description after a longer dwell) shown on
  hover/focus of shortcut-bound controls. `ShortcutTooltip` looks the command up
  by id in `BY_ID` and throws on an unknown id rather than rendering a blank
  tooltip. It is a consumer of the generic [`../ui/Tooltip.tsx`](../primitives/ui/Tooltip.tsx),
  the app's one tooltip, which knows nothing of the registry.
  `tooltipTimings.ts` is the timing source for **every** tip in the app, not
  just shortcut ones: Tooltip's own defaults, the "?" hint delay and the
  instant status-tip delay live there. Don't pass a literal `delay` (F2 #751).

## Non-obvious conventions / gotchas

- **Two independent accelerator parsers.** `matcher.ts` and `validateRegistry.ts`
  each parse accelerator strings themselves rather than sharing one function.
  This is intentional (validation needs to produce human-readable diagnostics;
  the matcher just needs a boolean), but it means a change to accelerator syntax
  has to be made in both places, and their notion of "parseable" could in theory
  drift apart.
- **`SELECT` counts as a text field** in `isInTextField` even though the global
  spelling historically didn't include it — ADR-0006 deliberately follows the
  four widget-local call sites that did, on the theory that an open `<select>`
  consumes arrow keys the same way a text input does.
- **Focus-context scope terms are negative-only by design.** `not-in-text-field`
  etc. can't be declared as a positive scope term (`in-text-field`) — that would
  make a global command conditional on being inside a specific widget, which
  `validateRegistry.ts`'s `scope-term-polarity` check calls out explicitly as
  "belongs in the widget, not the registry."
- **`modal` is computed, not stored.** Don't look for it on `AppMode` — the
  matcher queries `document.querySelector(MODAL_SELECTOR)` fresh each call
  (once per `matchEvent`/`commandIsActive` invocation, cached only within that
  one call).
- **The declaration lint is a census, not a static analyzer** — it matches
  `addEventListener('keydown', ...)` by regex/line-scanning and never inspects
  what the handler does. A marker comment must be the closest unbroken run of
  comment lines directly above the registration (or a trailing comment on the
  same line); a blank line or code line breaks the association.
- **`key-relay` is legal only under `electron-main/`** (path-anchored, so a nested
  `electron-renderer/primitives/ui/electron-main/` doesn't count) — everywhere else a `keydown` listener must
  declare a real binding.

## Cross-reference

[ADR-0001](../../docs/adr/0001-modal-escape-precedence-by-role.md),
[ADR-0002](../../docs/adr/0002-registry-membership-by-intent.md),
[ADR-0003](../../docs/adr/0003-escape-precedence-by-declared-scope.md),
[ADR-0004](../../docs/adr/0004-accelerator-matching-key-vs-code.md),
[ADR-0005](../../docs/adr/0005-shortcut-enforcement-by-declaration-marker.md),
[ADR-0006](../../docs/adr/0006-focus-context-shared-module.md),
[ADR-0007](../../docs/adr/0007-canvas-keys-relayed-not-matched.md),
[ADR-0008](../../docs/adr/0008-modal-query-role-plus-aria-modal.md).

Tests: `test/shared/registry-validation.test.ts`, `test/shortcuts/declaration-lint.test.ts`,
`test/shortcuts/declaration-sweep.test.ts` (the sweep runs the lint against the real
source tree, not fixtures).
