// @vitest-environment node
// The token lint's scanner (#243) — every rule against fixture source text,
// never against the repo. Pointing it at the real trees is the next ticket.

import { describe, expect, test } from 'vitest';
import { lintScalePx, lintWidgetTokens, lintTokens, lintTsxColors } from '../../electron-renderer/primitives/tokens/tokenLint';

const SEMANTIC = 'electron-renderer/primitives/tokens/semantic.css';
const COMPONENT = 'electron-renderer/primitives/ui/Button.css';

describe('token lint — no-old-tokens', () => {
  test('var(--bg...) in a component file is reported', () => {
    const problems = lintTokens(COMPONENT, `.btn { background: var(--bg-surface); }`);
    expect(problems).toHaveLength(1);
    expect(problems[0].rule).toBe('no-old-tokens');
    expect(problems[0].filename).toBe(COMPONENT);
    expect(problems[0].line).toBe(1);
    expect(problems[0].message).toContain('--bg-surface');
  });

  test('var(--text-...) in a component file is reported', () => {
    const problems = lintTokens(COMPONENT, `.btn { color: var(--text-primary); }`);
    expect(problems[0].rule).toBe('no-old-tokens');
    expect(problems[0].message).toContain('--text-primary');
  });

  test('var(--border...) in a component file is reported', () => {
    const problems = lintTokens(COMPONENT, `.btn { border-color: var(--border-default); }`);
    expect(problems[0].rule).toBe('no-old-tokens');
  });

  test('var(--accent...) in a component file is reported', () => {
    const problems = lintTokens(COMPONENT, `.btn { color: var(--accent-primary); }`);
    expect(problems[0].rule).toBe('no-old-tokens');
  });

  test('each old-layer usage on its own line is reported at the correct line', () => {
    const source = [
      `.btn {`,
      `  background: var(--bg-surface);`,
      `  color: var(--text-primary);`,
      `}`,
    ].join('\n');
    const problems = lintTokens(COMPONENT, source);
    expect(problems).toHaveLength(2);
    expect(problems[0].line).toBe(2);
    expect(problems[1].line).toBe(3);
  });

  test('old-token usage in semantic.css is allowed', () => {
    const problems = lintTokens(SEMANTIC, `--color-bg: var(--bg-surface);`);
    expect(problems.filter((p) => p.rule === 'no-old-tokens')).toEqual([]);
  });

  test('modern semantic token usage is not flagged', () => {
    const problems = lintTokens(COMPONENT, `.btn { color: var(--color-text-primary); }`);
    expect(problems.filter((p) => p.rule === 'no-old-tokens')).toEqual([]);
  });
});

describe('token lint — no-raw-primitives', () => {
  test('var(--primitive-...) in a component file is reported', () => {
    const problems = lintTokens(COMPONENT, `.btn { color: var(--primitive-blue-500); }`);
    expect(problems).toHaveLength(1);
    expect(problems[0].rule).toBe('no-raw-primitives');
    expect(problems[0].filename).toBe(COMPONENT);
    expect(problems[0].line).toBe(1);
    expect(problems[0].message).toContain('--primitive-blue-500');
  });

  test('each primitive usage is reported at the correct line', () => {
    const source = [
      `.a { color: var(--primitive-red-100); }`,
      `.b { background: var(--primitive-gray-900); }`,
    ].join('\n');
    const problems = lintTokens(COMPONENT, source);
    expect(problems).toHaveLength(2);
    expect(problems[0].line).toBe(1);
    expect(problems[1].line).toBe(2);
  });

  test('var(--primitive-...) in semantic.css is allowed', () => {
    const problems = lintTokens(SEMANTIC, `--color-bg: var(--primitive-gray-50);`);
    expect(problems.filter((p) => p.rule === 'no-raw-primitives')).toEqual([]);
  });
});

