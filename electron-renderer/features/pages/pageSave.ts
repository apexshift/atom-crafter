import type { PageModel } from '../../../engine/page/pageModel.ts';
import { pageRepo } from '../../platform/pageRepo.ts';
import { digestForWrite, type SaveFailure } from '../../platform/writeDigest.ts';
import { settleConflict } from '../../primitives/ui/chooseWriteConflict.tsx';
import type { WriteConflict } from '../../../shared/ipcContracts.ts';
import { editPage } from '../../../engine/edit/editPage.ts';
import type { Intent } from '../../../engine/edit/intent.ts';

export type PageSaveResult =
  | { ok: true; source: string; digest: string }
  | WriteConflict
  | SaveFailure;

export type SourceSaveResult =
  | { ok: true; digest: string }
  | WriteConflict
  | SaveFailure;

export type OpenSave =
  | { kind: 'page'; path: string; source: string; digest: string; model: PageModel }
  | { kind: 'source'; path: string; digest: string }
  | { kind: 'none' };

type OpenState = {
  path?: string;
  editable: boolean;
  model?: PageModel;
  source?: string;
  digest?: string;
};

const setPage = (model: PageModel): Intent[] => [{ kind: 'set-page', model }];

export async function persistPage(
  pagePath: string,
  model: PageModel,
  baseDigest: string | null,
): Promise<PageSaveResult> {
  const base = digestForWrite(baseDigest);
  if (!base.ok) return base;
  const r = await pageRepo.write({ pagePath, intents: setPage(model), baseDigest: base.digest });
  if (!r.ok) return { ok: false, code: 'error', message: r.error.message };
  return r.value;
}

export async function persistSource(
  pagePath: string,
  source: string,
  baseDigest: string | null,
): Promise<SourceSaveResult> {
  const base = digestForWrite(baseDigest);
  if (!base.ok) return base;
  const r = await pageRepo.writeRaw({ pagePath, source, baseDigest: base.digest });
  if (!r.ok) return { ok: false, code: 'error', message: r.error.message };
  return r.value;
}

export async function saveOpenPage(args: {
  state: OpenState;
  persistPage: (path: string, model: PageModel, baseDigest: string | null) => Promise<PageSaveResult>;
  persistSource?: (path: string, source: string, baseDigest: string | null) => Promise<SourceSaveResult>;
  showToast: (message: string) => void;
  reloadFromDisk: () => Promise<void>;
  currentModel: () => PageModel | undefined;
  showSource: (source: string) => void;
}): Promise<OpenSave> {
  const path = args.state.path;
  if (!path) return { kind: 'none' };
  if (args.state.editable && args.state.model) {
    let model = args.state.model;
    const planned = args.state.source === undefined ? null : editPage(path, args.state.source, setPage(model));
    if (planned?.ok) args.showSource(planned.value);
    const settled = await settleConflict(await args.persistPage(path, model, args.state.digest ?? null), {
      filename: path,
      reload: () => args.reloadFromDisk(),
      overwrite: (diskDigest) => {
        const latest = args.currentModel();
        if (latest) model = latest;
        return args.persistPage(path, model, diskDigest);
      },
    });
    if (settled.status === 'failed') {
      args.showToast(`Save failed: ${settled.message}`);
      await args.reloadFromDisk();
    }
    if (settled.status !== 'saved') return { kind: 'none' };
    const source = settled.value.source;
    if (source === undefined) {
      args.showToast('Save failed: The page write did not return source.');
      return { kind: 'none' };
    }
    return { kind: 'page', path, source, digest: settled.value.digest, model };
  }
  const persistSource = args.persistSource;
  if (!args.state.editable && args.state.source != null && persistSource) {
    const source = args.state.source;
    const settled = await settleConflict(await persistSource(path, source, args.state.digest ?? null), {
      filename: path,
      reload: () => args.reloadFromDisk(),
      overwrite: (diskDigest) => persistSource(path, source, diskDigest),
    });
    if (settled.status === 'failed') args.showToast(`Save failed: ${settled.message}`);
    if (settled.status !== 'saved') return { kind: 'none' };
    return { kind: 'source', path, digest: settled.value.digest };
  }
  return { kind: 'none' };
}
