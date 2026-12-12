// consumer: IDE shell Monaco surface (#591) — raw monaco-editor, no React CDN wrapper.

import './monaco-env.ts';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import * as monaco from 'monaco-editor';
import 'monaco-editor/min/vs/editor/editor.main.css';
import { registerAstroLanguage } from './astroLanguage.ts';
import { attachAstroMarkers } from './astroMarkers.ts';
import { attachHtmlMarkers } from './htmlMarkers.ts';
import { registerImportLinks } from './importLinkProvider.ts';
import type { ImportAliases } from './importLinks.ts';
import { useExternalSync } from '../../framework/index.ts';

registerAstroLanguage(monaco);

const importLinks = registerImportLinks(monaco);

export type MonacoCursor = { line: number; column: number };

export type MonacoEditorHandle = {
  reveal(line: number, column: number): void;
};

export type MonacoEditorProps = {
  path: string | null;
  value: string;
  language: string;
  onChange: (text: string) => void;
  onCursorChange?: (cursor: MonacoCursor) => void;
  onSave?: () => void;
  /** Cmd+click on an import specifier (absolute importing path, raw specifier). */
  onOpenImport?: (fromPath: string, specifier: string) => void;
  /** tsconfig `paths`, so alias imports (`@/…`) are linked too. */
  importAliases?: ImportAliases | null;
  onMarkersChange?: (markers: monaco.editor.IMarker[]) => void;
};

function prefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
}

function applyTheme() {
  monaco.editor.setTheme(prefersDark() ? 'vs-dark' : 'vs');
}



const MonacoEditor = forwardRef<MonacoEditorHandle, MonacoEditorProps>(function MonacoEditor({
  path,
  value,
  language,
  onChange,
  onCursorChange,
  onSave,
  onOpenImport,
  importAliases = null,
  onMarkersChange,
}, ref) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const modelRef = useRef<monaco.editor.ITextModel | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCursorRef = useRef(onCursorChange);
  onCursorRef.current = onCursorChange;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onOpenImportRef = useRef(onOpenImport);
  onOpenImportRef.current = onOpenImport;
  const onMarkersChangeRef = useRef(onMarkersChange);
  onMarkersChangeRef.current = onMarkersChange;
  // Suppress echoing editor→parent→editor while applying an external value.
  const applyingRef = useRef(false);

  useImperativeHandle(ref, () => ({
    reveal(line, column) {
      const editor = editorRef.current;
      if (!editor) return;
      const pos = { lineNumber: line, column };
      editor.setPosition(pos);
      editor.revealPositionInCenterIfOutsideViewport(pos);
      editor.focus();
    },
  }));

  useExternalSync(() => {
    const host = hostRef.current;
    if (!host) return;

    applyTheme();
    const editor = monaco.editor.create(host, {
      value: '',
      language: 'plaintext',
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 13,
      fontFamily: 'var(--font-family-mono)',
      scrollBeyondLastLine: false,
      renderLineHighlight: 'line',
      padding: { top: 8 },
    });
    editorRef.current = editor;

    const subContent = editor.onDidChangeModelContent(() => {
      if (applyingRef.current) return;
      const text = editor.getValue();
      onChangeRef.current(text);
    });
    const subCursor = editor.onDidChangeCursorPosition((e) => {
      onCursorRef.current?.({
        line: e.position.lineNumber,
        column: e.position.column,
      });
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveRef.current?.();
    });
    const subMarkers = monaco.editor.onDidChangeMarkers(() => {
      // Exclude shadow models (file:///shadow/…) — their markers are already
      // remapped onto the real Astro model by attachAstroMarkers.
      const all = monaco.editor.getModelMarkers({});
      onMarkersChangeRef.current?.(all.filter((m) => !m.resource.path.startsWith('/shadow/')));
    });

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => applyTheme();
    mq.addEventListener('change', onScheme);

    return () => {
      mq.removeEventListener('change', onScheme);
      subContent.dispose();
      subCursor.dispose();
      subMarkers.dispose();
      modelRef.current?.dispose();
      modelRef.current = null;
      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  // Import links route here; a new alias set relinks open editors.
  useExternalSync(
    () =>
      importLinks.setTarget({
        open: (fromPath, specifier) => onOpenImportRef.current?.(fromPath, specifier),
        aliases: importAliases,
      }),
    [importAliases],
  );

  // Path / language → model swap. Value sync when parent text differs.
  useExternalSync(() => {
    const editor = editorRef.current;
    if (!editor) return;

    if (!path) {
      applyingRef.current = true;
      editor.setModel(null);
      modelRef.current?.dispose();
      modelRef.current = null;
      applyingRef.current = false;
      return;
    }

    const uri = monaco.Uri.file(path);
    let model = monaco.editor.getModel(uri);
    if (!model) {
      model = monaco.editor.createModel(value, language, uri);
    } else {
      monaco.editor.setModelLanguage(model, language);
      if (model.getValue() !== value) {
        applyingRef.current = true;
        model.setValue(value);
        applyingRef.current = false;
      }
    }
    modelRef.current = model;
    if (editor.getModel() !== model) editor.setModel(model);

    const pos = editor.getPosition();
    if (pos) {
      onCursorRef.current?.({ line: pos.lineNumber, column: pos.column });
    }
  }, [path, language, value]);

  // Astro frontmatter diagnostics: shadow TS model → remap markers to real file.
  // importAliases is included so path-alias changes reconfigure the TS worker.
  useExternalSync(() => {
    if (language !== 'astro') return;
    const model = modelRef.current;
    if (!model) return;
    const disposable = attachAstroMarkers(monaco, model, importAliases);
    return () => disposable.dispose();
  }, [path, language, importAliases]);

  // HTML structural diagnostics: validate open/close tag structure.
  useExternalSync(() => {
    if (language !== 'html' && language !== 'astro') return;
    const model = modelRef.current;
    if (!model) return;
    const disposable = attachHtmlMarkers(monaco, model);
    return () => disposable.dispose();
  }, [path, language]);

  return <div className="ide-monaco" ref={hostRef} />;
});

export default MonacoEditor;
