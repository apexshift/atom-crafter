// consumer: titlebar URL slot — status, refresh, typed route, preview, open in browser (#699, #856)
import React from 'react';
import { ExternalIcon, PreviewIcon, RefreshIcon } from '../primitives/icons/index.ts';
import { ipc } from '../platform/ipc';
import ShortcutTooltip from '../primitives/shortcuts/ShortcutTooltip.tsx';
import {
  selectDevStatus,
  selectUrlDraft,
  useWorkspaceStore,
} from '../client/workspace/useWorkspaceStore.ts';

export type TitlebarProps = {
  liveUrl: string | null;
  onGoToUrl: (typed: string) => void;
  onRefresh: () => void;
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

  const status = devStatus === 'on' ? 'on' : devStatus === 'starting' ? 'starting' : 'off';

  return (
      <div className="titlebar__field">
        <span
          className={`titlebar__status titlebar__status--${status}`}
          title={`Dev server: ${devStatus}`}
        />
        <ShortcutTooltip commandId="reloadPreview" side="bottom">
          <button
            type="button"
            className="titlebar__field-btn"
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
          className="titlebar__url"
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
            className={`titlebar__field-btn titlebar__field-btn--preview${previewOn ? ' is-on' : ''}`}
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
            className="titlebar__field-btn"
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
  );
}