describe('token lint — light-coverage', () => {
  test('a --color-* token with no light override is reported', () => {
    const source = [
      `:root {`,
      `  --color-bg-surface: #1a1a1a;`,
      `  --color-text-primary: #ffffff;`,
      `}`,
      `@media (prefers-color-scheme: light) {`,
      `  :root {`,
      `    --color-bg-surface: #ffffff;`,
      `  }`,
      `}`,
    ].join('\n');
    const problems = lintTokens(SEMANTIC, source);
    const coverage = problems.filter((p) => p.rule === 'light-coverage');
    expect(coverage).toHaveLength(1);
    expect(coverage[0].message).toContain('--color-text-primary');
  });

  test('reports the line where the token is defined', () => {
    const source = [
      `:root {`,
      `  --color-bg-surface: #1a1a1a;`,
      `}`,
      `@media (prefers-color-scheme: light) {`,
      `  :root {}`,
      `}`,
    ].join('\n');
    const problems = lintTokens(SEMANTIC, source);
    const coverage = problems.filter((p) => p.rule === 'light-coverage');
    expect(coverage[0].line).toBe(2);
  });

  test('passes when every --color-* token has a light override', () => {
    const source = [
      `:root {`,
      `  --color-bg-surface: #1a1a1a;`,
      `  --color-text-primary: #ffffff;`,
      `}`,
      `@media (prefers-color-scheme: light) {`,
      `  :root {`,
      `    --color-bg-surface: #ffffff;`,
      `    --color-text-primary: #000000;`,
      `  }`,
      `}`,
    ].join('\n');
    const problems = lintTokens(SEMANTIC, source);
    expect(problems.filter((p) => p.rule === 'light-coverage')).toEqual([]);
  });

  test('light-coverage only runs on semantic.css, not component files', () => {
    const source = [
      `:root { --color-bg: #000; }`,
      `@media (prefers-color-scheme: light) {}`,
    ].join('\n');
    const problems = lintTokens(COMPONENT, source);
    expect(problems.filter((p) => p.rule === 'light-coverage')).toEqual([]);
  });

  test('non --color-* tokens in semantic.css do not need a light override', () => {
    const source = [
      `:root {`,
      `  --spacing-md: 8px;`,
      `  --color-bg-surface: #1a1a1a;`,
      `}`,
      `@media (prefers-color-scheme: light) {`,
      `  :root { --color-bg-surface: #fff; }`,
      `}`,
    ].join('\n');
    const problems = lintTokens(SEMANTIC, source);
    expect(problems.filter((p) => p.rule === 'light-coverage')).toEqual([]);
  });

  test('multiple missing light overrides are all reported', () => {
    const source = [
      `:root {`,
      `  --color-a: #000;`,
      `  --color-b: #111;`,
      `  --color-c: #222;`,
      `}`,
      `@media (prefers-color-scheme: light) {`,
      `  :root { --color-a: #fff; }`,
      `}`,
    ].join('\n');
    const problems = lintTokens(SEMANTIC, source);
    const coverage = problems.filter((p) => p.rule === 'light-coverage');
    expect(coverage).toHaveLength(2);
    expect(coverage.map((p) => p.message)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('--color-b'),
        expect.stringContaining('--color-c'),
      ])
    );
  });
});

describe('token lint — no-raw-colors', () => {
  const raw = (filename: string, source: string) =>
    lintTokens(filename, source).filter((p) => p.rule === 'no-raw-colors');

  test('a hex colour in a component file is reported', () => {
    const problems = raw(COMPONENT, `.btn { color: #fff; }`);
    expect(problems).toHaveLength(1);
    expect(problems[0].line).toBe(1);
    expect(problems[0].message).toContain('#fff');
  });

  test('rgb() and rgba() are reported', () => {
    expect(raw(COMPONENT, `.a { color: rgb(0, 0, 0); }`)).toHaveLength(1);
    expect(raw(COMPONENT, `.a { color: rgba(0, 0, 0, 0.5); }`)).toHaveLength(1);
  });

  test('a colour in a comment is ignored, including multi-line comments', () => {
    const source = ['/* was #fff */', '/*', ' rgba(0,0,0,.5)', '*/', '.a { color: var(--color-text); }'].join('\n');
    expect(raw(COMPONENT, source)).toEqual([]);
  });

  test('a colour after a closed comment on the same line is still reported', () => {
    expect(raw(COMPONENT, `.a { color: /* x */ #abcdef; }`)).toHaveLength(1);
  });

  test('id selectors and url(#id) refs are not colours', () => {
    expect(raw(COMPONENT, ['#add {', '  color: var(--color-text);', '}', '.a { fill: url(#fade); }'].join('\n'))).toEqual([]);
  });

  test('primitive.css may define raw colours', () => {
    expect(raw('electron-renderer/primitives/tokens/primitive.css', `--primitive-gray-1: #111;`)).toEqual([]);
  });
});

describe('token lint — no-raw-colors in TSX', () => {
  const tsx = (source: string) => lintTsxColors('electron-renderer/primitives/ui/Thing.tsx', source);

  test('hex, rgb() and rgba() in style objects and themes are reported', () => {
    expect(tsx(`<Icon style={{ color: '#79e09c' }} />`)).toHaveLength(1);
    expect(tsx(`const t = { a: 'rgba(0, 153, 255, 0.2)', b: 'rgb(1,2,3)' };`)).toHaveLength(2);
  });

  test('reports the line number and colour', () => {
    const [p] = tsx(['const a = 1;', `const b = '#abc';`].join('\n'));
    expect(p.line).toBe(2);
    expect(p.rule).toBe('no-raw-colors');
    expect(p.message).toContain('#abc');
  });

  test('comments are ignored, including issue refs and block comments', () => {
    const source = ['// see #123 and #fff', '/* rgba(0,0,0,.5)', ' #abcdef */', '{/* #000 */}', `const a = 'var(--color-text)';`].join('\n');
    expect(tsx(source)).toEqual([]);
  });

  test('// inside a string is not a comment', () => {
    expect(tsx(`const a = 'http://x' + '#fff';`)).toHaveLength(1);
  });

  test('user-data exemptions: marker comment and placeholder text', () => {
    expect(tsx(`const v = x ?? '#000000'; // token-lint: user-data`)).toEqual([]);
    expect(tsx(`<input placeholder="rgba(0, 0, 0, 0.5)" />`)).toEqual([]);
    expect(tsx(`<input placeholder="#000" style={{ color: '#fff' }} />`)).toHaveLength(1);
  });
});

