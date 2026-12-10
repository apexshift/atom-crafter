import { DND } from '../../../shared/canvasProtocol.ts';
import React, { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import {
  FolderIcon,
  FolderPlusIcon,
  UploadCloudIcon,
  ChevronRightIcon,
  TrashIcon,
} from '../../primitives/icons/index.ts';

import AssetThumb, { TEXT_EXT } from '../../primitives/ui/AssetThumb.jsx';
import MoreMenu from '../../primitives/ui/MoreMenu.jsx';
import { confirmDialog } from '../../primitives/ui/ConfirmDialog.jsx';
import type { AssetEntry } from '../../platform/ipc';
import { assetRepo } from '../../platform/assetRepo';
import type { AssetMediaKind, AssetPickRequest } from './assetPick.js';
import type { UndoCommand } from '../../../engine/page/history.ts';
import type { Toast } from '../../../engine/page/pageModel.js';

const parentOf = (rel: string) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '');

// Where a pick with no current value starts: Astro's home for images that go
// through the build (public/ is for files served untouched).
const PICK_HOME = 'src/assets';

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv|ogg)$/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|flac|oga)$/i;
const kindMatches = (kind: AssetMediaKind, name: string) => {
  if (kind === 'image') return IMAGE_EXT.test(name);
  if (kind === 'video') return VIDEO_EXT.test(name);
  if (kind === 'audio') return AUDIO_EXT.test(name);
  return true;
};
const pickPrompt: Record<AssetMediaKind, string> = {
  image: 'Choose an image',
  video: 'Choose a video',
  audio: 'Choose an audio file',
  asset: 'Choose a file',
};

export interface AssetsProject {
  path: string;
}

export type ShowToast = (msg: string, kind?: Toast['kind']) => void;

export interface AssetsPanelProps {
  project: AssetsProject;
  showToast: ShowToast;
  onOpenFile?: (file: { rel: string; name: string }) => void;
  pick?: AssetPickRequest | null;
  onPickCancel?: () => void;
  onRecordUndo?: (cmd: UndoCommand) => void;
}

type DropPayload =
  | { kind: 'asset'; rel: string }
  | { kind: 'os'; paths: string[] };

function errorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const message = Reflect.get(err, 'message');
    if (typeof message === 'string') return message;
  }
  return String(err);
}

