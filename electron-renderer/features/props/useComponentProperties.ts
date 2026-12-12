// React seam over the ComponentPropertiesPanel IPC calls: owns the read/edit
// lifecycle so ComponentPropertiesPanel only has to render what this hands
// back. IO is injected (readProperties/readSource/editProperties/
// onFilesChanged) so tests and production share the hook — see
// src/page/usePageModel.ts for the same pattern.
//
// `editComponentProperties`'s `source` argument is an optimistic lock: the
// main process refuses the write (a `conflict` error) unless it matches the
// file's exact on-disk text. `readComponentProperties` only returns the
// parsed prop list plus the frontmatter's own text — not the whole file — so
// this hook separately tracks the raw source via `readSource`, refreshing it
// after every load and every successful save.

import { useCallback, useRef, useState } from 'react';
import { useLoad, useSubscription } from '../../framework';
import type { ComponentProperties, PropertyChange } from '../../../shared/componentProperties.ts';
import type { AppError, Result } from '../../../shared/result.ts';

export type ReadProperties = (projectPath: string, file: string) => Promise<ComponentProperties>;
export type ReadSource = (projectPath: string, file: string) => Promise<string>;
export type EditProperties = (
  projectPath: string,
  file: string,
  source: string,
  change: PropertyChange
) => Promise<Result<ComponentProperties, AppError>>;
export type RenameProperty = (
  projectPath: string,
  file: string,
  source: string,
  rename: { from: string; to: string }
) => Promise<Result<ComponentProperties, AppError>>;
export type SubscribeFilesChanged = (cb: (files: string[]) => void) => () => void;

export type UseComponentPropertiesArgs = {
  projectPath: string | null;
  file: string | null;
  readProperties: ReadProperties;
  readSource: ReadSource;
  editProperties: EditProperties;
  /** Project-wide rename (#274) — omit to leave renaming unavailable (the
   *  panel falls back to disabling the name field, same as before this). */
  renameProperty?: RenameProperty;
  onFilesChanged: SubscribeFilesChanged;
  /** Flushes any pending style-panel / page writes to this file before an
   *  initial prop-schema read or before a prop-schema write — a debounced
   *  edit landing between our read and our write would otherwise look
   *  exactly like an external change. Defaults to a no-op; the host that
   *  owns the write queues wires it in. External refreshes deliberately
   *  skip the flush so a stale in-memory model cannot overwrite newer disk
   *  text. */
  flushPendingWrites?: () => Promise<void>;
  onWritten?: () => void;
};

export type ComponentPropertiesStatus = 'loading' | 'ready' | 'error';
type LoadReason = 'initial' | 'external';

export type UseComponentPropertiesResult = {
  status: ComponentPropertiesStatus;
  data: ComponentProperties | null;
  error: string | null;
  busy: boolean;
  /** Bumps when an external refresh (or conflict reload) sees a different
   *  on-disk source, so the panel can remount and discard an open draft. */
  revision: number;
  reload: () => Promise<void>;
  save: (change: PropertyChange) => Promise<boolean>;
  rename: (rename: { from: string; to: string }) => Promise<boolean>;
};

