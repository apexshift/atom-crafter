# test/eslint-rules/

This test locks the ESLint rule in `eslint-rules/no-unvalidated-assertion.js`. A type assertion is allowed only after a guard on that same value. The rule does not ban `as const`.

## What these tests lock

- `no-unvalidated-assertion.test.ts` runs the rule through `RuleTester`. A `typeof` check, an `instanceof` check, `Array.isArray`, a null check, a type-predicate ternary, and `as const` are valid. A bare `as` assertion, an angle-bracket assertion, a guard of the wrong type, and a guard on a different variable are reported as `unvalidated`.

## How it relates to neighbors

`pnpm lint` loads this rule from `eslint.config.js`. The count of assertions that still fail it is a separate ratchet under `scripts/`, covered from `test/scripts/`.
