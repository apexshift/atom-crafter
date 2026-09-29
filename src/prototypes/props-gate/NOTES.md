# Props gate prototype — NOTES

**Issue:** [#385 Prototype Stacki-parity props gate in Atom Crafter chrome](https://github.com/apexshift/atom-crafter/issues/385)  
**Map:** [#379 Stacki-parity props UX](https://github.com/apexshift/atom-crafter/issues/379)

## Question

Does a cheap throwaway prototype of the Stacki-parity gate feel right in Atom Crafter’s chrome?

## What to react to

1. **No Props | Content toggle** — Settings is always instance props.
2. **Prop schema** only while a component/layout file is open / drilled-in.
3. **Nested case** — while in Button.astro with Icon selected: schema stays Button; Settings shows Icon instance props.

## Variants

| Key | Name | Idea |
|---|---|---|
| A | Faithful Stacki-parity | Properties rail tab unlocks on drill-in; you open it (K). |
| B | Auto-open Properties on drill-in | Same gate; drill-in selects Properties; leave restores prior tab. |
| C | Dual-focus trail + Open schema | Nested clarity: definition › instance trail + Open schema CTA. |
| D | Ephemeral schema column | No rail tab; drill-in inserts a Prop schema column. |

## Run

```bash
pnpm props-gate:proto
```

← / → flips variants. Scenario buttons walk the gate.

## Verdict

**Keep mash-up: B + C trail/CTA.**

- **B** — Properties rail tab unlocks only while drilled into a component/layout; drill-in **auto-selects** Properties; leaving the definition restores the prior left tab.
- **C** — Settings shows a `definition › instance` trail for nested selections, plus an **Open … schema** CTA that drills into the selection’s definition.
- Settings remains instance-props only (no Props | Content toggle). Prop schema never appears for a page-selected instance without drill-in.

Recorded on [#385](https://github.com/apexshift/atom-crafter/issues/385).