// Assets panel: browses the project's two asset roots — public/ (served as-is,
// referenced by URL) and src/ (imported and optimised by the build, which is
// where <Image> wants its images). Uploads, drag between folders and roots,
// renames. External changes to either root refresh the listing via the fs
// watcher.
// `pick` is set while a field is waiting for an asset (see assetPick.js):
// the panel filters to the kind that was asked for, starts in the folder the
// current value lives in, and a click assigns instead of opening the file.
export default function AssetsPanel({ project, showToast, onOpenFile, pick, onPickCancel, onRecordUndo }: AssetsPanelProps) {
  const [entries, setEntries] = useState<AssetEntry[]>([]);
  const [missing, setMissing] = useState(false);
  const [cwd, setCwd] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null); // rel of entry being renamed
  const [newFolder, setNewFolder] = useState(false);
  const [dragTarget, setDragTarget] = useState<string | null>(null); // folder rel or '' (cwd)
  const cwdRef = useRef('');
  cwdRef.current = cwd;

  const refresh = useCallback(async () => {
    const result = await assetRepo.list(project.path);
    if (!result.ok || !result.value) {
      setEntries([]);
      setMissing(false);
      return;
    }
    const { entries: list, missing: none } = result.value;
    setEntries(list || []);
    setMissing(!!none);
    // If the folder we're in vanished, walk up to the nearest survivor.
    if (cwdRef.current && !(list || []).some((e) => e.isDir && e.rel === cwdRef.current)) {
      setCwd('');
    }
  }, [project.path]);

  useEffect(() => {
    refresh();
    const off = assetRepo.onChanged(refresh);
    return off;
  }, [refresh]);

  // Open a pick in the folder the current value lives in, so replacing an
  // asset doesn't start over at the root. Keyed on the request itself: while
  // one is open the user is free to browse elsewhere.
  const pickKey = pick ? `${pick.mediaKind}:${pick.current || ''}` : null;
  // Which request has already been placed. The listing arrives asynchronously,
  // so a pick opened before it lands has to wait for it — and once placed, the
  // refreshes that follow must not yank the user back out of wherever they
  // browsed to.
  const placedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pick) {
      placedRef.current = null;
      return;
    }
    if (placedRef.current === pickKey) return;
    if (pick.current?.includes('/')) {
      setCwd(parentOf(pick.current));
      placedRef.current = pickKey;
      return;
    }
    // Nothing set yet: start in src/assets, where Astro wants the images it
    // optimises. Only when something of the kind being asked for is actually
    // in there — otherwise an empty folder is a worse start than the roots.
    if (!entries.length) return; // listing hasn't landed; this runs again when it does
    const inHome = (e: AssetEntry) => e.rel === PICK_HOME || e.rel.startsWith(`${PICK_HOME}/`);
    const hasMatch = entries.some(
      (e) => !e.isDir && inHome(e) && kindMatches(pick.mediaKind, e.name)
    );
    setCwd(hasMatch ? PICK_HOME : '');
    placedRef.current = pickKey;
  }, [pickKey, entries]);

  const folders = entries.filter((e) => e.isDir && e.parent === cwd);
  const files = entries
    .filter((e) => !e.isDir && e.parent === cwd)
    .filter((e) => !pick || kindMatches(pick.mediaKind, e.name));

  const act = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err: unknown) {
      showToast(errorMessage(err).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, ''), 'error');
    }
  };

  // --- Drag handling ---------------------------------------------------

  const dropPayload = (e: DragEvent): DropPayload | null => {
    const rel = e.dataTransfer.getData(DND.asset);
    if (rel) return { kind: 'asset', rel };
    if (e.dataTransfer.files?.length) {
      const paths = [...e.dataTransfer.files]
        .map((f) => assetRepo.getFilePath(f))
        .filter((p): p is string => !!p);
      if (paths.length) return { kind: 'os', paths };
    }
    return null;
  };

  const acceptsDrop = (e: DragEvent) =>
    e.dataTransfer.types.includes(DND.asset) || e.dataTransfer.types.includes('Files');

  const dropInto = (destRel: string) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);
    const payload = dropPayload(e);
    if (!payload) return;
    if (payload.kind === 'asset') {
      if (payload.rel === destRel || parentOf(payload.rel) === destRel) return;
      const fromDir = parentOf(payload.rel);
      const name = payload.rel.slice(payload.rel.lastIndexOf('/') + 1);
      const landedRel = destRel ? `${destRel}/${name}` : name;
      const move = async (fromRel: string, toDirRel: string) => {
        const r = await assetRepo.move({ projectPath: project.path, fromRel, toDirRel });
        if (!r.ok) throw new Error(r.error.message);
        return r.value;
      };
      act(async () => {
        await move(payload.rel, destRel);
        onRecordUndo?.({
          label: `Move asset ${name}`,
          undo: async () => { await move(landedRel, fromDir); },
          redo: async () => { await move(payload.rel, destRel); },
        });
      });
    } else {
      act(async () => {
        const r = await assetRepo.upload({ projectPath: project.path, destRel, filePaths: payload.paths });
        if (!r.ok) throw new Error(r.error.message);
      });
    }
  };

  const dragOverInto = (destRel: string) => (e: DragEvent) => {
    if (acceptsDrop(e)) {
      e.preventDefault();
      e.stopPropagation();
      setDragTarget(destRel);
    }
  };

  // --- Rename ----------------------------------------------------------

  const commitRename = (entry: AssetEntry, value: string) => {
    setRenaming(null);
    const clean = value.trim();
    if (!clean || clean === entry.name) return;
    const dir = parentOf(entry.rel);
    const toRel = dir ? `${dir}/${clean}` : clean;
    const rename = async (rel: string, newName: string) => {
      const r = await assetRepo.rename({ projectPath: project.path, rel, newName });
      if (!r.ok) throw new Error(r.error.message);
      return r.value;
    };
    act(async () => {
      await rename(entry.rel, clean);
      onRecordUndo?.({
        label: `Rename asset ${entry.name} to ${clean}`,
        undo: async () => { await rename(toRel, entry.name); },
        redo: async () => { await rename(entry.rel, clean); },
      });
    });
  };

  // --- Delete ----------------------------------------------------------

  // To the system's bin, so it can be got back — which is the only reason this
  // is offered at all. An asset is somebody's photograph as often as it is a
  // placeholder; the app holds no copy of it and cannot put it back itself,
  // and the pages that point at it are files this panel never reads. So it
  // asks first, and says where the file went.
  const remove = (file: AssetEntry) => {
    act(async () => {
      const yes = await confirmDialog({
        title: `Delete ${file.name}?`,
        body:
          'The file moves to your Bin. Anything on the site still pointing at ' +
          '/' + file.rel + ' will stop finding it.',
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!yes) return;
      const result = await assetRepo.delete({ projectPath: project.path, rel: file.rel });
      if (!result.ok) throw new Error(result.error.message);
      if (result.value?.ok === false) showToast(`${file.name} was already gone.`, 'error');
    });
  };

  // --- Breadcrumb ------------------------------------------------------

  // '' is above both roots now, so it can't be called "public".
  const crumbs: { rel: string; label: string }[] = [{ rel: '', label: 'Assets' }];
  if (cwd) {
    const parts = cwd.split('/');
    parts.forEach((part, i) => {
      crumbs.push({ rel: parts.slice(0, i + 1).join('/'), label: part });
    });
  }

  const emptyAssets = missing && !entries.length;

  usePanelViewHead(
    <h2>Assets</h2>,
    emptyAssets ? undefined : (
      <>
        <button
          className="ghost"
          title={cwd ? 'New folder' : 'Open public/ or src/ first'}
          disabled={!cwd}
          onClick={() => setNewFolder(true)}
        >
          <FolderPlusIcon size={14} />
        </button>
        <button
          className="ghost"
          title={cwd ? 'Upload assets' : 'Open public/ or src/ first'}
          disabled={!cwd}
          onClick={() =>
            act(async () => {
              const r = await assetRepo.pickUpload({ projectPath: project.path, destRel: cwd });
              if (!r.ok) throw new Error(r.error.message);
            })
          }
        >
          <UploadCloudIcon size={14} />
        </button>
      </>
    ),
  );

  if (emptyAssets) {
    return (
      <div className="props-empty">
        This project has no <code>public/</code> folder yet.
        <div style={{ marginTop: 10 }}>
          <button
            onClick={() =>
              act(async () => {
                const r = await assetRepo.mkdir({ projectPath: project.path, parentRel: '', name: '' });
                if (!r.ok) throw new Error(r.error.message);
              })
            }
            style={{ display: 'none' }}
          />
          <button
            className="primary"
            onClick={() =>
              act(async () => {
                const r = await assetRepo.pickUpload({ projectPath: project.path, destRel: '' });
                if (!r.ok) throw new Error(r.error.message);
              })
            }
          >
            Upload an asset
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {pick && (
        <div className="asset-picking">
          <span>{pickPrompt[pick.mediaKind] || pickPrompt.asset}</span>
          <button className="ghost" onClick={onPickCancel}>
            Cancel
          </button>
        </div>
      )}

      <nav className="asset-crumbs" aria-label="Asset folder breadcrumb">
        <ol style={{ display: 'contents', listStyle: 'none', margin: 0, padding: 0 }}>
          {crumbs.map((c, i) => (
            <li key={c.rel} style={{ display: 'contents' }}>
              {i > 0 && (
                <span className="crumb-sep" aria-hidden="true">
                  <ChevronRightIcon size={9} />
                </span>
              )}
              <span
                className={`crumb ${i === crumbs.length - 1 ? 'last' : ''} ${dragTarget === c.rel && cwd !== c.rel ? 'drop' : ''}`}
                role="button"
                tabIndex={i === crumbs.length - 1 ? undefined : 0}
                aria-current={i === crumbs.length - 1 ? 'page' : undefined}
                onClick={() => setCwd(c.rel)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCwd(c.rel) } }}
                onDragOver={dragOverInto(c.rel)}
                onDragLeave={() => setDragTarget(null)}
                onDrop={dropInto(c.rel)}
              >
                {c.label}
              </span>
            </li>
          ))}
        </ol>
      </nav>

      <div
        className={`panel__body__view asset-body ${dragTarget === cwd ? 'drop' : ''}`}
        onDragOver={dragOverInto(cwd)}
        onDragLeave={(e) => {
          if (e.target === e.currentTarget) setDragTarget(null);
        }}
        onDrop={dropInto(cwd)}
      >
        {newFolder && (
          <div className="asset-folder">
            <FolderIcon size={14} />
            <input
              autoFocus
              placeholder="Folder name"
              aria-label="New folder name"
              onBlur={(e) => {
                setNewFolder(false);
                const name = e.target.value.trim();
                if (name) {
                  act(async () => {
                    const r = await assetRepo.mkdir({ projectPath: project.path, parentRel: cwd, name });
                    if (!r.ok) throw new Error(r.error.message);
                  });
                }
              }}
              onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  e.currentTarget.value = '';
                  e.currentTarget.blur();
                }
              }}
            />
          </div>
        )}

        {folders.map((folder) => (
          <div
            key={folder.rel}
            className={`asset-folder ${dragTarget === folder.rel ? 'drop' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={`${folder.name} folder`}
            draggable={renaming !== folder.rel}
            onDragStart={(e) => {
              e.dataTransfer.setData(DND.asset, folder.rel);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={dragOverInto(folder.rel)}
            onDragLeave={() => setDragTarget(null)}
            onDrop={dropInto(folder.rel)}
            onClick={() => renaming !== folder.rel && setCwd(folder.rel)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (renaming !== folder.rel) setCwd(folder.rel) } }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setRenaming(folder.rel);
            }}
          >
            <FolderIcon size={14} />
            {renaming === folder.rel ? (
              <RenameInput entry={folder} onCommit={commitRename} />
            ) : (
              <span className="asset-folder-name">{folder.name}</span>
            )}
            <span className="crumb-sep">
              <ChevronRightIcon size={9} />
            </span>
          </div>
        ))}

        <div className="asset-grid">
          {files.map((file) => {
            const editable = TEXT_EXT.test(file.name);
            return (
            <div
              key={file.rel}
              className={`asset-tile ${pick ? 'pickable' : ''} ${
                pick && pick.current === file.rel ? 'selected' : ''
              }`}
              draggable={renaming !== file.rel}
              onDragStart={(e) => {
                e.dataTransfer.setData(DND.asset, file.rel);
                e.dataTransfer.effectAllowed = 'move';
              }}
              title={
                pick
                  ? `Use /${file.rel}`
                  : editable
                    ? `/${file.rel} — click to edit`
                    : `/${file.rel}`
              }
              // While picking, the whole tile assigns — including for text
              // files, whose thumb would otherwise open the code editor.
              onClick={pick ? () => pick.onPick(file.rel, file) : undefined}
            >
              <AssetThumb
                file={{ abs: file.abs ?? '', name: file.name }}
                className={editable && !pick ? 'editable' : ''}
                onClick={() =>
                  !pick && editable && onOpenFile?.({ rel: file.rel, name: file.name })
                }
              />
              {renaming === file.rel ? (
                <RenameInput entry={file} onCommit={commitRename} />
              ) : (
                <div className="asset-name" onDoubleClick={() => setRenaming(file.rel)}>
                  {file.name}
                </div>
              )}
              {/* Only while the pointer is on the tile, and never while
                  picking: choosing an asset for a prop is the whole gesture
                  then, and a menu in the corner of it is a way to lose the file
                  instead. */}
              {!pick && (
                <MoreMenu
                  className="asset-tile-menu"
                  title={`Options for ${file.name}`}
                  items={[
                    {
                      label: 'Delete',
                      icon: <TrashIcon size={13} />,
                      danger: true,
                      onSelect: () => remove(file),
                    },
                  ]}
                />
              )}
            </div>
            );
          })}
        </div>

        {folders.length === 0 && files.length === 0 && !newFolder && (
          <div className="props-empty">
            Empty folder. Drop files here or use the upload button.
          </div>
        )}
      </div>
    </>
  );
}

interface RenameInputProps {
  entry: AssetEntry;
  onCommit: (entry: AssetEntry, value: string) => void;
}

function RenameInput({ entry, onCommit }: RenameInputProps) {
  const [value, setValue] = useState(entry.name);
  return (
    <input
      autoFocus
      value={value}
      spellCheck={false}
      onFocus={(e) => {
        // Select the basename, keep the extension.
        const dot = entry.isDir ? -1 : entry.name.lastIndexOf('.');
        e.target.setSelectionRange(0, dot > 0 ? dot : entry.name.length);
      }}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onCommit(entry, value)}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setValue(entry.name);
          onCommit(entry, entry.name);
        }
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}
