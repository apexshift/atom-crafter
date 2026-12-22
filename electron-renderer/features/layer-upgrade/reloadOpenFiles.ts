import type { EditorPageState } from '../../../engine/page/pageModel.ts';

export function pathOwnsRel(pagePath: string, rel: string): boolean {
  return pagePath === rel || pagePath.endsWith(`/${rel}`);
}

export type LayerUpgradeReloadDeps = {
  getPagePath: () => string | null;
  readPage: (path: string) => Promise<EditorPageState>;
  setPageState: (state: NonNullable<EditorPageState>) => void;
  patchCanvas: () => void;
  getCodeWinRel: () => string | null;
  readSrcText: (rel: string) => Promise<string | null>;
  setFileText: (text: string) => void;
};

export async function reloadOpenLayerUpgradeFiles(
  deps: LayerUpgradeReloadDeps,
  rels: readonly string[],
): Promise<void> {
  const pagePath = deps.getPagePath();
  if (pagePath && rels.some((rel) => pathOwnsRel(pagePath, rel))) {
    const next = await deps.readPage(pagePath);
    if (next) {
      deps.setPageState({ ...next, dirty: false, path: pagePath });
      deps.patchCanvas();
    }
  }
  const codeRel = deps.getCodeWinRel();
  if (codeRel && rels.includes(codeRel)) {
    const text = await deps.readSrcText(codeRel);
    if (text != null) deps.setFileText(text);
  }
}
