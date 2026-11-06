// consumer: titlebar URL slot — status, refresh, typed route, dynamic entry (#699)
import React from 'react';
import { RefreshIcon } from '../icons/index.ts';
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
};

export function Titlebar({ liveUrl, onGoToUrl, onRefresh, dynamic = null }: TitlebarProps) {
  const devStatus = useWorkspaceStore(selectDevStatus);
  const urlDraft = useWorkspaceStore(selectUrlDraft);
  const setUrlDraft = useWorkspaceStore((s) => s.setUrlDraft);

  return (
    <div className="url-group">
      <span
        className={`status-dot ${devStatus === 'on' ? 'on' : devStatus === 'starting' ? 'starting' : 'off'}`}
        title={`Dev server: ${devStatus}`}
      />
      <ShortcutTooltip commandId="reloadPreview" side="bottom">
        <button className="ghost" disabled={!liveUrl} onClick={onRefresh}>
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
