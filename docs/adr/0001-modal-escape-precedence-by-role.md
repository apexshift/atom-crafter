# Modal Escape precedence is decided by ARIA role, not class name

**Status:** accepted — decided while resolving [#128](https://github.com/apexshift/atom-crafter/issues/128), implemented alongside the shortcuts panel. **Amended by [ADR-0008](0008-modal-query-role-plus-aria-modal.md)**: the query is `[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]` (role conjoined with `aria-modal`), not bare role — see ADR-0008 for the measurement and the reasoning that overturns the rejection below.

The app has three independent `Escape` handlers in `src/App.jsx` (exit preview, restore
the code dock from fullscreen, back out of a drilled-into component), and each decides
on its own whether it owns a given press. Only the third one checks whether an overlay
is up, and it does so against a **hardcoded class list** —
`.modal-overlay, .dd-popup, .insert-overlay, .code-window`. So every new overlay has to
be added to that list by hand, and the two handlers that don't check at all clobber any
overlay regardless: open a modal while in preview, and Escape exits preview instead of
closing the modal. We decided that all three handlers gate on a document-level
"is a modal dialog open" query written against `[role="dialog"],[role="alertdialog"]`,
and that any surface wanting Escape declares itself by carrying one of those roles.

This is the rule the codebase already argues for elsewhere: `electron-renderer/primitives/ui/usePopupOpen.js`
queries `[role="menu"],[role="dialog"],[role="listbox"]` and says why in its own comment
— *"a rule written against that is one a new popup obeys without being added to a list."*
Two mechanisms for the same question, one of which silently fails open, is the actual
defect being fixed here.

## Considered options

**Add `.shortcuts-panel` to the class list** and bolt overlay guards onto the other two
handlers. Smaller diff, and it leaves the mechanism intact — which is the problem: the
fourth overlay someone adds gets clobbered in exactly the same way, and the failure is
silent and only reproducible in a specific app state (a modal open *while* in preview,
or *while* the code dock is fullscreen).

**Route every Escape through a single shared handler.** The right long-term shape, and
too large to smuggle into this change: the three handlers mount conditionally on
different state (`inPreview`, `codeFullscreen`, `editStack.length`), and one of them is
registered on the **capture** phase specifically so CodeMirror's `simplifySelection`
can't swallow the key first. Collapsing that ordering into one router is its own effort
with its own regression surface.

## Consequences

- Three existing handlers change (`src/App.jsx`, the `useEffect`s around lines
  1944–2005). This is a behaviour change to preview and code-dock fullscreen, not only
  an addition, and it needs specifying deliberately rather than arriving inside "add a
  shortcuts panel".
- The check moves from **event-target ancestry** to **document state**. Handler #29 uses
  `t.closest(...)`, which answers "did this press originate inside an overlay" — a
  different question that happens to coincide while focus is trapped in the dialog.
  Handlers #27 and #28 never inspect the target at all, so they need the document-level
  form regardless.
- Prefer extending the existing pure-predicate pattern over inlining queries:
  `isCodeFullscreenEscape` in `electron-renderer/code-dock/codeDockFullscreen.ts` already takes an
  options bag (`fullscreen`, `inPreview`, `findOpen`) and is unit-testable. A `modalOpen`
  flag belongs there, with `App` doing the DOM query and owning the boolean.
- Any future surface that wants Escape must carry `role="dialog"`. Getting the role wrong
  now has a functional consequence and not just an accessibility one, which is a feature:
  it is noticed.
- **The roles largely don't exist yet, and that is why the class list exists.**
  `usePopupOpen`'s claim that surfaces "already say what they are" holds inside
  `src/style-panel/` (32 role declarations) and not in `electron-renderer/primitives/ui/`, where the app-level
  overlays live: `Dropdown.jsx` (`.dd-popup`), `CodeWindow.jsx` (`.code-window`) and
  `InsertSearch.jsx` (`.insert-overlay`) declare **no role at all**. Declaring them is
  part of this change, not a precondition someone else already met.
- **The query is `[role="dialog"],[role="alertdialog"]`, not `[role="dialog"]`.**
  `ConfirmDialog.jsx` is `role="alertdialog"` with `aria-modal="true"` — a sibling role,
  not a narrower one, so a plain `[role="dialog"]` selector silently misses the one
  overlay in `electron-renderer/primitives/ui/` that *is* correctly marked up. Matching on `aria-modal="true"`
  instead was considered and rejected: nothing else in the app sets it today, so it would
  encode an attribute we would have to remember to add rather than one that describes
  what the element is. **Amendment (ADR-0008):** both halves of this premise became false
  — the style panel already carries five `role="dialog"` elements with `aria-modal="true"`
  and six total at the time of the audit, and the attribute cleanly separates modal
  dialogs from the nine popovers that also carry `role="dialog"`. The query was refined to
  the conjunction; see [ADR-0008](0008-modal-query-role-plus-aria-modal.md).
- `.dd-popup` is a menu rather than a dialog, so it wants `role="menu"` and correctly
  stays *outside* the modal query — a dropdown should not stop Escape from exiting
  preview. Working out which of the four classes is a dialog and which is a menu is the
  substance of the change; the class list flattened that distinction, which is its other
  defect.
