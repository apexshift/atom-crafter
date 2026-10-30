// consumer: IDE Problems panel — lists diagnostics grouped by file (#604).

import type * as monaco from 'monaco-editor';

export type IdeProblemsProps = {
  markers: monaco.editor.IMarker[];
  projectPath: string;
  height: number;
  onNavigate: (path: string, line: number, column: number) => void;
};

type FileGroup = {
  fsPath: string;
  rel: string;
  markers: monaco.editor.IMarker[];
};

function relPath(fsPath: string, projectPath: string): string {
  const prefix = projectPath.endsWith('/') ? projectPath : `${projectPath}/`;
  return fsPath.startsWith(prefix) ? fsPath.slice(prefix.length) : fsPath;
}

function groupMarkers(markers: monaco.editor.IMarker[], projectPath: string): FileGroup[] {
  const map = new Map<string, FileGroup>();
  for (const m of markers) {
    const fsPath = m.resource.fsPath;
    if (!map.has(fsPath)) {
      map.set(fsPath, { fsPath, rel: relPath(fsPath, projectPath), markers: [] });
    }
    map.get(fsPath)!.markers.push(m);
  }
  // Errors before warnings within each group
  for (const group of map.values()) {
    group.markers.sort((a, b) => b.severity - a.severity || a.startLineNumber - b.startLineNumber);
  }
  return [...map.values()];
}

export default function IdeProblemsPanel({ markers, projectPath, height, onNavigate }: IdeProblemsProps) {
  const groups = groupMarkers(markers, projectPath);

  return (
    <div className="ide-problems-panel" style={{ height }} role="region" aria-label="Problems">
      {groups.length === 0 ? (
        <div className="ide-problems-empty">No problems detected</div>
      ) : (
        groups.map((group) => (
          <div key={group.fsPath} className="ide-problems-group">
            <div className="ide-problems-group-header" title={group.fsPath}>
              {group.rel}
            </div>
            {group.markers.map((m, i) => (
              <button
                key={i}
                type="button"
                className={`ide-problems-row ide-problems-row--${m.severity === 8 ? 'error' : 'warning'}`}
                onClick={() => onNavigate(group.fsPath, m.startLineNumber, m.startColumn)}
              >
                <span className="ide-problems-icon" aria-hidden="true">
                  {m.severity === 8 ? '✕' : '⚠'}
                </span>
                <span className="ide-problems-message">{m.message}</span>
                <span className="ide-problems-location">
                  {m.startLineNumber}:{m.startColumn}
                </span>
              </button>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
