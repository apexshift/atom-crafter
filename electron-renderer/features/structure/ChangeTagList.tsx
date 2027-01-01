import React, { useRef, useState } from 'react';
import { useDomListener, useFocusOnMount } from '../../framework/index.ts';
import { filterRelatedTags, relatedTags } from '../../../engine/schema/tagFamilies.ts';

export default function ChangeTagList({
  tag,
  onPick,
  onClose,
}: {
  tag: string;
  onPick: (next: string) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  useFocusOnMount(inputRef);
  useDomListener(() => document, 'mousedown', (e) => {
    if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
      onClose();
    }
  });
  // widget-local: Escape closes the inline change-tag picker.
  useDomListener(() => document, 'keydown', (e) => {
    if (e instanceof KeyboardEvent && e.key === 'Escape') onClose();
  });
  const current = tag.toLowerCase();
  const family = relatedTags(tag);
  const matches = filterRelatedTags(tag, query).filter((name) => name.toLowerCase() !== current);
  const heading = `Change <${tag}> to…`;

  return (
    <div
      ref={rootRef}
      className="structure-tag-picker"
      role="dialog"
      aria-label="Change tag"
      onClick={(event) => event.stopPropagation()}
    >
      <input
        ref={inputRef}
        className="structure-tag-input"
        aria-label={heading}
        placeholder={heading}
        value={query}
        spellCheck={false}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            const first = matches[0];
            if (first) onPick(first);
          }
          if (event.key === 'Escape') onClose();
        }}
      />
      {matches.length === 0 ? (
        <div className="structure-tag-empty">
          {family?.length ? 'No related tag matches' : `<${tag}> has no related tags`}
        </div>
      ) : null}
      <div className="structure-tag-list" role="listbox">
        {matches.map((name) => (
          <button
            key={name}
            type="button"
            role="option"
            aria-selected={false}
            className="structure-tag-option"
            onClick={() => onPick(name)}
          >
            {name}
            {name === 'a' ? <span className="structure-tag-muted"> [Link]</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
