# Focus context decided by a shared module, not a seam export

**Status:** accepted — decided while resolving [#140](https://github.com/apexshift/atom-crafter/issues/140), to be implemented with the scope model and matcher seam.

The "am I typing" test is written in eight places. [ADR-0004](./0004-accelerator-matching-key-vs-code.md)'s
seam absorbs the spellings that belong to **global shortcuts**; four are **widget-local**
and cannot follow, because the seam's exports are keyed by command id
(`inScope(commandId, { target, appMode })`) and, per
[ADR-0002](./0002-registry-membership-by-intent.md), widget-local handling is not a
command and has no id to pass.

We decided the predicate moves **out** of the seam rather than being exported from it.
`electron-renderer/shortcuts/focus-context.ts` holds three functions named for the **scope** terms they
decide — `isInTextField(target)`, `isInCodeEditor(target)`, `isOnActivatable(target)` —
and the matcher becomes one of its callers rather than its owner. Widget-local handlers
import it directly. The seam stays at the two command-keyed exports #137 gave it, and
gains no opinion on who else asks the question.

The dependency direction is the decision. **Focus context** is the one scope axis that
widget-local handling shares with commands, so the answer has to be single; making it a
sibling of the matcher, rather than something reached *through* the matcher, is what lets
non-commands use it without pretending to be commands.

## Considered options

**A third seam export, `isInTextField(target)`.** The obvious fix, and it does close the
trap everywhere. Rejected because it widens a surface #137 deliberately held at two, with
an export keyed by nothing and carrying neither scope nor command semantics — a DOM
utility wearing the seam's name. Worse, it makes every widget-local caller *look* like it
is dispatching through the shortcut seam, which is exactly the conflation ADR-0002 exists
to prevent.

**Leaving the four alone.** Keeps the seam strictly about commands, at the price of two
predicates in the app forever. Rejected because the `closest()`/`tagName` divergence
([#135](https://github.com/apexshift/atom-crafter/issues/135) §3) then stays live on precisely
the surfaces no test covers, and because the four widget-local sites are currently *more*
correct than the global one at `src/App.jsx:1832` — they include `SELECT`. Freezing that
means the wrong spelling is the one that gets centralised.

**A neutral `src/dom/` module.** Superficially tidier, since the predicate is plain DOM.
Rejected on two counts: it would be the repo's first non-feature directory, every existing
`src/` subdirectory being a domain area, and the premise is wrong — focus context is not
neutral DOM but a named axis of the **scope** vocabulary, defined in `CONTEXT.md`'s
shortcut section. Borrowing a defined term is honest; filing it under a junk drawer loses
the reason the three functions are exactly these three.

**Enforcing adoption through the declaration lint.** Failing a `// widget-local:` block
that contains a raw `tagName`/`isContentEditable` test. Rejected because
[ADR-0005](./0005-shortcut-enforcement-by-declaration-marker.md) fixed the lint as a
**census, not an analysis** — it never reads a handler body, which is what keeps it a
line scan with no parser. Enforcement here would spend that property on the one problem
sharing already solves.

## Consequences

- **Four sites adopt the module**: `src/style-panel/GradientEditor.tsx:263`,
  `src/style-panel/clip-path/ClipPath.tsx:7133` and `:7200`, and
  `electron-renderer/panels/StructurePanel.jsx:97` (byte-identical to the `electron-renderer/primitives/ui/PanelRail.jsx:53`
  spelling the seam is replacing).
- **`GradientEditor` changes behaviour**: it is the only one of the four reading
  `document.activeElement` rather than the event target, the same divergence that produces
  the live bug at `src/App.jsx:1832`. Taking a target is what makes the predicate
  composable for `ClipPath:7200`, which uses it as `shouldIgnoreTarget(t) &&
  !dragTargetRef.current`. Almost certainly inert today; named rather than left to arrive
  as a surprise diff.
- **`isInTextField` keeps `SELECT`**, following the widget-local four rather than
  `App.jsx:1832`.
- **Each function canonicalises the one spelling already in the wild**: `.code-editor` via
  `closest` (`ClipPath.tsx:6341,7055`) and `button, a, [role="button"]` (`App.jsx:1782`).
- **`src/style-panel/EmbedEditor.tsx:4194` is not in this population.** It carries the same
  predicate text but guards a `focus`/`visibilitychange` resync — don't re-read the
  selection mid-edit — not a key. It is not a `keydown` registration, so the declaration
  lint does not see it either.
- **The declaration lint is unchanged.** All four are app-wide listeners and need
  `// widget-local:` markers with reasons, which is already its whole interest in them.
- **Adoption is available, not enforced.** A future hand-rolled spelling is a review
  matter.
- **`electron-main/preload.js:116` cannot use this module.** It carries a sixth spelling on a
  genuinely global surface, and is unreachable three ways over: outside the lint's `electron-renderer/**`
  scan, shipped unbundled through `build.files: electron-main/**/*` so it cannot import from
  `src/`, and running in the canvas iframe's realm where `e.target` is page content rather
  than app UI. Tracked separately.
