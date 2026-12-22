import React, { useRef, useState } from 'react';
import { useFocusOnMount } from '../../framework/index.ts';
import { filterRelatedTags } from '../../../engine/schema/tagFamilies.ts';

export default function ChangeTagList({
  tag,
  onPick,
}: {
  tag: string;
  onPick: (next: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  useFocusOnMount(inputRef);
  const matches = filterRelatedTags(tag, query);
  const heading = `Change ${tag} to…`;

  return (
    <div className="ctx-tag-list">
      <input
        ref={inputRef}
        className="u-input"
        aria-label={heading}
        value={query}
        spellCheck={false}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            const first = matches[0];
            if (first) onPick(first);
          }
        }}
      />
      {matches.map((name) => (
        <button
          key={name}
          type="button"
          role="menuitem"
          className={`ctx-menu-item${name === tag ? ' is-current' : ''}`}
          aria-current={name === tag ? 'true' : undefined}
          onClick={() => onPick(name)}
        >
          <span>{name}</span>
        </button>
      ))}
    </div>
  );
}
