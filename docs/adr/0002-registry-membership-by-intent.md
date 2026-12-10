# Registry membership is decided by intent, not by listener target

**Status:** accepted — decided while resolving [#132](https://github.com/apexshift/atom-crafter/issues/132) on map [#123](https://github.com/apexshift/atom-crafter/issues/123).

The shortcut registry needs a rule for what belongs in it. The obvious rule is structural
and mechanically decidable: a binding is registry material if its listener is registered
on `window` or `document`, because that is what makes a keypress reach it from anywhere
in the app. We rejected it. **A binding belongs in the registry when it is a command a
user would look up — regardless of where its listener is registered, or which file it
lives in.**

The structural rule fails on the evidence. There are 56 `keydown` registrations in
`src/`, and around twenty bind on `window` or `document` while being unambiguously
widget-local: `ColorPicker`, `SpacingBox`'s scrub handler, `GradientEditor`, `ClipPath`,
`CmsView`'s stacked modal `Escape`s. Reaching for `document` is the ordinary way a React
component listens for a key while it happens to be mounted; it says nothing about whether
the binding is a command. A structural rule would sweep the entire style panel into a
panel whose whole purpose is to be the short list of things worth teaching.

The rule it replaces was worse than either: map #123 originally bucketed by **file**,
listing `electron-renderer/primitives/ui/PanelRail.jsx` among the widget-local exclusions. That file holds both a
widget and an app-wide command listener, which is the arrangement a file-level rule
cannot express. The seven left-rail panel toggles (`P`, `Z`, `⇧A`, `J`, `⌥C`, `⌥V`,
`⌥H`) were excluded by that bucketing while `showStylePanel` (`S`) and
`showSettingsPanel` (`D`) — bare-letter, app-wide, panel-switching commands, identical in
kind — were included. No defensible criterion separates them, and that asymmetry is what
exposed the rule.

## Considered options

**Structural: the listener's target decides.** Mechanically decidable, which is exactly
what a lint wants, and it needs no judgement per binding. Rejected on the evidence above:
it admits roughly twenty widget-local handlers and would have to grow an exclusion list
to keep them out — reintroducing, in the lint, the hand-maintained list that ADR-0001
removed from `Escape` handling.

**Both must hold: app-wide *and* a command.** Narrower than either alone, and it keeps
the style panel out. Rejected because the conjunction buys nothing the semantic test
doesn't already give — nothing is a command yet bound widget-locally — while costing a
carve-out for the eight native menu accelerators, which have no DOM listener at all and
would fail the structural half.

## Consequences

- **The two questions come apart, and that is the useful part.** Semantic decides
  *membership in the registry*; structural decides *what the declaration lint scans*.
  The lint's job is not to determine what is global — it is to fail when an app-wide
  listener matches a bare key that no registry command declares. `StructurePanel.jsx:121`
  is the proof they are different: arrow-key tree navigation registered on `window`, so
  the lint will see it, but an ambient convention, so it must be able to take an
  annotation rather than demand a registry entry. [#138](https://github.com/apexshift/atom-crafter/issues/138)
  on map [#134](https://github.com/apexshift/atom-crafter/issues/134) owns that mechanism and
  was blocked on this decision.
- **Membership costs judgement per binding, and there is no way around it.** The rule
  cannot be run by a machine over the source tree; the lint can only ask that *a* decision
  was made and recorded, not make it. This is the price of not admitting the style panel.
- **The seven left-rail toggles join**, taking the registry from 24 entries to 31.
- **The category list is re-cut.** A single `panels` category would hold 14 of the 31
  entries, which fails the standard the registry design already set when it declined to
  merge Editing and Structure into one 13-entry group. It splits three ways along the
  regions of the UI the user can actually point at — `leftRail` (7), `rightPanel` (3),
  `docks` (4) — taking `CATEGORIES` from 7 to 9. The names are the app's own
  (`leftTab`/`.panel left`, `rightTab`/`.panel right`, `CodeDock`/`TerminalDock`);
  "Inspector" was considered for the right panel and rejected because the word appears
  nowhere in the codebase.
- **The rail's toggles are named `toggle*`, not `show*`.** `src/App.jsx:3259` passes
  `setLeftTab((t) => (t === id ? null : id))`, so pressing `P` twice collapses the panel,
  while `S`/`D` switch the right panel with no collapsed state. The ids record the
  difference rather than smoothing it over.
- **The registry may describe code that is one commit away, but never a shipped build.**
  `⌥V` is advertised in the rail's `TABS` and does nothing — the listener handles only
  `KeyC` and `KeyH`. `toggleVariablesPanel` still enters the registry, because the fix is
  a named change in the same spec ([#129](https://github.com/apexshift/atom-crafter/issues/129))
  and the two land together. The principle is narrower than "the registry documents what
  exists": the registry and the code implementing it ship as one unit, so no released
  build contains a registry entry the app does not honour.
- **The criterion applies to bindings nobody has classified yet.** `PreviewPane.jsx:418`
  binds bare `1`/`2`/`3`/`4` on `window` to switch breakpoints — a command by this rule,
  absent from the audit inventory and never ruled either way. Carried on
  [#139](https://github.com/apexshift/atom-crafter/issues/139).
