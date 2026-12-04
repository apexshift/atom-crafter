import type { Digest } from '../../shared/domain/paths.ts';
import type { Result } from '../../shared/result.ts';
import { clean, startWrite, step, type Document } from './machine.ts';

const TIMER_MS = 150;

export type DocumentWriteError = {
  readonly code: string;
  readonly message: string;
};

export type DocumentWriter = {
  readDigest: () => Digest;
  write: (bytes: string, base: Digest) => Result<{ digest: Digest }, DocumentWriteError>;
};

export type DocumentSchedule = (run: () => void, ms: number) => () => void;

export type SaveReport =
  | { readonly ok: true; readonly digest: Digest }
  | { readonly ok: false; readonly status: 'clean' | 'conflict' | 'failed' };

export type DocumentHost<Edit> = {
  document: () => Document<Edit>;
  intent: (edit: Edit) => void;
  save: (bytes: string) => SaveReport;
  defer: (run: () => void) => () => void;
};

export function openDocument<Edit>(
  digest: Digest,
  writer: DocumentWriter,
  schedule: DocumentSchedule,
): DocumentHost<Edit> {
  let document: Document<Edit> = clean(digest);
  let cancelPending: () => void = () => {};

  return {
    document: () => document,
    intent: (edit) => {
      document = step(document, { type: 'Intent', edit });
    },
    save: (bytes) => {
      if (document.status !== 'editing') {
        if (document.status === 'conflict') return { ok: false, status: 'conflict' };
        if (document.status === 'clean') return { ok: false, status: 'clean' };
        return { ok: false, status: 'failed' };
      }
      const disk = writer.readDigest();
      if (disk !== document.base) {
        document = step(document, { type: 'DiskChanged', digest: disk });
        return { ok: false, status: 'conflict' };
      }
      const writing = startWrite(document, bytes);
      if (writing.status !== 'writing') return { ok: false, status: 'failed' };
      document = writing;
      const written = writer.write(bytes, writing.base);
      if (!written.ok) {
        document = step(document, { type: 'WriteFailed' });
        return { ok: false, status: 'failed' };
      }
      document = step(document, { type: 'WriteOk', digest: written.value.digest });
      return { ok: true, digest: written.value.digest };
    },
    defer: (run) => {
      cancelPending();
      let active = true;
      const cancel = schedule(() => {
        if (!active) return;
        active = false;
        cancelPending = () => {};
        run();
      }, TIMER_MS);
      const stop = (): void => {
        if (!active) return;
        active = false;
        if (cancelPending === stop) cancelPending = () => {};
        cancel();
      };
      cancelPending = stop;
      return stop;
    },
  };
}
