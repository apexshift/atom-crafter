import React, { useEffect, useRef } from 'react';
import { parseLocalImports } from '../code-dock/codeDockBinding.ts';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Compartment } from '@codemirror/state';
import { keymap, Decoration, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html, htmlLanguage } from '@codemirror/lang-html';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxHighlighting, HighlightStyle, LanguageDescription, LanguageSupport } from '@codemirror/language';
import { parseMixed } from '@lezer/common';
import { search } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';

// CodeMirror 6 wrapper themed to match the app. Controlled-ish: `value` in,
// `onChange(text)` out; external value changes replace the doc only when
// they differ from the editor's current text (so typing doesn't loop).
// Key the component by node id at the call site so switching nodes resets
// history and selection.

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

// Mixed-language Astro support: TypeScript inside ---...--- frontmatter fences,
// HTML for the template section. Uses parseMixed to inject the JS parser for
// the frontmatter region without a dedicated Lezer grammar.
function astro(): LanguageSupport {
  const astroLanguage = htmlLanguage.configure({
    wrap: parseMixed((node, input) => {
      if (node.type.name !== 'Document') return null;
      const text = input.read(0, input.length);
      if (!text.startsWith('---')) return null;
      const eol = text.indexOf('\n', 3);
      if (eol === -1 || text.slice(3, eol).trim() !== '') return null;
      const close = text.indexOf('\n---', eol);
      if (close === -1) return null;
      const closeLineEnd = close + 4;
      if (closeLineEnd < text.length && text[closeLineEnd] !== '\n' && text[closeLineEnd] !== '\r') return null;
      if (close <= eol) return null; // empty frontmatter — no region to parse
      return { parser: javascriptLanguage.parser, overlay: [{ from: eol + 1, to: close }] };
    }),
  });
  return new LanguageSupport(astroLanguage, [
    javascript().support,
    html().support,
  ]);
}

export type CodeEditorTokenHighlight = {
  from: number;
  to: number;
  className: string;
};

export interface CodeEditorProps {
  id?: string | undefined;
  value?: string | undefined;
  language?: string | undefined;
  onChange?: ((text: string) => void) | undefined;
  onSave?: (() => void) | undefined;
  onSelectionChange?: ((position: number) => void) | undefined;
  revealLine?: number | undefined;
  tokenHighlights?: CodeEditorTokenHighlight[] | undefined;
  readOnly?: boolean | undefined;
  ariaLabel?: string | undefined;
  className?: string | undefined;
  onImportClick?: ((path: string) => void) | undefined;
}

function buildImportDecorations(source: string): DecorationSet {
  const imports = parseLocalImports(source);
  if (!imports.length) return Decoration.none;
  return Decoration.set(
    imports.map(({ from, to }) => Decoration.mark({ class: 'cm-local-import' }).range(from, to)),
    true,
  );
}

const importLinkPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildImportDecorations(view.state.doc.toString());
    }
    update(update: ViewUpdate) {
      if (update.docChanged) {
        this.decorations = buildImportDecorations(update.state.doc.toString());
      }
    }
  },
  { decorations: (v) => v.decorations },
);

function buildHighlightExt(highlights: CodeEditorTokenHighlight[], docLength: number) {
  const ranges = highlights
    .filter((h) => h.from >= 0 && h.to > h.from && h.to <= docLength)
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .map((h) => Decoration.mark({ class: h.className }).range(h.from, h.to));
  return ranges.length ? EditorView.decorations.of(Decoration.set(ranges, true)) : [];
}

