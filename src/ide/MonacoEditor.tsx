// consumer: IDE shell Monaco surface (#591) — raw monaco-editor, no React CDN wrapper.

import './monaco-env.ts';
import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
import 'monaco-editor/min/vs/editor/editor.main.css';
import { registerAstroLanguage } from './astroLanguage.ts';
import { findImportSpecifiers } from './importLinks.ts';

registerAstroLanguage(monaco);

// Cmd+click an import: relative / root-relative specifiers become links in a
// private scheme; the opener hands them to whichever editor is mounted, which
// resolves them against disk (IdeShell tries candidates in order).
const IMPORT_LINK_SCHEME = 'atomcrafter-import';
let openImport: ((fromPath: string, specifier: string) => void) | null = null;

monaco.languages.registerLinkProvider(['astro', 'typescript', 'javascript'], {
  provideLinks(model) {
    const links = findImportSpecifiers(model.getValue()).map((s) => {
      const a = model.getPositionAt(s.start);
      const b = model.getPositionAt(s.end);
      return {
        range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column),
        url: monaco.Uri.from({ scheme: IMPORT_LINK_SCHEME, path: model.uri.path, query: s.specifier }),
        tooltip: `Open ${s.specifier}`,
      };
    });
    return { links };
  },
});

monaco.editor.registerLinkOpener({
  open(resource) {
    if (resource.scheme !== IMPORT_LINK_SCHEME) return false;
    openImport?.(resource.path, resource.query);
    return true;
  },
});

export type MonacoCursor = { line: number; column: number };

export type MonacoEditorProps = {
  path: string | null;
  value: string;
  language: string;
  onChange: (text: string) => void;
  onCursorChange?: (cursor: MonacoCursor) => void;
  onSave?: () => void;
  /** Cmd+click on an import specifier (absolute importing path, raw specifier). */
  onOpenImport?: (fromPath: string, specifier: string) => void;
};

function prefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
}

function applyTheme() {
  monaco.editor.setTheme(prefersDark() ? 'vs-dark' : 'vs');
}



export default function MonacoEditor({
  path,
  value,
  language,
  onChange,
  onCursorChange,
  onSave,
  onOpenImport,
}: MonacoEditorProps) {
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
  // Suppress echoing editor→parent→editor while applying an external value.
  const applyingRef = useRef(false);

  useEffect(() => {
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
    const handleImport = (fromPath: string, specifier: string) =>
      onOpenImportRef.current?.(fromPath, specifier);
    openImport = handleImport;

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

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => applyTheme();
    mq.addEventListener('change', onScheme);

    return () => {
      if (openImport === handleImport) openImport = null;
      mq.removeEventListener('change', onScheme);
      subContent.dispose();
      subCursor.dispose();
      modelRef.current?.dispose();
      modelRef.current = null;
      editor.dispose();
      editorRef.current = null;
    };
  }, []);

  // Path / language → model swap. Value sync when parent text differs.
  useEffect(() => {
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

  return <div className="ide-monaco" ref={hostRef} />;
}
