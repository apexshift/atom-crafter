import React, { useMemo, useState } from 'react';
import { ImgIcon } from '../icons/index.ts';
import AssetThumb from './AssetThumb.jsx';
import type { AssetEntry, AssetsListResult } from '../../../shared/ipcContracts.js';
import type { Result } from '../../../shared/result.ts';
import {
  assetRelCandidates,
  assetValueFor,
  isExternalAsset,
  requestAsset,
  type AssetMediaKind,
} from '../../client/workspace/useWorkspaceStore.ts';
import { useSubscription } from '../../framework/index.ts';

const kindLabel: Record<string, string> = { image: 'Image', video: 'Video', audio: 'Audio', asset: 'Asset' };

const fmtSize = (bytes: number | null | undefined) => {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

// "https://cdn.site.com/a/hero.png?w=8" → "hero.png" / "cdn.site.com", so a
// hosted image reads like the file it is rather than as a wall of URL.
const remoteName = (url: string) => {
  const path = String(url).split(/[?#]/)[0] ?? '';
  return path.split('/').filter(Boolean).pop() || path;
};
const remoteHost = (url: string) => {
  if (/^data:/i.test(url)) return 'data URI';
  try {
    return new URL(/^\/\//.test(url) ? `https:${url}` : url).hostname;
  } catch {
    return 'external';
  }
};

type Dims = { w: number; h: number };

function asMediaKind(kind: string | undefined): AssetMediaKind {
  if (kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'asset') return kind;
  return 'asset';
}

// An image the project doesn't hold, shown from wherever it is hosted — the
// card is the same one a local file gets, so pointing a field at a CDN still
// shows what it points at.
function RemoteThumb({ url, onLoad }: { url: string; onLoad?: (size: Dims) => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <ImgIcon size={18} />;
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      onLoad={(e) => onLoad?.({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
      onError={() => setFailed(true)}
    />
  );
}

export type AssetCatalog = {
  list: (projectPath?: string) => Promise<Result<AssetsListResult>>;
  onChanged: (cb: () => void) => () => void;
};

export interface AssetFieldProps {
  value: string;
  assets: AssetCatalog;
  onChange?: (value: string, immediate?: boolean) => void;
  mediaKind?: string;
  projectPath?: string;
  showModeToggle?: boolean;
  /** 'asset' | 'url' — overrides the value-sniffing default. */
  initialMode?: string;
  plainLabel?: string;
  onDimensions?: (size: { w: number; h: number }) => void;
  onPickEntry?: (entry: unknown) => void;
  srcRel?: string;
  baseDir?: string;
  onCurrentDimensions?: (size: { w: number; h: number }) => void;
}

// src/poster editor: shows the chosen asset (thumb, name, dimensions, size)
// with a picker, or a plain URL field for external assets.
// showModeToggle=false hides the Asset/URL switch for hosts that provide
// their own type control (the href link editor), where it would both
// duplicate that control and overlap it — the toggle is positioned to sit
// beside a field label, which those hosts don't have directly above.
export default function AssetField({
  value,
  assets,
  onChange,
  mediaKind = 'asset',
  projectPath,
  showModeToggle = true,
  // 'asset' | 'url' — overrides the value-sniffing default. Used where the
  // host already decided the value names a project file.
  initialMode,
  // Label for the free-text mode; "URL" reads wrong for data-* attributes.
  plainLabel = 'URL',
  // Called with {w, h} once a NEWLY PICKED image has loaded, so the host can
  // fill in width/height. Only after a pick — firing on every load would
  // rewrite those props just for selecting the node.
  onDimensions,
  // Called with the picked entry when the host wants to decide how the value
  // is written — a public/ asset is a URL, a src/ one is an ESM import. When
  // absent the field falls back to writing the path itself.
  onPickEntry,
  // The project-relative file a src/ import currently resolves to
  // (`src/assets/hero.png`), so the card can show the image behind an
  // `src={hero}` binding rather than the identifier.
  srcRel,
  // The project-relative directory of the file this value lives in
  // ("src/data"). Values there are written relative to it — which is how a
  // data file points at src/assets — so without it a relative path can only
  // be read as public/.
  baseDir,
  // Called with {w, h} whenever the shown image's size is known — not only
  // after a pick. Lets sibling width/height fields show what the source is,
  // which is exactly what they fall back to when left blank.
  onCurrentDimensions,
}: AssetFieldProps): React.JSX.Element {
  const current = value || '';
  const external = isExternalAsset(current);
  const [mode, setMode] = useState(
    () => (showModeToggle && external ? 'url' : initialMode || 'asset')
  );
  const [entries, setEntries] = useState<AssetEntry[]>([]);
  const [dims, setDims] = useState<Dims | null>(null);
  const [shown, setShown] = useState({ current, showModeToggle });
  const justPicked = React.useRef(false);

  const refresh = React.useCallback(async () => {
    const result = await assets.list(projectPath);
    if (!result.ok) {
      setEntries([]);
      return;
    }
    setEntries(result.value.entries || []);
  }, [assets, projectPath]);

  useSubscription(() => {
    refresh();
    return assets.onChanged(refresh);
  }, [assets, refresh]);

  // A value that turns out to be external — the host moved to another item,
  // say — opens in the mode that can edit it. Only in that direction: a local
  // path being typed into the URL field is usually half-written, and pulling
  // the field out from under it would be worse than leaving it there.
  if (shown.current !== current || shown.showModeToggle !== showModeToggle) {
    setShown({ current, showModeToggle });
    if (shown.current !== current) setDims(null);
    if (showModeToggle && external) setMode('url');
  }

  // Which project file the value names. A src/ asset reached through an import
  // is never spelled out in the value — the host resolves that one (srcRel).
  const candidates = useMemo(
    () => (srcRel ? [srcRel] : assetRelCandidates(current, baseDir)),
    [srcRel, current, baseDir]
  );
  const byRel = useMemo(() => {
    const map = new Map<string, AssetEntry>();
    for (const e of entries) if (!e.isDir) map.set(e.rel, e);
    return map;
  }, [entries]);
  const entry = useMemo(
    () => candidates.map((r) => byRel.get(r)).find(Boolean) || null,
    [candidates, byRel]
  );
  // Where it should have been, for the picker's starting folder and for
  // saying which tree came up empty.
  const target = candidates[0] || null;

  const label = kindLabel[mediaKind] || 'Asset';

  const noteDims = (d: Dims) => {
    setDims(d);
    onCurrentDimensions?.(d);
    if (justPicked.current) {
      justPicked.current = false;
      onDimensions?.(d);
    }
  };

  const toggle = showModeToggle && (
    <div className="af-mode">
      <button
        className={`af-mode-btn ${mode === 'asset' ? 'on' : ''}`}
        title="Choose a file from this project"
        onClick={() => setMode('asset')}
      >
        Asset
      </button>
      <button
        className={`af-mode-btn ${mode === 'url' ? 'on' : ''}`}
        title="Enter a plain value (external URL, expression, anything)"
        onClick={() => setMode('url')}
      >
        {plainLabel}
      </button>
    </div>
  );

  const remoteCard = external && (
    <div className="af-card">
      <div className="af-thumb">
        <RemoteThumb key={current} url={current} onLoad={noteDims} />
      </div>
      <div className="af-meta">
        <div className="af-name" title={current}>
          {remoteName(current)}
        </div>
        <div className="af-sub">{remoteHost(current)}</div>
        {dims && (
          <div className="af-sub">
            {dims.w} x {dims.h}px
          </div>
        )}
      </div>
    </div>
  );

  if (mode === 'url') {
    return (
      <div className="asset-field">
        {toggle}
        {remoteCard}
        <input
          value={current}
          placeholder="https://…"
          spellCheck={false}
          onChange={(e) => onChange?.(e.target.value)}
        />
      </div>
    );
  }

  return (
    <div className="asset-field">
      {toggle}
      {remoteCard || (
        <div className="af-card">
          <div className="af-thumb">
            {entry?.abs ? (
              <AssetThumb file={{ abs: entry.abs, name: entry.name }} onImageLoad={noteDims} />
            ) : (
              <ImgIcon size={18} />
            )}
          </div>
          <div className="af-meta">
            <div className="af-name" title={srcRel || current}>
              {entry ? entry.name : srcRel || current || 'No asset selected'}
            </div>
            {dims && (
              <div className="af-sub">
                {dims.w} x {dims.h}px
              </div>
            )}
            {entry && <div className="af-sub">{fmtSize(entry.size)}</div>}
            {!entry && (srcRel || current) && (
              <div className="af-sub">
                {target ? `not found in ${target.startsWith('src/') ? 'src/' : 'public/'}` : 'file not found'}
              </div>
            )}
          </div>
        </div>
      )}
      <button
        className="af-choose"
        onClick={() =>
          requestAsset({
            mediaKind: asMediaKind(mediaKind),
            current: entry?.rel || target || '',
            onPick: (pickedRel, picked) => {
              justPicked.current = true;
              if (onPickEntry) {
                onPickEntry(picked || { rel: pickedRel, root: pickedRel.split('/')[0] });
                return;
              }
              onChange?.(assetValueFor(pickedRel, baseDir), true);
            },
          })
        }
      >
        Choose {label}…
      </button>
    </div>
  );
}
