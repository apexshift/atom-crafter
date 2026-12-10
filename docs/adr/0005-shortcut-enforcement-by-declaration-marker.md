# Shortcut enforcement by declaration marker, checked in Vitest

**Status:** accepted — decided while resolving [#138](https://github.com/apexshift/atom-crafter/issues/138), to be implemented with the scope model and matcher seam.

Two checks keep the shortcut registry honest: **registry validation**, a pure function over
declared data, and the **declaration lint**, which reads source to catch an app-wide
listener matching a key no command declares. The second is the one with teeth — the bare
letters (`S`/`D`, the rail's `P`/`Z`/`J`/`⇧A`) are exactly the bindings that caused this
problem and exactly the ones a data-only check is blind to.

We decided both run as **Vitest tests**, and that the lint **asks the source to declare
itself** rather than inferring anything from it. Every `keydown` registration on `window`
or `document` in `src/` must carry one of two comment markers naming what the binding is
(`electron-main/` is in scope too, with a third marker — see the correction under
Consequences):

```js
// global-shortcut: panel toggles, dispatched through the matcher seam.
window.addEventListener('keydown', onKey);

// widget-local: arrow-key navigation within the structure tree.
window.addEventListener('keydown', onKey);
```

An unmarked registration is a failure, and the reason after the colon is required and
checked non-empty. The marker words are the glossary's own — **global shortcut** and
**widget-local** — because the marker answers precisely the question
[ADR-0002](./0002-registry-membership-by-intent.md) says decides registry membership:
what the binding *is*, not where its listener is registered.

## Considered options

**A custom ESLint rule.** The mechanism the ticket assumed, for real reasons: editor
feedback at the moment of writing, which a test cannot give. Rejected because **this repo
has no ESLint** — no config, no dependency, no script, no CI step. Adopting it means a flat
config, a local rule plugin, and a new script, for one rule; and it would split the lint
from the collision guard, which has no ESLint expression at all since it is a property of
data rather than of source. One conceptual invariant would then fail on two surfaces.

**Extracting keys from handler bodies.** The literal reading of "fails when a global
listener matches a key that isn't a registry command": parse each handler for `e.key ===
'p'`, `e.code === 'KeyP'`, and friends, then cross-check against the registry. Rejected as
undecidable in practice across the 54 app-wide registrations in `src/`: `PanelRail` derives
its keys from a `TABS` array, `PreviewPane` from a string membership test, others from
`switch` statements. A lint that silently misses cases is worse than none, because it is
trusted.

**An opt-out marker only**, with unmarked sites required to be *seen* dispatching through
the matcher seam. Rejected because it needs handler-body analysis — and therefore an AST,
and therefore a parser, of which this repo has none resolvable: 22 of the 35 files holding
app-wide listeners are `.tsx`, so `acorn`+`acorn-jsx` cannot read them and only
`typescript` would do. It buys inference we do not need at the price of machinery that
will be wrong at the edges.

**Warning rather than failing on introduction**, until seam adoption lands. Rejected
because a warning has no surface to appear on — nobody reads test warnings — and a
checked-in baseline of pre-existing sites is a second source of truth that rots.

## Consequences

- **The check is a census, not an analysis.** It never reads a handler body, so it is a
  line scan of ~40 lines needing no parser and no new dependency. It fails closed: the
  failure case is a listener nobody classified, which is exactly how the rail's seven
  panel toggles came to exist outside the registry.
- **~48 markers land in one change**, mostly one-line `// widget-local:` annotations. That
  diff is the only moment anyone will ever review all the app-wide listeners together,
  which is when a miscategorised one gets caught.
- **The lint scans `electron-renderer/**/*.{js,jsx,ts,tsx}` and `electron-main/**/*.js`, `keydown` only.**
  `shared/` is the registry itself. The four `keyup` registrations are Alt-held modifier
  tracking in scrub and clip-path widgets, and marking them would teach a reader nothing;
  that narrowing is deliberate, and a shortcut built on `keyup` would evade this check.

  **Corrected while resolving [#142](https://github.com/apexshift/atom-crafter/issues/142).**
  This bullet originally narrowed to `src/` on the grounds that "`electron-main/` has no DOM
  listeners". That premise was false: `electron-main/preload.js` registers three key listeners
  on `window`, one of them a **key relay** that was matching accelerators by hand. The
  decision above is untouched — markers, census-not-analysis, Vitest — only its scope was
  wrong, and a premise that failed once is not a premise to keep trusting. `electron-main/`
  carries a third marker, `// key-relay:`, for a listener that re-injects keys across a
  focus boundary and declares no binding of its own; the marker is **legal only in
  `electron-main/`**, and a `key-relay:` marker in `electron-renderer/**` is itself a lint failure, so the
  two-valued test stays intact where every listener genuinely does carry a binding. See
  [ADR-0007](./0007-canvas-keys-relayed-not-matched.md).
- **Element-bound handlers stay out**, which is the whole point of the **app-wide
  listener** term being separate from **global shortcut**. One registration in `src/` is
  element-bound (`electron-renderer/features/terminal/TerminalPane.tsx:190`), alongside 109 `onKeyDown=` props.
- **Neither check runs today.** The only workflow is `release.yml`, which fires on `v*`
  tags and never runs the tests, so this decision carries a CI workflow with it: `pnpm
  test` on push and pull request. Without it both checks are advisory, and a new global
  listener walks straight past.
- **Validation is a module, not test-resident code.** `validateRegistry(SHORTCUTS) →
  Problem[]` lives in `electron-renderer/shortcuts/`, not beside the registry in `shared/`, because
  `shared/**` is in `build.files` and would ship it to every user. The failure message is
  the deliverable, so it needs to be callable against a fixture registry.
