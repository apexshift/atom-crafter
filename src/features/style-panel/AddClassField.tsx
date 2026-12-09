import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { suggestMarkupClasses } from './lib/class-suggest';

export function AddClassField({
  names,
  onAdd,
}: {
  names: readonly string[];
  onAdd?: ((className: string) => void) | null;
}) {
  const [draft, setDraft] = useState('');
  const [highlight, setHighlight] = useState(0);
  const suggestions = useMemo(() => suggestMarkupClasses(draft, names), [draft, names]);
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
