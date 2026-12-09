# test/shell/fixtures/

The proprietary licence text dated 11 November 2026. [stacki-mit-notice.test.ts](../stacki-mit-notice.test.ts) copies it into a temporary tree. This folder holds no test runner.

## Files

- `license-0f27e34.txt` is the all-rights-reserved licence the notice check must reject. When commit `0f27e341e10014e9de80d6a8dbbb44a8bfab62dd` is in this clone, the file must match `LICENSE` at that commit.

## How it relates to neighbors

The notice script is [scripts/check-stacki-notice.mjs](../../../scripts/check-stacki-notice.mjs). The repo [LICENSE](../../../LICENSE) is a different text. The same test expects that file to pass.
