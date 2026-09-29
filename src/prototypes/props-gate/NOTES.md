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

_Waiting on human reaction: keep / adjust / reject (and which variant or mash-up)._
