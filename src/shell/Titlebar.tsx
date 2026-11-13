// consumer: titlebar URL slot — status, refresh, typed route, preview, open in browser, dynamic entry (#699, #856)
import React from 'react';
import { ExternalIcon, PreviewIcon, RefreshIcon } from '../icons/index.ts';
import { ipc } from '../ipc/ipc';
import ShortcutTooltip from '../shortcuts/ShortcutTooltip.tsx';
import DynamicPicker from '../ui/DynamicPicker.jsx';
import {
  selectDevStatus,
  selectUrlDraft,
  useWorkspaceStore,
} from '../workspace/useWorkspaceStore.ts';

export type TitlebarDynamic = {
  pattern: string;
  entries: Array<{ label: string }>;
  index: number;
  onPick: (index: number) => void;
  error: string | null;
};

export type TitlebarProps = {
  liveUrl: string | null;
  onGoToUrl: (typed: string) => void;
  onRefresh: () => void;
  dynamic?: TitlebarDynamic | null;
  devUrl: string | null;
  inPreview: boolean;
  previewRef: string | null;
  onEnterPreview: () => void;
  onExitPreview: () => void;
  onExitCommitPreview: () => void;
};

export function Titlebar({
  liveUrl,
  onGoToUrl,
  onRefresh,
  dynamic = null,
  devUrl,
  inPreview,
  previewRef,
  onEnterPreview,
  onExitPreview,
  onExitCommitPreview,
}: TitlebarProps) {
  const devStatus = useWorkspaceStore(selectDevStatus);
  const urlDraft = useWorkspaceStore(selectUrlDraft);
  const setUrlDraft = useWorkspaceStore((s) => s.setUrlDraft);

  // Lit for interactive preview or an older version, so the only control that
  // leaves that view never looks idle. The icon colour carries that; the
  // field stays one flat control.
  const previewOn = Boolean(inPreview || previewRef);
  const previewLabel = previewRef ? 'Back to now' : inPreview ? 'Exit preview' : undefined;

  return (
    <div className="url-group">
      <div className="url-field">
        <span
          className={`status-dot ${devStatus === 'on' ? 'on' : devStatus === 'starting' ? 'starting' : 'off'}`}
          title={`Dev server: ${devStatus}`}
        />
        <ShortcutTooltip commandId="reloadPreview" side="bottom">
          <button
            type="button"
            className="url-field-btn"
            aria-label="Reload Preview"
            disabled={!liveUrl}
            onClick={onRefresh}
          >
            <RefreshIcon size={13} />
          </button>
        </ShortcutTooltip>
        {/* A real input, not a label: the URL is something you copy out and
          something you type a route into. Focus selects it all, so one
          click and ⌘C gets the whole thing. */}
        <input
          className="url"
          spellCheck={false}
          value={urlDraft ?? liveUrl ?? ''}
          placeholder={
            devStatus === 'starting' ? 'Starting Astro dev server…' : 'Preview offline'
          }
          readOnly={!liveUrl}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setUrlDraft(e.target.value)}
          onBlur={() => setUrlDraft(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setUrlDraft(null);
              e.currentTarget.blur();
              return;
            }
            if (e.key !== 'Enter') return;
            e.currentTarget.blur();
            onGoToUrl(e.currentTarget.value);
          }}
        />
        <ShortcutTooltip commandId="enterPreview" label={previewLabel} side="bottom">
          <button
            type="button"
            className={`url-field-btn preview-btn${previewOn ? ' is-on' : ''}`}
            aria-label={previewLabel ?? 'Preview the site'}
            disabled={!devUrl}
            onClick={() => (previewRef ? onExitCommitPreview() : inPreview ? onExitPreview() : onEnterPreview())}
          >
            <PreviewIcon size={15} />
          </button>
        </ShortcutTooltip>
        <ShortcutTooltip commandId="openInBrowser" side="bottom">
          <button
            type="button"
            className="url-field-btn"
            aria-label="Open in Browser"
            disabled={!liveUrl}
            onClick={() => {
              if (liveUrl) void ipc.shell.openExternal(liveUrl);
            }}
          >
            <ExternalIcon size={14} />
          </button>
        </ShortcutTooltip>
      </div>
      {dynamic ? (
        <DynamicPicker
          entries={dynamic.entries}
          index={dynamic.index}
          onPick={dynamic.onPick}
          error={dynamic.error}
          pattern={dynamic.pattern}
        />
      ) : null}
    </div>
  );
}
