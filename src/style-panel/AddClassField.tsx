import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';

// Subsequence match. `btnprim` reaches `button-primary` because those letters
// sit in that order, including across the hyphen.
function scoreClass(query: string, name: string): number {
  let qi = 0;
  let score = 0;
  let streak = 0;
  let first = -1;
  for (let i = 0; i < name.length && qi < query.length; i += 1) {
    if (name[i] !== query[qi]) {
      streak = 0;
      continue;
    }
    if (first < 0) first = i;
    streak += 1;
    score += 1 + streak;
    const prev = name[i - 1];
    if (i === 0 || prev === '-' || prev === '_') score += 4;
    qi += 1;
  }
  if (qi < query.length) return -1;
  return score - first * 0.05 - name.length * 0.02;
}

function suggestClasses(query: string, names: readonly string[]): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const ranked: { name: string; score: number }[] = [];
  for (const name of names) {
    const score = scoreClass(q, name.toLowerCase());
    if (score >= 0) ranked.push({ name, score });
  }
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return ranked.slice(0, 12).map((row) => row.name);
}

export function AddClassField({
  names,
  onAdd,
}: {
  names: readonly string[];
  onAdd?: ((className: string) => void) | null;
}) {
  const [draft, setDraft] = useState('');
  const [highlight, setHighlight] = useState(0);
  const suggestions = useMemo(() => suggestClasses(draft, names), [draft, names]);
  const shown = suggestions.length > 0;

  const commit = (name: string) => {
    const clean = name.trim();
    if (!clean || !onAdd) return;
    onAdd(clean);
    setDraft('');
    setHighlight(0);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (shown) {
      const pick = suggestions[Math.min(highlight, suggestions.length - 1)];
      if (pick) commit(pick);
      return;
    }
    commit(draft);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!shown) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    }
  };

  return (
    <div className="style-panel-add-class">
      <form onSubmit={onSubmit}>
        <input
          name="class"
          aria-label="Class name"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown}
          value={draft}
          spellCheck={false}
          onChange={(event) => {
            setDraft(event.target.value);
            setHighlight(0);
          }}
          onKeyDown={onKeyDown}
        />
        <button type="submit">Add class</button>
      </form>
      {shown ? (
        <div className="style-panel-add-class-suggest" role="listbox" aria-label="Class suggestions">
          {suggestions.map((name, i) => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={i === highlight}
              className={i === highlight ? 'is-active' : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commit(name)}
            >
              {name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
