// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BUCKETS, classifyEffects } from '../../scripts/effect-classifier.mjs';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

const CASES: Array<[string, string]> = [
  ['subscription', 'useEffect(() => ipc.cms.onChanged(load), [load]);'],
  ['dom-listener', "useEffect(() => { window.addEventListener('keydown', onKey); onClose(); }, []);"],
  ['observer', 'useEffect(() => { const ro = new ResizeObserver(measure); ro.observe(el); }, []);'],
  ['focus', 'useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);'],
  ['delay', 'useEffect(() => { const t = setTimeout(flush, 100); return () => clearTimeout(t); }, [value]);'],
  ['load', 'useEffect(() => { ipc.settings.get().then(setSettings); }, []);'],
  ['external-sync', 'useEffect(() => { frame.contentWindow?.postMessage(guides, "*"); }, [guides]);'],
  ['derive', 'useEffect(() => { if (!open) return; setQuery(""); lastRef.current = open; }, [open]);'],
  ['before-paint', 'useLayoutEffect(() => { place(menuRef.current); }, [anchor]);'],
  ['unclassified', 'useEffect(() => cancel, []);'],
];

describe('classifyEffects', () => {
  it('has one case per bucket', () => {
    expect(CASES.map(([bucket]) => bucket)).toEqual(BUCKETS);
  });

  it.each(CASES)('puts %s effects in that bucket', (bucket, source) => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'effect-classifier-'));
    makeFile('electron-renderer/a/Effect.tsx', `${source}\n`);

    expect(classifyEffects(dir).map((effect) => effect.bucket)).toEqual([bucket]);
  });

  const SYNC_CASES: Array<[string, string | null, string]> = [
    ['subscription', 'useSubscription', 'useExternalSync(() => ipc.cms.onChanged(load), [load]);'],
    ['delay', 'useDelay', 'useExternalSync(() => { const t = setTimeout(flush, 100); return () => clearTimeout(t); }, [v]);'],
    ['delay', null, 'useExternalSync(() => nextFrame(() => bodyRef.current?.scrollTo(0, 0)), [v]);'],
    ['focus', 'useFocusOnMount', 'useExternalSync(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);'],
    ['focus', null, 'useExternalSync(() => { inputRef.current?.focus(); }, [open]);'],
    ['focus', null, 'useExternalSync(() => { const prev = active(); return () => prev.focus(); }, []);'],
    ['focus', null, 'useExternalSync(() => { const v = new EditorView({}); inputRef.current?.focus(); return () => v.destroy(); }, []);'],
    ['focus', null, 'useExternalSync(() => { inputRef.current?.focus(); return nextFrame(flush); }, []);'],
    ['load', 'useLoad', 'useExternalSync(() => { ipc.rows.list().then(setRows); }, []);'],
    ['load', null, 'useExternalSync(() => { ipc.rows.list().then((r) => useRowStore.getState().setRows(r)); }, []);'],
    ['derive', 'delete', 'useExternalSync(() => { if (!open) return; setRows([]); }, [open]);'],
    ['derive', null, 'useExternalSync(() => { setInteraction("design"); }, [route]);'],
    ['external-sync', null, 'useExternalSync(() => { frame.contentWindow?.postMessage(guides, "*"); }, [guides]);'],
    ['unclassified', null, 'useExternalSync(() => cancelLive, []);'],
  ];

  it.each(SYNC_CASES)('puts a useExternalSync call in %s and suggests %s', (bucket, suggest, source) => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'effect-classifier-'));
    makeFile('electron-renderer/a/Sync.tsx', `const [rows, setRows] = useState([]);\n${source}\n`);

    expect(classifyEffects(dir).map((effect) => [effect.bucket, effect.suggest])).toEqual([[bucket, suggest]]);
  });

  it('reports file, line, hook, and deps, and skips framework', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'effect-classifier-'));
    makeFile('electron-renderer/framework/hooks.ts', 'useEffect(() => {}, []);\n');
    makeFile(
      'electron-renderer/a/Panel.tsx',
      '// useEffect(() => {}, []);\nconst x = 1;\nReact.useInsertionEffect(() => {\n  setX(1);\n});\nuseEffect(run, [a,\n  b]);\n',
    );

    expect(classifyEffects(dir)).toEqual([
      {
        file: 'electron-renderer/a/Panel.tsx',
        line: 3,
        hook: 'useInsertionEffect',
        bucket: 'derive',
        suggest: 'delete',
        deps: 'none',
      },
      {
        file: 'electron-renderer/a/Panel.tsx',
        line: 6,
        hook: 'useEffect',
        bucket: 'unclassified',
        suggest: null,
        deps: '[a, b]',
      },
    ]);
  });
});