export function useComponentProperties({
  projectPath,
  file,
  readProperties,
  readSource,
  editProperties,
  renameProperty,
  onFilesChanged,
  flushPendingWrites,
  onWritten,
}: UseComponentPropertiesArgs): UseComponentPropertiesResult {
  const [status, setStatus] = useState<ComponentPropertiesStatus>('loading');
  const [data, setData] = useState<ComponentProperties | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  // The exact on-disk text as of the last read — sent back as the next
  // save's optimistic lock.
  const sourceRef = useRef<string | null>(null);
  // A save in flight must not be raced by a coalesced external-change reload
  // landing mid-write; the flag below defers that reload until the save
  // settles instead.
  const savingRef = useRef(false);
  const coalescedRef = useRef(false);
  // Guards a load against a slower, now-stale request resolving after a
  // newer one (e.g. `file` changed while the first read was in flight).
  const seqRef = useRef(0);

  const load = useCallback(async (reason: LoadReason = 'initial') => {
    // Every load — the initial one, a file switch, an external-change
    // refresh, or a reload save() triggers on itself — starts a fresh
    // generation: nothing is "in flight" for what's about to be shown yet.
    // Without this, a save left pending when `file` changes away from under
    // it would otherwise never clear `busy` for the file now on screen (see
    // `current()` below — its own finally is gated out once it's stale).
    setBusy(false);
    if (!projectPath || !file) {
      seqRef.current += 1;
      sourceRef.current = null;
      setStatus('loading');
      setData(null);
      setError(null);
      return;
    }
    const seq = ++seqRef.current;
    setStatus((s) => (s === 'ready' ? s : 'loading'));
    try {
      // Flush only on the first read for a selection. External refreshes must
      // not push a stale in-memory model over newer disk text.
      if (reason === 'initial' && flushPendingWrites) await flushPendingWrites();
      if (seq !== seqRef.current) return;
      const [props, source] = await Promise.all([
        readProperties(projectPath, file),
        readSource(projectPath, file),
      ]);
      if (seq !== seqRef.current) return;
      const previousSource = sourceRef.current;
      sourceRef.current = source;
      setData(props);
      setStatus('ready');
      setError(null);
      // Remount panel content when on-disk text moves out from under an open
      // draft. Same-source touches (and incidental re-loads) keep the draft;
      // file switches remount via the panel's `file` key.
      if (previousSource != null && previousSource !== source) {
        setRevision((n) => n + 1);
      }
    } catch (e) {
      if (seq !== seqRef.current) return;
      setStatus('error');
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [projectPath, file, readProperties, readSource, flushPendingWrites]);

  useLoad(() => load('initial'), [load]);

  useSubscription(() => {
    if (!file) return () => {};
    return onFilesChanged((files) => {
      if (!files.includes(file)) return;
      if (savingRef.current) {
        coalescedRef.current = true;
        return;
      }
      void load('external');
    });
  }, [file, onFilesChanged, load]);

  // Shared by `save` and `rename` — both are "send this write, refresh the
  // optimistic lock, surface conflicts" with the same concurrency guards;
  // only the IPC call underneath differs.
  const mutate = useCallback(
    async (apply: (source: string) => Promise<Result<ComponentProperties, AppError>>): Promise<boolean> => {
      if (!projectPath || !file || sourceRef.current == null) return false;
      // If `file` (or the project) changes before this write's promises
      // settle — a different component gets selected mid-write — the result
      // belongs to a file this hook is no longer showing. `load` bumps
      // seqRef on every such change; a mismatch here means this call is
      // stale and must not touch state a newer load already moved past.
      // `load` also bumps seqRef on the reloads *this* write itself triggers
      // below (conflict / stale-lock recovery) — `seq` is resynced right
      // after those so they don't self-invalidate `current()`.
      let seq = seqRef.current;
      const current = () => seq === seqRef.current;
      savingRef.current = true;
      setBusy(true);
      try {
        if (flushPendingWrites) await flushPendingWrites();
        const result = await apply(sourceRef.current);
        if (result.ok) {
          onWritten?.();
          if (current()) {
            setData(result.value);
            setError(null);
          }
          try {
            const nextSource = await readSource(projectPath, file);
            if (current()) sourceRef.current = nextSource;
          } catch {
            // The write itself succeeded, but the lock is now stale with no
            // way to re-derive it from here — fall back to a full reload
            // rather than leave the next write comparing against pre-edit
            // text (which would read back as a spurious conflict).
            if (current()) {
              await load('external');
              seq = seqRef.current;
            }
          }
          return true;
        }
        if (result.error.code === 'conflict') {
          // The refresh itself clears `error` on success (see `load`) — put
          // the conflict message back so it stays up after the data does.
          if (current()) {
            await load('external');
            seq = seqRef.current;
          }
        }
        if (current()) setError(result.error.message);
        return false;
      } catch (e) {
        if (current()) setError(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        // Only this write's own generation gets to clear the in-flight
        // flags — a stale call's finally must not stomp on a newer write
        // that started after `file` moved on (see `current` above).
        if (current()) {
          savingRef.current = false;
          setBusy(false);
          if (coalescedRef.current) {
            coalescedRef.current = false;
            void load('external');
          }
        }
      }
    },
    [projectPath, file, readSource, flushPendingWrites, onWritten, load]
  );

  const save = useCallback(
    (change: PropertyChange): Promise<boolean> =>
      mutate((source) => editProperties(projectPath!, file!, source, change)),
    [mutate, editProperties, projectPath, file]
  );

  const rename = useCallback(
    (change: { from: string; to: string }): Promise<boolean> => {
      if (!renameProperty) return Promise.resolve(false);
      return mutate((source) => renameProperty(projectPath!, file!, source, change));
    },
    [mutate, renameProperty, projectPath, file]
  );

  return {
    status,
    data,
    error,
    busy,
    revision,
    reload: () => load('initial'),
    save,
    rename,
  };
}
