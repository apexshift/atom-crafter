// The syntactic-only lint half of the #291 gate. `@ts-nocheck` is
// deliberately absent from `ban-ts-comment` here — see the comment at the
// top of scripts/ts-nocheck-ratchet.mjs for why it's policed separately.
//
// No `parserOptions.project`/`projectService` and no type-aware rule is
// enabled on purpose: this config must stay fast and dependency-free of the
// type checker, so `pnpm lint` and `pnpm typecheck` stay two independently
// useful gates rather than one slow one wearing two names.
import tseslint from 'typescript-eslint';
import noUnvalidatedAssertion from './eslint-rules/no-unvalidated-assertion.js';

export default tseslint.config(
  {
    ignores: ['dist/**', 'release/**', 'node_modules/**'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      local: { rules: { 'no-unvalidated-assertion': noUnvalidatedAssertion } },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': true,
          'ts-expect-error': true,
          // Policed by scripts/ts-nocheck-ratchet.mjs instead, so the five
          // pre-existing suppressions don't fail this rule outright.
          'ts-nocheck': false,
        },
      ],
      'local/no-unvalidated-assertion': 'error',
    },
  },
);