describe('token lint — no-raw-scale-px', () => {
  const lint = (css: string) => lintScalePx(COMPONENT, css);

  test('raw px in padding, margin, gap and font-size is reported', () => {
    for (const decl of ['padding: 8px', 'margin-top: 12px', 'gap: 4px', 'column-gap: 6px', 'font-size: 13px', 'padding-inline: 2px']) {
      const problems = lint(`.a {\n  ${decl};\n}`);
      expect(problems, decl).toHaveLength(1);
      expect(problems[0].rule).toBe('no-raw-scale-px');
      expect(problems[0].line).toBe(2);
    }
  });

  test('a shorthand with several px values is one problem', () => {
    expect(lint('.a {\n  padding: 4px 8px;\n}')).toHaveLength(1);
  });

  test('0 and 1px hairlines are exempt', () => {
    expect(lint('.a {\n  padding: 0;\n  margin: 0px 1px;\n  gap: 1px;\n}')).toEqual([]);
  });

  test('sub-pixel values other than 1px are reported', () => {
    expect(lint('.a {\n  padding: 0.5px;\n}')).toHaveLength(1);
  });

  test('multi-line comments are ignored', () => {
    expect(lint('.a {\n  /* old:\n     padding: 8px; */\n  color: red;\n}')).toEqual([]);
  });

  test('scale tokens are not flagged', () => {
    expect(lint('.a {\n  padding: var(--space-2) var(--space-4);\n  font-size: var(--font-size-sm);\n}')).toEqual([]);
  });

  test('other properties are not checked', () => {
    const css = '.a {\n  width: 240px;\n  top: 8px;\n  border-radius: 6px;\n  z-index: 10;\n  box-shadow: 0 2px 4px #000;\n  --space-2: 8px;\n  --card-padding: 12px;\n}';
    expect(lint(css)).toEqual([]);
  });

  test('comments are ignored', () => {
    expect(lint('.a {\n  /* padding: 8px; */\n  color: red;\n}')).toEqual([]);
  });
});

describe('token lint — widget-own-tokens', () => {
  const WIDGET = 'electron-renderer/primitives/ui/Dropdown.css';

  test('a widget referencing its own component tokens passes', () => {
    const css = `.dd { background: var(--dropdown-trigger-bg); color: var(--dropdown-option-color, var(--dropdown-fallback)); }`;
    expect(lintWidgetTokens(WIDGET, css)).toEqual([]);
  });

  test('a semantic token in a widget stylesheet is flagged', () => {
    const problems = lintWidgetTokens(WIDGET, `.dd {\n  color: var(--color-text-primary);\n}`);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ rule: 'widget-own-tokens', filename: WIDGET, line: 2 });
    expect(problems[0].message).toContain('--color-text-primary');
  });

  test("another widget's token is flagged, and a shared prefix is not enough", () => {
    expect(lintWidgetTokens(WIDGET, `.dd { color: var(--modal-bg); }`)).toHaveLength(1);
    expect(lintWidgetTokens(WIDGET, `.dd { color: var(--dropdownish-bg); }`)).toHaveLength(1);
  });

  test('a token nested in a fallback is checked', () => {
    expect(lintWidgetTokens(WIDGET, `.dd { color: var(--dropdown-x, var(--color-danger)); }`)).toHaveLength(1);
  });

  test('a custom property the file declares itself may be read', () => {
    expect(lintWidgetTokens(WIDGET, `.dd { --pos: 4px; left: var(--pos); }`)).toEqual([]);
  });

  test('multi-word widget names map to kebab-case prefixes', () => {
    expect(lintWidgetTokens('electron-renderer/primitives/ui/ConfirmDialog.css', `.c { color: var(--confirm-dialog-bg); }`)).toEqual([]);
    expect(lintWidgetTokens('electron-renderer/primitives/ui/ConfirmDialog.css', `.c { color: var(--modal-bg); }`)).toHaveLength(1);
  });

  test('comments are ignored', () => {
    expect(lintWidgetTokens(WIDGET, `/* var(--color-x) */ .dd { color: var(--dropdown-a); }`)).toEqual([]);
  });

  test('consumer CSS and the global stylesheet are exempt', () => {
    const css = `.p { color: var(--color-text-primary); }`;
    expect(lintWidgetTokens('electron-renderer/panels/SettingsPane.css', css)).toEqual([]);
    expect(lintWidgetTokens('electron-renderer/app/styles.css', css)).toEqual([]);
  });
});
