# Accelerators match `e.key`, except Alt accelerators, which match `e.code`

**Status:** accepted — decided while resolving [#137](https://github.com/apexshift/atom-crafter/issues/137), to be implemented with the matcher seam.

The matcher seam owns accelerator→keyboard-event translation, and its core job is deciding
which property of a `KeyboardEvent` an accelerator's key is compared against. The app has
exactly one worked example and no general rule: `electron-renderer/primitives/ui/PanelRail.jsx:57–66` matches `⌥C`
and `⌥H` on `e.code === 'KeyC'`/`'KeyH'`, because Option rewrites `e.key` to `ç` and `˙`.
Every other binding in the app compares `e.key`.

We decided the rule is **conditional on the modifier, not uniform**:

| Accelerator shape | Matched against | Why |
|---|---|---|
| Named key (`Enter`, `Escape`, `Tab`, `Delete`, `Backspace`, arrows, `` ` ``) | `e.key` | The value is a stable name, unaffected by layout or by any modifier |
| Letter or digit, no `Alt` | `e.key`, case-insensitively | Cmd and Ctrl do not rewrite `e.key`; Shift only changes a letter's case, which the comparison absorbs |
| Letter or digit, with `Alt` | `e.code` (`KeyC`, `Digit1`) | Option/AltGr **produces a character**, so `e.key` is the rewritten glyph and can never equal the accelerator's letter |

The principle is that **Option is a character-producing modifier and the others are not**,
so it is the only one that costs us `e.key`. Reaching for `e.code` anywhere else would buy
nothing and cost correctness — see below.

To keep the registry from holding a binding the matcher cannot match faithfully, the
**registry validator rejects** two accelerator shapes:

- an `Alt` accelerator whose key does not map to a `Key*` or `Digit*` code (there is no
  physical-key answer for `Alt+F1`, and no `e.key` answer either);
- a `Shift` accelerator on a digit or punctuation key, where Shift **does** rewrite
  `e.key` (`Shift+1` arrives as `!`, not `1`). No current binding has this shape; the
  validator exists so the next one is a build failure rather than a silent no-op.

## Considered options

**Match everything on `e.code`.** The tempting simplification, since it makes Option a
non-special case and reads as the more "physical", layout-independent choice. It is
exactly backwards: `e.code` names a *position on a US QWERTY board*, so on AZERTY the key
labelled A reports `code: 'KeyQ'` and `⌘A` would demand the physical Q key. A user's
accelerators would stop matching the letters printed on their keyboard. Rejected as a
correctness regression for every non-QWERTY user in exchange for uniformity.

**Match everything on `e.key`.** What the app does everywhere except the two rail
bindings, and the reason those two are written the way they are. It cannot express an
Option binding at all. Rejected because it is the status quo that already failed.

**Match on `e.key`, falling back to `e.code` when the key comparison misses.** Avoids
special-casing Alt and would make `⌥C` work without a rule. Rejected because a fallback
matches *more* than intended, and silently: on a layout where `e.key` and the QWERTY
position disagree, a single accelerator acquires two physical keys, one of which belongs
to a different command. A collision guard that reasons about declared accelerators cannot
see that second key.

**Build a keyboard-layout mapping service** that resolves `code`→character for the user's
active layout, as VS Code does. The only option that is actually correct on every layout.
Rejected as far beyond this app's needs: it is a substantial subsystem, and the residual
error without it affects one pair of bindings on layouts we have no evidence of use on.

## Consequences

- **Alt bindings are positional on non-QWERTY layouts, and we accept it.** `⌥C` fires on
  the key at QWERTY-C's position, which on Dvorak is the key labelled **J**. This is the
  known cost of the third option above, and the trigger for revisiting is a real user on a
  non-QWERTY layout, not the discovery that the limitation exists — it is recorded here
  precisely so it need not be rediscovered.
- **AltGr on Windows sets both `ctrlKey` and `altKey`.** Modifier comparison is exact, so
  an `Alt+C` accelerator does not match AltGr+C, and an AltGr-produced character in a text
  field is unaffected. This is the desired behaviour and it falls out of exact matching
  rather than needing a rule of its own.
- **The rule is a property of the accelerator, not of the event.** The matcher decides
  which comparison to run by parsing the registry's accelerator string, before it looks at
  the event. That keeps it a pure function of (accelerator, event) and unit-testable
  against constructed `KeyboardEvent`s, which is the entire justification for the seam
  existing rather than the lint reconciling listener branches statically.
- **The validator is the guard's peer, not an afterthought.** The collision guard proves
  no two commands share a physical combination; the validator proves every accelerator
  *has* an unambiguous physical combination to compare. Neither is sufficient alone.
