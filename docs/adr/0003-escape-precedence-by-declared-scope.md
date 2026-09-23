# Escape precedence is declared as scope, not arbitrated by listener order

**Status:** accepted — decided while resolving [#136](https://github.com/apexshift/atom-crafter/issues/136), to be implemented with the collision guard.

The app's three `Escape` handlers (exit preview, restore the code dock from fullscreen,
back out of a drilled-into component) legitimately share one accelerator. The collision
rule settled in [#136](https://github.com/apexshift/atom-crafter/issues/136) flags two
commands that share an accelerator when their declared **scopes** intersect, so `Escape`
is the case that decides whether the rule has teeth or an exemption. Written out, the
three scopes are:

| Handler | Scope |
|---|---|
| Exit preview | `preview`, `!modal` |
| Restore dock from fullscreen | `code-fullscreen`, `!preview`, `!modal` |
| Back out of component | `drilled-in`, `!preview`, `!modal`, `not-in-text-field` |

Exit preview contradicts both others on `preview`, so those pairs are clean. The last two
**intersect**, and genuinely: a fullscreen code dock while drilled into a component is a
reachable state. Nothing declares a winner today — what separates them is that the dock
handler is registered on the **capture** phase and calls `stopImmediatePropagation()`.

We decided that the back-out-of-component handler **declares `!code-fullscreen`** and
gates on it. The pair becomes disjoint using a term the vocabulary already has, so
`Escape` needs no exemption from the collision rule and the rule needs no priority
concept. The capture phase stays, for the reason [ADR-0001](0001-modal-escape-precedence-by-role.md)
gives it — CodeMirror's `simplifySelection` must not swallow the key first — but it is no
longer what *decides* precedence. ADR-0001's role query is likewise captured as a declared
term: `!modal` on all three.

The principle is that precedence between commands sharing an accelerator is **stated in
the registry and tested**, not an emergent property of which listener mounted, on which
phase, in which order.

## Considered options

**Name `Escape` an exception to the collision rule**, arbitrated by ADR-0001 and mount
order as it is now. The cheapest option, and it puts the app's single most contested key
outside the only mechanism built to police contested keys. It would also leave the real
precedence unwritten anywhere, which is the defect ADR-0001 was already fixing one layer
up.

**Mint an explicit priority concept** — commands sharing an accelerator declare an order,
and the guard passes when the colliding set is totally ordered. More expressive, and it
is the right shape if deliberate overlap ever becomes common. Rejected as a whole new
concept in the registry schema bought for exactly one pair, and one that can be added
later without unpicking this decision.

## Consequences

- **This is a behaviour change, not a relabelling.** The back-out handler currently runs
  and is silenced by the other's `stopImmediatePropagation()`. Gating it on
  `codeFullscreen` makes the stand-down explicit and unit-testable, and it must be
  specified deliberately rather than arriving inside "add a collision guard".
- **Precedence is pairwise exclusion, not an order**, so it is O(N²) in the number of
  `Escape` handlers: a fourth means adding a term to all three existing ones. That cost is
  accepted at three, and the moment it is four, the pain is the evidence that justifies
  the single Escape router ADR-0001 deliberately deferred. Do not pre-build the router on
  the strength of this note.
- **A declared scope is a claim the handler must honour.** The guard compares
  declarations; it cannot see whether a handler really stands down. Keeping declaration
  and behaviour in step is the declaration lint's job
  ([#138](https://github.com/apexshift/atom-crafter/issues/138)), and `Escape` is the case
  where drift would be hardest to notice, since a stale declaration still *looks* correct
  while the capture-phase trick quietly does the work.
- **The vocabulary did not widen to absorb this.** That is the test the decision had to
  pass: a scope model that grows a term whenever two commands inconveniently overlap
  decides nothing. `!code-fullscreen` was already available for an unrelated reason.
