import { isOwnStyleWrite, syncStyleDoc } from '../../../platform/styleDocSync.ts';
import { styleRepo } from '../../../platform/styleRepo.ts';
import { digestForWrite } from '../../../platform/writeDigest.ts';
import { settleConflict } from '../../../primitives/ui/chooseWriteConflict.tsx';

export type StylePut =
  | { ok: true; digest: string }
  | { ok: false; reason: 'reloaded' | 'dismissed' | 'error'; message: string };

async function writeOnce(path: string, css: string, baseDigest: string | null) {
  const base = digestForWrite(baseDigest);
  if (!base.ok) return base;
  const r = await styleRepo.writeFile({ filePath: path, css, baseDigest: base.digest });
  if (!r.ok) return { ok: false as const, code: 'error' as const, message: r.error.message };
  if (r.value.ok) syncStyleDoc(path, css, r.value.digest);
  return r.value;
}

export async function putStyleFile(args: {
  path: string;
  css: string;
  baseDigest: string | null;
  reload: () => Promise<void>;
}): Promise<StylePut> {
  const first = await writeOnce(args.path, args.css, args.baseDigest);
  if (!first.ok && first.code === 'conflict' && isOwnStyleWrite(args.path, first.diskText, first.diskDigest)) {
    await args.reload();
    return { ok: false, reason: 'reloaded', message: 'Reloaded the file from disk.' };
  }
  const settled = await settleConflict(first, {
    filename: args.path,
    reload: () => args.reload(),
    overwrite: (diskDigest) => writeOnce(args.path, args.css, diskDigest),
  });
  if (settled.status === 'saved') return { ok: true, digest: settled.value.digest };
  if (settled.status === 'failed') return { ok: false, reason: 'error', message: settled.message };
  if (settled.status === 'reloaded') return { ok: false, reason: 'reloaded', message: 'Reloaded the file from disk.' };
  return { ok: false, reason: 'dismissed', message: 'The file changed on disk.' };
}
