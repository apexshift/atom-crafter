# test/tokens/

These tests lock fluid-type checks in `electron-renderer/primitives/tokens/fluid.js` and the token linters in `electron-renderer/primitives/tokens/tokenLint`. They do not generate token files. The repo sweep only fails when a count rises past the checked-in baselines.

## What these tests lock

- `fluid.test.ts` locks `fluidCheck` and `resolveValue`. A clamp whose max is at most 2.5 times its min is ok. A larger ratio is an error. A linear term with no `rem`, or one that shrinks as the root grows, is a warning, and an error wins over that warning. A clamp with no viewport term, a plain value, an unreadable expression, and a zero viewport range are left alone. A clamp built from variables is judged after `resolveValue` substitutes them.
- `token-lint.test.ts` locks `lintTokens`, `lintTsxColors`, `lintScalePx`, and `lintWidgetTokens` on sample text. Old `--bg`, `--text`, `--border`, and `--accent` variables, and `var(--primitive-...)`, are reported in a component file and allowed in `semantic.css`. A `--color-*` token with no light override is reported only in `semantic.css`. Hex and `rgb()` colours are reported outside comments. `primitive.css` may define raw colours. Raw `px` on padding, margin, gap, and font-size is reported. `0` and `1px` are exempt. A widget stylesheet may read its own tokens and a custom property it declares. A semantic token, or another widget's token, is flagged. Consumer CSS and the global stylesheet are exempt from that widget rule.
- `token-lint-repo.test.ts` runs those linters on the real `electron-renderer/` CSS and TSX trees. Token violations must be zero. Raw colours and raw scale `px` per file must not exceed `electron-renderer/primitives/tokens/rawColorBaseline.json` and `electron-renderer/primitives/tokens/rawScalePxBaseline.json`. The sweep reaches nested files and skips prototypes.

## How it relates to neighbors

The linters read stylesheet text. They do not write it. `electron-renderer/app/styles.css` and the component CSS under `electron-renderer/` are the trees the repo test walks. A dead-selector ratchet for `electron-renderer/app/styles.css` lives in `test/style-panel/` and is a different check.
