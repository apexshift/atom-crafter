// The syntactic-only lint half of the #291 gate. `@ts-nocheck` is
// deliberately absent from `ban-ts-comment` here — see the comment at the
// top of scripts/ts-nocheck-ratchet.mjs for why it's policed separately.
//
// No `parserOptions.project`/`projectService` and no type-aware rule is
// enabled on purpose: this config must stay fast and dependency-free of the
// type checker, so `pnpm lint` and `pnpm typecheck` stay two independently
// useful gates rather than one slow one wearing two names.
import { readFileSync } from 'node:fs';
import tseslint from 'typescript-eslint';
import noDirectFsWrite from './eslint-rules/no-direct-fs-write.mjs';
import noRawTimer from './eslint-rules/no-raw-timer.mjs';
import noUnvalidatedAssertion from './eslint-rules/no-unvalidated-assertion.js';
import { filesForRule } from './scripts/exemptions.mjs';
import { BANNED_EFFECT_HOOKS, useEffectBanMessage } from './scripts/use-effect-hooks.mjs';

const useEffectMessage = useEffectBanMessage();
const bannedEffectHook = `/^(${BANNED_EFFECT_HOOKS.join('|')})$/`;

const exemptions = JSON.parse(readFileSync(new URL('./exemptions.json', import.meta.url), 'utf8'));
const maxLineExemptions = filesForRule(exemptions, 'max-lines');

const localPlugin = {
  rules: {
    'no-unvalidated-assertion': noUnvalidatedAssertion,
    'no-raw-timer': noRawTimer,
    'no-direct-fs-write': noDirectFsWrite,
  },
};

export default tseslint.config(
  {
    ignores: ['dist/**', 'release/**', 'node_modules/**', '.claude/worktrees/**'],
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
      local: localPlugin,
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

  // ─── Type-level tests ─────────────────────────────────────────────────────
  // Contract tests use `@ts-expect-error` as the assertion itself: the test
  // fails to compile if the illegal state ever becomes legal (#689 story 20).
  // Allowed in tests only, and only with a description saying what's illegal.
  {
    files: ['test/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-ignore': true,
          'ts-expect-error': 'allow-with-description',
          'ts-nocheck': false,
        },
      ],
    },
  },

  {
    files: ['electron-renderer/**/*.{ts,tsx,js,jsx}'],
    ignores: ['electron-renderer/framework/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react',
              importNames: BANNED_EFFECT_HOOKS,
              message: useEffectMessage,
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: `CallExpression[callee.name=${bannedEffectHook}]`,
          message: useEffectMessage,
        },
        {
          selector: `CallExpression[callee.type='MemberExpression'][callee.property.name=${bannedEffectHook}]`,
          message: useEffectMessage,
        },
      ],
    },
  },

  {
    files: ['electron-renderer/**/*.{ts,tsx,js,jsx}'],
    ignores: ['electron-renderer/framework/schedule.ts'],
    rules: {
      'local/no-raw-timer': 'error',
    },
  },

  {
    files: ['electron-main/**/*.{ts,tsx,js,jsx,mjs,cjs}'],
    ignores: ['electron-main/documents/**'],
    plugins: { local: localPlugin },
    rules: {
      'local/no-direct-fs-write': 'error',
    },
  },

  {
    files: ['**/*.tsx'],
    rules: { 'max-lines': ['error', { max: 400 }] },
  },
  {
    files: ['**/*.ts'],
    rules: { 'max-lines': ['error', { max: 600 }] },
  },
  ...(maxLineExemptions.length === 0
    ? []
    : [
        {
          files: maxLineExemptions,
          rules: { 'max-lines': 'off' },
        },
      ]),
);
