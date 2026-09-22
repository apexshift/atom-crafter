// PROTOTYPE (throwaway) — mock conflict data for merge conflict UX prototype (#263). Delete when resolved.

export const MOCK = {
  branch: 'feature/dark-mode',
  from: 'main',
  files: [
    {
      path: 'src/styles/theme.css',
      parts: [
        { kind: 'same', text: ':root {\n  --bg: white;\n  --text: black;\n' },
        {
          kind: 'clash',
          changedBy: 'both',
          merged: null,
          ours: '  --accent: #0070f3;\n  --accent-light: #e3f0ff;',
          theirs: '  --accent: #7c3aed;\n  --accent-light: #f3e8ff;',
        },
        { kind: 'same', text: '  --border: rgba(0,0,0,0.1);\n' },
        {
          kind: 'clash',
          changedBy: 'theirs',
          merged: null,
          ours: null,
          theirs: '  --radius: 8px;',
        },
        { kind: 'same', text: '}\n\n.button {\n  padding: 8px 16px;\n' },
        {
          kind: 'clash',
          changedBy: 'both',
          merged: '  font-size: 14px;\n  font-weight: 600;',
          ours: '  font-size: 14px;',
          theirs: '  font-weight: 600;',
        },
        { kind: 'same', text: '  border-radius: var(--radius);\n}' },
      ],
    },
    {
      path: 'src/components/Header.jsx',
      parts: [
        { kind: 'same', text: 'import React from "react";\n\n' },
        {
          kind: 'clash',
          changedBy: 'both',
          merged: null,
          ours: 'export function Header({ title }) {\n  return (\n    <header className={styles.header}>\n      <h1>{title}</h1>\n    </header>\n  );\n}',
          theirs: 'export function Header({ title, theme }) {\n  return (\n    <header className={styles.header} data-theme={theme}>\n      <h1>{title}</h1>\n    </header>\n  );\n}',
        },
        { kind: 'same', text: '\nexport default Header;' },
      ],
    },
    {
      path: 'public/logo.svg',
      parts: null,
    },
  ],
};

export function clashesOf(file) {
  return (file.parts || []).filter((p) => p.kind === 'clash');
}

export function contestedIn(file) {
  return clashesOf(file).filter((c) => c.changedBy === 'both' && c.merged == null).length;
}

export function defaultPick(clash) {
  return clash.merged != null ? 'merged' : clash.changedBy === 'theirs' ? 'theirs' : 'ours';
}

export function initialPicks(conflict) {
  return Object.fromEntries(
    conflict.files.map((f) => [f.path, clashesOf(f).map(defaultPick)])
  );
}

export function contextAround(parts, clashIndex) {
  let seen = -1;
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].kind !== 'clash') continue;
    seen++;
    if (seen !== clashIndex) continue;
    const before =
      parts[i - 1]?.kind === 'same'
        ? parts[i - 1].text.split('\n').filter(Boolean).at(-1)
        : null;
    const after =
      parts[i + 1]?.kind === 'same'
        ? parts[i + 1].text.split('\n').find(Boolean)
        : null;
    return { before, after };
  }
  return { before: null, after: null };
}

export function clashLabel(conflict, clash) {
  if (clash.merged != null) return 'Both branches changed this line, in different places';
  if (clash.changedBy === 'both') return 'Both branches changed this';
  return `Only ${clash.changedBy === 'theirs' ? conflict.branch : conflict.from} changed this`;
}
