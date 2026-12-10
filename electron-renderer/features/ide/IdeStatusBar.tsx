// consumer: IDE shell status bar — line:col + language (#591).

import ShortcutTooltip from '../../primitives/shortcuts/ShortcutTooltip.tsx';

export type IdeStatusBarProps = {
  line: number;
  column: number;
  language: string | null;
  path: string | null;
  errorCount: number;
  warningCount: number;
  onToggleProblems: () => void;
};

export default function IdeStatusBar({
  line,
  column,
  language,
  path,
  errorCount,
  warningCount,
  onToggleProblems,
}: IdeStatusBarProps) {
  const label = language ?? '—';
  const file = path ? path.split(/[/\\]/).pop() : null;
  const hasProblems = errorCount > 0 || warningCount > 0;
  return (
    <div className="ide-status-bar" role="status">
      <ShortcutTooltip commandId="toggleProblemsPanel" side="top">
        <button
          type="button"
          className="ide-status-bar-diagnostics"
          onClick={onToggleProblems}
          aria-label={
            hasProblems
              ? `${errorCount} error${errorCount !== 1 ? 's' : ''}, ${warningCount} warning${warningCount !== 1 ? 's' : ''}`
              : 'No problems'
          }
        >
          {hasProblems ? (
            <>
              <span className="ide-diag-error">✕ {errorCount}</span>
              <span className="ide-diag-warning">⚠ {warningCount}</span>
            </>
          ) : (
            <span className="ide-diag-clean">✓</span>
          )}
        </button>
      </ShortcutTooltip>
      <span className="ide-status-bar-file">{file ?? 'No file'}</span>
      <span className="ide-status-bar-spacer" />
      <span className="ide-status-bar-cursor">
        {path ? `${line}:${column}` : '—'}
      </span>
      <span className="ide-status-bar-lang">{label}</span>
    </div>
  );
}
