# Modal query is role conjoined with aria-modal, not bare role

**Status:** accepted — refines ADR-0001, decided while resolving [#164](https://github.com/apexshift/atom-crafter/issues/164).

ADR-0001 chose `[role="dialog"],[role="alertdialog"]` over matching on `aria-modal="true"`,
reasoning that "nothing else in the app sets it today, so it would encode an attribute we
would have to remember to add rather than one that describes what the element is." Both
halves of that premise have since become false.

## The measurement

The style panel carries **14** `role="dialog"` declarations (102 role declarations in
total — the number ADR-0001 was working from conflated the two). **Five of those
fourteen already set `aria-modal="true"`**: the clip-path, object-position,
grid-settings, background-layer and easing editors — each a real dialog with a backdrop
and a close button. The other nine are popovers: the colour picker, the layer popover,
the variable picker, the help popover, the typography more-popover and two clip-path
menus.

Add the confirm dialog and `aria-modal="true"` is on **six** elements at the point this
is decided, and on every one of them it is correct.

So the attribute is already in the wild, and it already separates the two classes cleanly
across all fifteen existing declarations, **with zero edits to the style panel**. The role
says what the element is; `aria-modal` says whether it has taken the screen. Only the
conjunction tells a modal dialog from a popover, and a bare role query would report a
modal open whenever a colour picker is up, silencing `Escape` handlers that work
correctly today.

## The query

```
[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]
```

This lives in `electron-renderer/shortcuts/matcher.ts` as `MODAL_SELECTOR`. Everything else follows
from what overlays declare, not from a list that has to be maintained.

## Named consequences

1. **The five style-panel modal dialogs now block `Escape`; the nine popovers do not.**
   Today neither class does, because the class list names neither. The dialogs gaining it
   is the fix; the popovers not gaining it is the non-change a bare role query would have
   broken.

2. **With the floating code window open and focus outside it, `Escape` now backs out of a
   component.** The window is non-modal by construction — draggable, resizable, no
   backdrop, canvas behind it stays live. It carries `role="dialog"` but not
   `aria-modal="true"`, so the query reads it correctly. Focus inside it is still
   deferred by the code-editor guard; only focus *outside* changed.

## Overlays declared in this change

| Overlay | role | aria-modal | Reason |
|---------|------|------------|--------|
| Insert palette | `dialog` | `true` | Full-screen overlay with backdrop |
| Dropdown popup | `menu` | — | Stays outside modal set |
| Floating code window | `dialog` | — (non-modal) | No backdrop; canvas stays live |
| Pages new-page modal | `dialog` | `true` | Backdrop, blocks canvas |
| CMS entry dialogs | `dialog` | `true` | Stacked modal dialogs |
| Create component palette | `dialog` | `true` | Backdrop, blocks canvas |
| Git conflict modal | `dialog` | `true` | Backdrop, blocks canvas |
| Git switch-branch modal | `dialog` | `true` | Backdrop, blocks canvas |
| Git publish modal | `dialog` | `true` | Backdrop, blocks canvas |
| Welcome wizards (×2) | `dialog` | `true` | Backdrop, blocks canvas |
| Shortcuts panel | `dialog` | `true` | Already declared; no change |
| Confirm dialog | `alertdialog` | `true` | Already declared; no change |
| Style-panel five | `dialog` | `true` | Already declared; no change |

## Considered options

**Bare role query** (`[role="dialog"],[role="alertdialog"]`). The option ADR-0001 chose.
Rejected here because the style panel's nine popovers carry `role="dialog"` without
`aria-modal`, and a bare query would silence their `Escape` handlers.

**Class list** (the status quo before ADR-0001 landed the full implementation). Rejected
in ADR-0001. Every new overlay has to be added by hand; the floating code window was in
the list on grounds of modality it does not have.

## Amendment to ADR-0001

ADR-0001's reasoning is sound; its rejected alternative was rejected on a fact that did
not hold. This ADR records that correction rather than quietly replacing ADR-0001, so
that the next reader does not re-reject `aria-modal` for the same stated reason. See the
amendment note at the bottom of ADR-0001.
