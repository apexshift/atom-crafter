// consumer: IDE shell status bar — line:col + language (#591).

export type IdeStatusBarProps = {
  line: number;
  column: number;
  language: string | null;
  path: string | null;
};

export default function IdeStatusBar({ line, column, language, path }: IdeStatusBarProps) {
  const label = language ?? '—';
  const file = path ? path.split(/[/\\]/).pop() : null;
  return (
    <div className="ide-status-bar" role="status">
      <span className="ide-status-bar-file">{file ?? 'No file'}</span>
      <span className="ide-status-bar-spacer" />
      <span className="ide-status-bar-cursor">
        {path ? `${line}:${column}` : '—'}
      </span>
      <span className="ide-status-bar-lang">{label}</span>
    </div>
  );
}
