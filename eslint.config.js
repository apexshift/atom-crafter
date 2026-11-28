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

  // ─── Module size caps ──────────────────────────────────────────────────────
  // .tsx: 400 lines, .ts: 600 lines.  New files that exceed the limit fail
  // lint immediately.  Current violators are listed in the legacy-exemptions
  // block below — remove an entry once the file is split below the cap.
  {
    files: ['**/*.tsx'],
    rules: { 'max-lines': ['error', { max: 400 }] },
  },
  {
    files: ['**/*.ts'],
    rules: { 'max-lines': ['error', { max: 600 }] },
  },
  // Legacy size exemptions — each entry is explicit debt.
  {
    files: [
      // .tsx over 400 lines
      'src/style-panel/clip-path/ClipPath.tsx',
      'src/App.tsx',
      'src/style-panel/EmbedEditor.tsx',
      'src/panels/VariablesView.tsx',
      'src/style-panel/TypographySection.tsx',
      'src/panels/PropsPanel.tsx',
      'src/panels/CmsView.tsx',
      'src/panels/ContentView.tsx',
      'src/panels/PreviewPane.tsx',
      'src/style-panel/EffectsSection.tsx',
      'src/panels/PropField.tsx',
      'src/style-panel/VariableConnect.tsx',
      'src/style-panel/SpacingBox.tsx',
      'src/panels/propBindings.tsx',
      'src/panels/StructurePanel.tsx',
      'src/style-panel/BackgroundSection.tsx',
      'src/style-panel/SizeSection.tsx',
      'src/style-panel/GridSettings.tsx',
      'src/ui/RichContent.tsx',
      'src/ui/Select.tsx',
      'src/style-panel/GridControls.tsx',
      'src/panels/GitChip.tsx',
      'src/panels/PalettePanel.tsx',
      'src/panels/propAttributes.tsx',
      'src/style-panel/BordersSection.tsx',
      'src/panels/propNodeEditors.tsx',
      'src/panels/PagesPanel.tsx',
      'src/panels/AssetsPanel.tsx',
      'src/panels/HistoryPanel.tsx',
      'src/panels/FrameworkColorsTab.tsx',
      'src/ui/WelcomeBackground.tsx',
      'src/style-panel/FlexChildSection.tsx',
      'src/style-panel/LayoutSection.tsx',
      'src/style-panel/PositionSection.tsx',
      'src/panels/TerminalPane.tsx',
      'src/style-panel/SpacingSection.tsx',
      'src/style-panel/StyleCard.tsx',
      'src/style-panel/clip-path/useClipPathEditor.tsx',
      // .ts over 600 lines
      'src/page/pageModel.ts',
      'src/page/dataSuggest.ts',
      'src/style-panel/lib/embed-sources.ts',
      'src/style-panel/lib/css.ts',
      'src/style-panel/lib/selectors.ts',
      'src/icons/index.ts',
      'electron/parse/astroParser.ts',
      'electron/preload.ts',
      'electron/style/cssVars.ts',
      'electron/project/project.ts',
      'electron/preview/dev.ts',
      'electron/main.ts',
      'electron/morphClient.ts',
      'electron/preview/terminal.ts',
      'electron/parse/markdownParser.ts',
      'src/canvas/useCanvasActionHandlers.ts',
      'src/style-panel/clip-path/preview.ts',
      'src/style-panel/lib/style-model.ts',
      // test files over their respective limits
      'test/electron/component-create.test.ts',
      'test/panels/component-properties-panel.test.tsx',
      'test/ui/framework-panel.test.ts',
      'test/page/page-model.test.ts',
      'test/page/use-page-model.test.ts',
      'test/canvas/preview-wh-fields.test.tsx',
      'test/shared/use-component-properties.test.tsx',
      'test/electron/vars-view.test.ts',
      'test/shared/column-guides-canvas.test.tsx',
      'test/shared/interaction-canvas.test.tsx',
    ],
    rules: { 'max-lines': 'off' },
  },

  // ─── Layer boundary: src/ui must not import from src/panels, App.tsx, or src/ipc ──
  // The dependency runs one way: panels/style-panel import from ui, not vice versa.
  // Extend this list as other layer READMEs are written.
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../panels/**'],
              message: 'src/ui must not import from src/panels — dependency runs one way',
            },
            {
              group: ['../App', '../App.tsx'],
              message: 'src/ui must not import from App.tsx',
            },
            {
              group: ['../ipc/**'],
              message: 'src/ui must not import from src/ipc — pass the channel as a prop or callback',
            },
          ],
        },
      ],
    },
  },
  // ─── Layer boundary: main process and shared/ never import the renderer tree ──
  // src/ is not in electron-builder's build.files, and shared/ must stay loadable
  // from main (see shared/README.md). Types both sides need move to shared/ (#737).
  {
    files: ['electron/**/*.{ts,mjs}', 'shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // Relative only, so a package subpath like `pkg/src/x` isn't caught.
              group: ['../src/**', '../../src/**', '../../../src/**', '../../../../src/**'],
              message: 'electron/ and shared/ must not import from src/ — move the shared type into shared/',
            },
          ],
        },
      ],
    },
  },
  // Legacy boundary exemptions in src/ui — explicit debt, remove as imports are refactored.
  {
    files: [
      'src/ui/LinkField.tsx',    // PropValue from ../panels/propBindings.tsx
      'src/ui/managerGroups.ts', // PROP_SCHEMA_TAB from ../panels/propSchemaGate.ts
      'src/ui/AssetField.tsx',   // ipc from ../ipc/ipc
      'src/ui/CoachMark.tsx',    // ipc from ../ipc/ipc.ts
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
);
