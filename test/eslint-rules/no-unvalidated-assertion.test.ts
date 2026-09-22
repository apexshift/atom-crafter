// @vitest-environment node
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import rule from '../../eslint-rules/no-unvalidated-assertion.js';

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: false } },
  },
});

ruleTester.run('no-unvalidated-assertion', rule, {
  valid: [
    'const n = x as const;',
    "function f(x: unknown) { if (typeof x === 'string') { return x as string; } }",
    "function f(x: unknown) { if (typeof x !== 'string') { return; } return x as string; }",
    'function f(x: unknown) { if (x instanceof Error) { return x as Error; } }',
    'function f(x: unknown) { if (Array.isArray(x)) { return x as unknown[]; } }',
    "function f(x: unknown) { if (typeof x === 'string' && x.length > 0) { return x as string; } }",
    'function f(x: unknown) { return isFoo(x) ? (x as Foo) : null; }',
    'function f(x: unknown) { if (x == null) { return; } return x as object; }',
    "function f(x: unknown) { return typeof x === 'string' && (x as string).length > 0; }",
  ],
  invalid: [
    {
      code: 'function f(x: unknown) { return x as string; }',
      errors: [{ messageId: 'unvalidated' }],
    },
    {
      code: '<string>x;',
      errors: [{ messageId: 'unvalidated' }],
    },
    {
      code: "function f(x: unknown) { if (typeof x === 'number') { return; } return x as string; }",
      errors: [{ messageId: 'unvalidated' }],
    },
    {
      code: 'function f(x: unknown, y: unknown) { if (x instanceof Error) { return y as Error; } }',
      errors: [{ messageId: 'unvalidated' }],
    },
  ],
});
