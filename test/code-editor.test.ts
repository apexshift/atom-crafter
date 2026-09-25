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
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'src/ui/CodeEditor.tsx'), 'utf8');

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

  test('onSelectionChange fires on selectionSet and pointer/focus events', () => {
    expect(/onSelectionChangeRef/.test(src), 'onSelectionChange is tracked via ref').toBe(true);
    expect(/u\.selectionSet/.test(src), 'selectionSet fires the callback in the update listener').toBe(true);
    expect(/pointerup/.test(src), 'pointerup fires it too (click without moving the cursor)').toBe(true);
    expect(/focus/.test(src), 'focus fires it on editor entry').toBe(true);
  });

  test('theme uses no raw colour literals', () => {
    // Extract the appTheme block — from its opening call to the closing dark: true mark
    const themeStart = src.indexOf('export const appTheme = EditorView.theme(');
    const themeEnd = src.indexOf('{ dark: true }', themeStart) + '{ dark: true }'.length;
    const themeBlock = src.slice(themeStart, themeEnd);

    const hexColors = [...themeBlock.matchAll(/'#[0-9a-fA-F]{3,8}'/g)].map((m) => m[0]);
    expect(hexColors, ['appTheme has no raw hex colours — all via tokens', hexColors.join(', ')].filter(Boolean).join('\n    ')).toEqual([]);

    const rgbaColors = [...themeBlock.matchAll(/rgba?\([^)]+\)/g)].map((m) => m[0]);
    expect(rgbaColors, ['appTheme has no raw rgba() colours — all via tokens', rgbaColors.join(', ')].filter(Boolean).join('\n    ')).toEqual([]);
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
