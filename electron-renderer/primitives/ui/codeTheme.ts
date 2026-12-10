import { EditorView } from '@codemirror/view';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

// consumer: shared CodeMirror chrome for CodeEditor, Code, ExprInput and StyleEditor; not a widget.
//
// The one home of the app's CodeMirror look. Every CodeMirror surface in the
// app adds these two extensions, so code reads the same in the dock, a diff,
// an expression field and a style attribute — a string is the same green
// everywhere, without a second palette to keep in step. Colours come from
// tokens only; nothing here, and no editor, carries a raw colour.

export const appTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: 'transparent',
      color: 'var(--color-text-primary)',
      fontSize: '14px',
      height: '100%',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-family-mono)',
      lineHeight: '1.55',
    },
    '.cm-content': { caretColor: 'var(--color-selection-bg)', padding: '8px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-selection-bg)' },
    '&.cm-focused': { outline: 'none' },
    // The same selection as the rest of the app. CodeMirror paints its own
    // layer rather than using ::selection, so it has to be told separately or
    // code is the one place a selection looks different.
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
      { backgroundColor: 'var(--color-selection-bg)' },
    '.cm-content ::selection': { backgroundColor: 'var(--color-selection-bg)', color: 'var(--code-selection-color)' },
    '.cm-activeLine': { backgroundColor: 'var(--code-active-line-bg)' },
    // Find results. Every hit gets a quiet blue wash; the one you're ON gets
    // amber with an edge, so running through matches is a colour changing
    // places rather than a list of identical highlights to count through.
    // In the theme (not the app stylesheet) because CodeMirror's own default
    // for these ships in a base theme, which only a theme reliably outranks.
    '.cm-searchMatch': {
      backgroundColor: 'var(--code-search-match-bg)',
      borderRadius: '2px',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'var(--color-warning-bg)',
      // A ring rather than a heavier fill: CodeMirror also SELECTS the current
      // match, and two washes over each other came out a muddy third colour.
      outline: '1px solid var(--code-search-selected-outline)',
      outlineOffset: '-1px',
    },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      color: 'var(--color-text-tertiary)',
      border: 'none',
    },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--color-text-secondary)' },
    '.cm-matchingBracket': {
      backgroundColor: 'var(--code-matching-bracket-bg)',
      outline: 'none',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--code-tooltip-bg)',
      border: '1px solid var(--color-border-strong)',
      borderRadius: '6px',
    },
    '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--color-selection-bg)' },
  },
  { dark: true }
);

export const appHighlight = syntaxHighlighting(
  HighlightStyle.define(
    [
      { tag: [t.keyword, t.modifier], color: 'var(--color-code-keyword)' },
      { tag: [t.propertyName], color: 'var(--color-code-property)' },
      { tag: [t.className, t.tagName], color: 'var(--color-code-tag)' },
      { tag: [t.string, t.special(t.string)], color: 'var(--color-code-string)' },
      { tag: [t.number, t.unit, t.bool, t.null, t.atom], color: 'var(--color-code-number)' },
      { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--color-code-function)' },
      { tag: [t.variableName, t.definition(t.variableName)], color: 'var(--color-text-primary)' },
      { tag: [t.comment, t.blockComment, t.lineComment], color: 'var(--color-text-tertiary)', fontStyle: 'italic' },
      { tag: [t.operator, t.punctuation, t.separator], color: 'var(--color-code-punctuation)' },
      { tag: [t.labelName, t.attributeName], color: 'var(--color-code-property)' },
      { tag: [t.color, t.constant(t.name), t.standard(t.name)], color: 'var(--color-code-number)' },
      // Markdown: the structure of a document rather than of code. Headings
      // lead, code and links pick up the colours their kind already has
      // elsewhere in this theme, and the marks (#, *, `) stay quiet.
      { tag: [t.heading], color: 'var(--color-text-primary)', fontWeight: '600' },
      { tag: [t.emphasis], fontStyle: 'italic' },
      { tag: [t.strong], fontWeight: '600', color: 'var(--color-text-primary)' },
      { tag: [t.link, t.url], color: 'var(--color-code-function)', textDecoration: 'underline' },
      { tag: [t.monospace], color: 'var(--color-code-string)' },
      { tag: [t.quote], color: 'var(--color-text-tertiary)', fontStyle: 'italic' },
      { tag: [t.list], color: 'var(--color-code-punctuation)' },
      { tag: [t.processingInstruction], color: 'var(--color-text-tertiary)' },
    ],
    { themeType: 'dark' }
  )
);