export default function CodeEditor({
  id,
  value,
  language,
  onChange,
  onSave,
  onSelectionChange,
  revealLine,
  tokenHighlights,
  readOnly,
  ariaLabel,
  className,
  onImportClick,
}: CodeEditorProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onSelectionChangeRef = useRef(onSelectionChange);
  onSelectionChangeRef.current = onSelectionChange;
  const highlightCompartmentRef = useRef(new Compartment());
  const readOnlyCompartmentRef = useRef(new Compartment());
  const onImportClickRef = useRef(onImportClick);
  onImportClickRef.current = onImportClick;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const lang =
      language === 'css'
        ? css()
        : language === 'astro'
          ? astro()
          : language === 'html'
          ? // Astro markup is mostly HTML tags/attrs; matchClosingTags off so
            // incomplete mid-edit markup does not fight the cursor.
            html({ matchClosingTags: false })
          : language === 'markdown'
            ? // GFM as the base, and the languages a fenced block is likely to
              // hold. An .mdx body's imports and JSX read as prose to the
              // markdown parser — the headings, fences, links and emphasis
              // around them are what there is to colour, and the alternative
              // (a JS parser over a document that is mostly prose) colours the
              // prose wrongly instead.
              markdown({
                base: markdownLanguage,
                codeLanguages: [
                  LanguageDescription.of({ name: 'css', extensions: ['css'], load: async () => css() }),
                  LanguageDescription.of({
                    name: 'javascript',
                    alias: ['js', 'jsx', 'ts', 'tsx', 'typescript'],
                    extensions: ['js', 'ts'],
                    load: async () => javascript({ typescript: true, jsx: true }),
                  }),
                ],
              })
            : javascript({ typescript: true });

    const highlightCompartment = highlightCompartmentRef.current;
    const readOnlyCompartment = readOnlyCompartmentRef.current;

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value ?? '',
        extensions: [
          basicSetup,
          // CodeMirror 6 leaves Tab for focus movement. In a code pane Tab
          // should indent (and Shift-Tab outdent), matching the style-panel editor.
          keymap.of([
            indentWithTab,
            { key: 'Mod-s', run: () => { onSaveRef.current?.(); return true; } },
          ]),
          // ⌘F opens at the TOP of the editor. The panel takes a couple of rows
          // wherever it goes; at the bottom it lands over the end of the file,
          // which is where a search that has run puts you.
          search({ top: true }),
          lang,
          appTheme,
          appHighlight,
          readOnlyCompartment.of([
            EditorState.readOnly.of(!!readOnly),
            EditorView.editable.of(!readOnly),
          ]),
          highlightCompartment.of(buildHighlightExt(tokenHighlights ?? [], (value ?? '').length)),
          importLinkPlugin,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current?.(u.state.doc.toString());
            if (u.selectionSet) onSelectionChangeRef.current?.(u.state.selection.main.head);
          }),
          EditorView.domEventHandlers({
            pointerup: (_event, view) => {
              window.requestAnimationFrame(() =>
                onSelectionChangeRef.current?.(view.state.selection.main.head)
              );
              return false;
            },
            click: (event, view) => {
              if (!event.metaKey || !onImportClickRef.current) return false;
              const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
              if (pos === null) return false;
              const source = view.state.doc.toString();
              const match = parseLocalImports(source).find((imp) => pos >= imp.from && pos <= imp.to);
              if (!match) return false;
              event.preventDefault();
              onImportClickRef.current(match.path);
              return true;
            },
          }),
        ],
      }),
    });
    viewRef.current = view;

    const onMetaDown = (e: KeyboardEvent) => {
      if (e.key === 'Meta' && onImportClickRef.current) host.classList.add('meta-held');
    };
    const onMetaUp = (e: KeyboardEvent) => {
      if (e.key === 'Meta') host.classList.remove('meta-held');
    };
    // widget-local: tracks Cmd hold to underline followable imports; never matched by the command registry
    window.addEventListener('keydown', onMetaDown);
    window.addEventListener('keyup', onMetaUp);
    // eslint-disable-next-line local/no-unvalidated-assertion
    window.addEventListener('blur', onMetaUp as EventListener);


    return () => {
      window.removeEventListener('keydown', onMetaDown);
      window.removeEventListener('keyup', onMetaUp);
      // eslint-disable-next-line local/no-unvalidated-assertion
      window.removeEventListener('blur', onMetaUp as EventListener);
      view.destroy();
      viewRef.current = null;
    };

  }, [language]);

  // Apply external value changes (file reloads, undo from app level).
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cur = view.state.doc.toString();
    if ((value ?? '') !== cur) {
      view.dispatch({ changes: { from: 0, to: cur.length, insert: value ?? '' } });
    }
  }, [value]);

  // Open on a particular line — the declaration you asked to edit, rather than
  // the top of a file you then have to search.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !revealLine) return;
    const line = view.state.doc.line(Math.max(1, Math.min(revealLine, view.state.doc.lines)));
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
    });
    view.focus();
  }, [revealLine, value]);

  // Update read-only mode without recreating the editor.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartmentRef.current.reconfigure([
        EditorState.readOnly.of(!!readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  // Update token highlight decorations when highlights or doc length changes.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: highlightCompartmentRef.current.reconfigure(
        buildHighlightExt(tokenHighlights ?? [], view.state.doc.length)
      ),
    });
  }, [tokenHighlights, value]);

  const hostClass = ['cm-host', className].filter(Boolean).join(' ');
  return <div ref={hostRef} id={id} className={hostClass} aria-label={ariaLabel} />;
}
