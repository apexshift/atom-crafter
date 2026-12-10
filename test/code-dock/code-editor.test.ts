// @vitest-environment node
// Shared CodeEditor (#347) — props-seam tests.
// Verifies the three new features (token highlights, selection-change,
// read-only) are wired up and that the theme contains no raw colour literals.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, test, expect } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const src = read('electron-renderer/primitives/ui/CodeEditor.tsx');
const themeSrc = read('electron-renderer/primitives/ui/codeTheme.ts');

describe('CodeEditor — props seam', () => {
  test('exports CodeEditorTokenHighlight type', () => {
    expect(/export type CodeEditorTokenHighlight/.test(src), 'CodeEditorTokenHighlight is exported').toBe(true);
    expect(/from: number/.test(src), 'highlight has from').toBe(true);
    expect(/to: number/.test(src), 'highlight has to').toBe(true);
    expect(/className: string/.test(src), 'highlight has className').toBe(true);
  });

  test('readOnly prop wires EditorState.readOnly and EditorView.editable', () => {
    expect(/EditorState\.readOnly\.of/.test(src), 'EditorState.readOnly.of is used').toBe(true);
    expect(/EditorView\.editable\.of/.test(src), 'EditorView.editable.of is used').toBe(true);
    expect(/readOnlyCompartment/.test(src), 'a Compartment manages read-only so it updates without recreation').toBe(true);
  });

  test('tokenHighlights prop wires Decoration.mark ranges', () => {
    expect(/Decoration\.mark/.test(src), 'Decoration.mark is used for highlights').toBe(true);
    expect(/highlightCompartment/.test(src), 'a Compartment manages highlights so they update live').toBe(true);
    expect(/Decoration\.set/.test(src), 'ranges are gathered into a Decoration.set').toBe(true);
  });

  test('onSelectionChange fires on selectionSet and pointerup events', () => {
    expect(/onSelectionChangeRef/.test(src), 'onSelectionChange is tracked via ref').toBe(true);
    expect(/u\.selectionSet/.test(src), 'selectionSet fires the callback in the update listener').toBe(true);
    expect(/pointerup/.test(src), 'pointerup fires it too (click without moving the cursor)').toBe(true);
  });

  test('theme uses no raw colour literals', () => {
    // Extract the appTheme block — from its opening call to the closing dark: true mark
    const themeStart = themeSrc.indexOf('export const appTheme = EditorView.theme(');
    const themeEnd = themeSrc.indexOf('{ dark: true }', themeStart) + '{ dark: true }'.length;
    const themeBlock = themeSrc.slice(themeStart, themeEnd);

    const hexColors = [...themeBlock.matchAll(/'#[0-9a-fA-F]{3,8}'/g)].map((m) => m[0]);
    expect(hexColors, ['appTheme has no raw hex colours — all via tokens', hexColors.join(', ')].filter(Boolean).join('\n    ')).toEqual([]);

    const rgbaColors = [...themeBlock.matchAll(/rgba?\([^)]+\)/g)].map((m) => m[0]);
    expect(rgbaColors, ['appTheme has no raw rgba() colours — all via tokens', rgbaColors.join(', ')].filter(Boolean).join('\n    ')).toEqual([]);
  });

  test('the theme and highlight have one home every editor imports from (#752)', () => {
    expect(/export const appTheme = EditorView\.theme\(/.test(themeSrc), 'codeTheme.ts defines appTheme').toBe(true);
    expect(/export const appHighlight = syntaxHighlighting\(/.test(themeSrc), 'codeTheme.ts defines appHighlight').toBe(true);
    for (const file of ['electron-renderer/primitives/ui/CodeEditor.tsx', 'electron-renderer/primitives/ui/Code.tsx', 'electron-renderer/primitives/ui/ExprInput.tsx', 'electron-renderer/primitives/ui/StyleEditor.tsx']) {
      const s = read(file);
      expect(/import \{[^}]*appTheme[^}]*appHighlight[^}]*\} from '\.\/codeTheme(\.ts|\.js)?'/.test(s), `${file} imports the theme from codeTheme`).toBe(true);
      expect(/EditorView\.theme\(|HighlightStyle\.define\(/.test(s), `${file} defines no theme or highlight of its own`).toBe(false);
      expect(/var\(--color-code-/.test(s), `${file} copies no token colours`).toBe(false);
    }
    for (const file of ['electron-renderer/primitives/ui/Code.tsx', 'electron-renderer/primitives/ui/ExprInput.tsx', 'electron-renderer/primitives/ui/StyleEditor.tsx']) {
      expect(/from '\.\/CodeEditor/.test(read(file)), `${file} does not reach into CodeEditor for chrome`).toBe(false);
    }
    const clip = read('electron-renderer/features/style-panel/clip-path/ClipPath.tsx');
    expect(/from '\.\.\/\.\.\/\.\.\/primitives\/ui\/CodeEditor(\.tsx|\.jsx)?'/.test(clip), 'ClipPath uses the shared primitive').toBe(true);
    expect(/EditorView\.theme\(|HighlightStyle\.define\(|new EditorView\(/.test(clip), 'ClipPath adds no bootstrap of its own').toBe(false);
  });

  test('Compartment from @codemirror/state can hold read-only facets', () => {
    const compartment = new Compartment();
    const state = EditorState.create({
      extensions: [
        compartment.of(EditorState.readOnly.of(true)),
      ],
    });
    expect(state.readOnly).toBe(true);

    const updated = state.update({
      effects: compartment.reconfigure(EditorState.readOnly.of(false)),
    }).state;
    expect(updated.readOnly).toBe(false);
  });
});
