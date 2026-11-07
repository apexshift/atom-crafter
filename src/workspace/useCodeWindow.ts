// consumer: compositor hook — code window open, edit, and commit (#705)
import { useCallback, useRef } from 'react';
import { ipc } from '../ipc/ipc.ts';
import { usePageStore } from '../page/usePageStore.ts';
import { useWorkspaceStore } from './useWorkspaceStore.ts';
import { assetRepo } from '../repos/assetRepo.ts';
import { styleRepo } from '../repos/styleRepo.ts';
import { pageRepo } from '../repos/pageRepo.ts';
import { findImportOf } from '../page/dataSuggest.js';
import type { UndoCommand } from '../page/usePageModel.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

function isPageReadResult(value: unknown): value is { editable: boolean; source: string } {
  if (!value || typeof value !== 'object') return false;
  return typeof Reflect.get(value, 'editable') === 'boolean';
}

export type CodeWindowDeps = {
  showToast: (msg: string, kind?: string) => void;
  pushCommand: (cmd: UndoCommand) => void;
  bumpHistoryTick: () => void;
};

export function useCodeWindow(deps: CodeWindowDeps): {
  openAssetFile: (params: { rel: string; name: string }) => Promise<void>;
  openSymbolFile: (name: string, frontmatterCode: string) => Promise<boolean>;
  openImportFile: (spec: string) => Promise<void>;
  setAssetFileText: (text: string) => void;
  commitCodeWin: () => Promise<void>;
} {
  const depsRef = useRef(deps);
  depsRef.current = deps;

  // Opens a public/ text file in the floating editor.
  const openAssetFile = useCallback(async ({ rel, name }: { rel: string; name: string }) => {
    const { project } = usePageStore.getState();
    if (!project) return;
    const { showToast } = depsRef.current;
    const ra = await assetRepo.readText({ projectPath: project.path, rel });
    if (!ra.ok || !isRecord(ra.value) || typeof ra.value['text'] !== 'string') {
      showToast(ra.ok ? "Couldn't read that file." : ra.error.message, 'error');
      return;
    }
    const text = ra.value['text'] as string;
    useWorkspaceStore.getState().setFileText(text);
    useWorkspaceStore.getState().setCodeWin({
      kind: 'file',
      rel,
      title: name,
      language: /\.css$/i.test(name) ? 'css' : 'javascript',
    });
  }, []);

  // Opens the file an imported symbol is defined in, on its declaration.
  // Values declared in this file's own frontmatter never come here.
  const openSymbolFile = useCallback(async (name: string, frontmatterCode: string): Promise<boolean> => {
    const { project, currentPage } = usePageStore.getState();
    if (!project) return false;
    const imp = findImportOf(frontmatterCode, name);
    if (!imp) return false;
    const { editStack: stack } = usePageStore.getState();
    const fromFile = stack[stack.length - 1]?.path || currentPage?.path;
    if (!fromFile) return false;
    const { showToast } = depsRef.current;
    const rr = await ipc.src.readSymbolSource({
      projectPath: project.path,
      fromFile,
      spec: imp.spec,
      name,
    });
    if (!rr.ok) {
      showToast(rr.error.message, 'error');
      return false;
    }
    const r = isRecord(rr.value) ? rr.value : null;
    if (!r || r['ok'] !== true || typeof r['text'] !== 'string' || typeof r['rel'] !== 'string') {
      showToast(
        r && r['reason'] === 'too-large'
          ? 'That file is too large to edit in the app.'
          : `Couldn't find where ${name} is defined (${imp.spec}).`,
        'error',
      );
      return false;
    }
    useWorkspaceStore.getState().setFileText(r['text'] as string);
    useWorkspaceStore.getState().setCodeWin({
      kind: 'file',
      area: 'src',
      rel: r['rel'] as string,
      title: r['rel'] as string,
      language: /\.css$/i.test(r['rel'] as string) ? 'css' : 'javascript',
      ...(typeof r['line'] === 'number' ? { revealLine: r['line'] as number } : {}),
    });
    return true;
  }, []);

  const openImportFile = useCallback(async (spec: string) => {
    const { project, currentPage } = usePageStore.getState();
    if (!project || !currentPage || !currentPage.path) return;
    const { showToast } = depsRef.current;
    const rp = await ipc.src.resolvePath({
      projectPath: project.path,
      fromFile: currentPage.path,
      spec,
    });
    if (!rp.ok || !rp.value?.ok) {
      showToast(`Couldn't resolve ${spec}`, 'error');
      return;
    }
    // eslint-disable-next-line local/no-unvalidated-assertion
    const rel: string = rp.value.rel as string;
    const absPath = `${project.path}/${rel}`;
    const ext = rel.slice(rel.lastIndexOf('.'));
    let text = '';
    if (ext === '.css') {
      const r = await styleRepo.readFile(absPath);
      if (!r.ok || typeof r.value?.css !== 'string') {
        showToast(`Couldn't read ${rel}`, 'error');
        return;
      }
      // eslint-disable-next-line local/no-unvalidated-assertion
      text = r.value.css as string;
    } else if (ext === '.astro') {
      const r = await pageRepo.read(absPath);
      if (!r.ok || !isPageReadResult(r.value) || typeof r.value.source !== 'string') {
        showToast(`Couldn't read ${rel}`, 'error');
        return;
      }
      text = r.value.source;
    } else {
      const r = await ipc.src.readText({ projectPath: project.path, rel });
      if (!r.ok || !isRecord(r.value) || typeof r.value['text'] !== 'string') {
        showToast(`Couldn't read ${rel}`, 'error');
        return;
      }
      text = r.value['text'] as string;
    }
    const filename = rel.slice(rel.lastIndexOf('/') + 1);
    const language = ext === '.css' ? 'css' : ext === '.astro' ? 'astro' : 'javascript';
    useWorkspaceStore.getState().setFileText(text);
    useWorkspaceStore.getState().setCodeWinBuffer(null);
    useWorkspaceStore.getState().setCodeWin({
      kind: 'file',
      rel,
      title: filename,
      language,
      staged: true,
      writeMode: ext === '.css' ? 'style' : ext === '.astro' ? 'page' : 'src',
      absPath,
    });
  }, []);

  // File edits stream to disk (debounced) — the dev server picks them up.
  const fileSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setAssetFileText = useCallback((text: string) => {
    const ws = useWorkspaceStore.getState();
    ws.setFileText(text);
    const codeWin = ws.codeWin;
    if (!codeWin || codeWin.kind !== 'file') return;
    const { rel, area } = codeWin;
    const write = area === 'src' ? ipc.src.writeText : assetRepo.writeText;
    if (fileSaveTimer.current != null) clearTimeout(fileSaveTimer.current);
    fileSaveTimer.current = setTimeout(() => {
      const proj = usePageStore.getState().project;
      if (!proj) return;
      void write({ projectPath: proj.path, rel, text }).then((r) => {
        if (!r.ok) depsRef.current.showToast(`Save failed: ${r.error.message}`, 'error');
      });
    }, 300);
  }, []);

  const commitCodeWin = useCallback(async () => {
    const ws = useWorkspaceStore.getState();
    const { codeWin, codeWinBuffer, fileText: before } = ws;
    const project = usePageStore.getState().project;
    if (!codeWin || !codeWinBuffer || !project) return;
    const { showToast, pushCommand, bumpHistoryTick } = depsRef.current;
    // eslint-disable-next-line local/no-unvalidated-assertion
    const { writeMode, rel, absPath } = codeWin as typeof codeWin & { writeMode?: string; absPath?: string };
    const text = codeWinBuffer;
    if (writeMode === 'style' && absPath) {
      const r = await styleRepo.writeFile({ filePath: absPath, css: text });
      if (!r.ok) { showToast(`Save failed: ${r.error.message}`, 'error'); return; }
      if (before !== text) {
        pushCommand({
          label: `styles in ${rel}`,
          coalesceKey: `css:${absPath}`,
          undo: async () => { await styleRepo.writeFile({ filePath: absPath, css: before }); },
          redo: async () => { await styleRepo.writeFile({ filePath: absPath, css: text }); },
        });
      }
      bumpHistoryTick();
    } else if (writeMode === 'page' && absPath) {
      const r = await pageRepo.writeRaw({ pagePath: absPath, source: text });
      if (!r.ok) { showToast(`Save failed: ${r.error.message}`, 'error'); return; }
      if (before !== text) {
        pushCommand({
          label: `code in ${rel}`,
          coalesceKey: `raw-source:${absPath}`,
          undo: async () => { await pageRepo.writeRaw({ pagePath: absPath, source: before }); },
          redo: async () => { await pageRepo.writeRaw({ pagePath: absPath, source: text }); },
        });
      }
    } else {
      const r = await ipc.src.writeText({ projectPath: project.path, rel, text });
      if (!r.ok) { showToast(`Save failed: ${r.error.message}`, 'error'); return; }
    }
    ws.setFileText(text);
    ws.setCodeWinBuffer(null);
  }, []);

  return { openAssetFile, openSymbolFile, openImportFile, setAssetFileText, commitCodeWin };
}
