import './ClassInput.css';
import React, { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react';
import { CheckIcon } from '../icons/index.ts';
import PopupSurface from './PopupSurface.tsx';
import { useBeforePaint, useDelay, useDomListener, useExternalSync } from '../../framework/index.ts';
import { isElementClass } from '../../../shared/elementClass.ts';

const collator = new Intl.Collator(undefined, { numeric: true });

function familyPrefix(cls: string): string | null {
  const cut = Math.max(cls.lastIndexOf('-'), cls.lastIndexOf('_'));
  return cut > 0 ? cls.slice(0, cut + 1) : null;
}

export interface ClassInputProps {
  value: string;
  suggestions?: string[];
  onChange: (value: string, immediate?: boolean) => void;
}

type FamilyMenu = {
  index: number;
  options: string[];
  left: number;
  top: number;
};

type PopupPos = { left: number; top: number; width: number };

// Token editor for class-list props: each class renders as a tag, a text
// caret can sit between any two tags (click a tag to place the caret after
// it, Backspace removes the tag before the caret), and typing filters a
// suggestion list of every class used across the project.
export default function ClassInput({ value, suggestions = [], onChange }: ClassInputProps): ReactElement {
  const all = String(value || '').trim().split(/\s+/).filter(Boolean);
  const slots = all.flatMap((t, i) => (isElementClass(t) ? [] : [i]));
  const tokens = all.filter((t) => !isElementClass(t));
  const offered = suggestions.filter((s) => !isElementClass(s));
  const [caret, setCaret] = useState(tokens.length);
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  useDelay(() => setCopied(null), 1600, [copied]);
  const copyClass = (name: string) => {
    void navigator.clipboard?.writeText(name);
    setCopied(name);
  };
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [popupPos, setPopupPos] = useState<PopupPos | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const at = Math.min(caret, tokens.length);

  const commit = (next: string[]) => {
    const str = next.join(' ');
    onChange(str, true);
  };

  const addToken = (text: string) => {
    const t = text.trim();
    setDraft('');
    if (!t) return;
    if (all.includes(t)) {
      if (tokens.includes(t)) setCaret(tokens.indexOf(t) + 1);
      return;
    }
    const next = [...all];
    next.splice(slots[at] ?? all.length, 0, t);
    setCaret(at + 1);
    commit(next);
  };

  const removeAt = (i: number) => {
    if (i < 0 || i >= tokens.length) return;
    const next = all.filter((_, j) => j !== slots[i]);
    setCaret(Math.max(0, i));
    commit(next);
  };

  // The family menu: which tag was clicked, what it could become, and where
  // to draw the list. It previews like the prop dropdowns do — arrowing or
  // hovering an option applies it to the page, and closing without picking
  // puts the original back.
  const [family, setFamily] = useState<FamilyMenu | null>(null);
  const [famHighlight, setFamHighlight] = useState(-1);
  const famOriginal = useRef<string | null>(null); // the class that was there when it opened
  const famPreview = useRef<string | null>(null); // last previewed class, or null
  const famRef = useRef<HTMLDivElement>(null);

  // One class swapped for another at a fixed position. Previews skip the
  // de-duplication: a transient repeat is invisible and never saved, while
  // collapsing the list mid-preview would shift every index under it.
  const writeAt = (i: number, cls: string, { immediate, dedupe }: { immediate: boolean; dedupe: boolean }) => {
    let next = all.map((t, j) => (j === slots[i] ? cls : t));
    if (dedupe) next = next.filter((t, j, list) => list.indexOf(t) === j);
    onChange(next.join(' '), immediate);
  };

  const closeFamily = (revert: boolean) => {
    const original = famOriginal.current;
    if (
      revert &&
      family &&
      famPreview.current !== null &&
      original !== null &&
      famPreview.current !== original
    ) {
      writeAt(family.index, original, { immediate: true, dedupe: false });
    }
    famPreview.current = null;
    setFamily(null);
    setFamHighlight(-1);
  };

  const previewFamily = (n: number) => {
    if (!family) return;
    setFamHighlight(n);
    const cls = family.options[n];
    if (!cls) return;
    const applied = famPreview.current ?? famOriginal.current;
    if (cls === applied) return;
    famPreview.current = cls;
    // Immediate, like every other menu that previews on hover (the prop
    // dropdowns): a preview that waits out the typing debounce reads as lag.
    // Successive hovers still collapse into one save — each reschedules the
    // same timer — and into one undo step, which is keyed on the prop.
    writeAt(family.index, cls, { immediate: true, dedupe: false });
  };

  const applyFamily = (n: number) => {
    if (!family) return;
    const cls = family.options[n];
    const i = family.index;
    famPreview.current = null;
    setFamily(null);
    setFamHighlight(-1);
    if (cls) writeAt(i, cls, { immediate: true, dedupe: true });
  };

  useDomListener(
    () => (family ? document : null),
    'mousedown',
    (e) => {
      const target = e.target;
      if (!(target instanceof Element) || !target.closest('.class-family')) closeFamily(true);
    },
    { capture: true, deps: [family] },
  );

  useExternalSync(() => {
    if (!family || famHighlight < 0) return;
    const el = famRef.current?.children[famHighlight];
    if (el instanceof HTMLElement) el.scrollIntoView({ block: 'nearest' });
  }, [family, famHighlight]);

  // Everything sharing this class's prefix — the class itself included, so the
  // menu says which one is on. Drawn from the project's classes plus the ones
  // already on this element, which may not be used anywhere else yet.
  const familyOf = (cls: string): string[] => {
    const prefix = familyPrefix(cls);
    if (!prefix) return [];
    const pool = new Set([...offered, ...tokens]);
    return [...pool].filter((s) => s.startsWith(prefix)).sort(collator.compare);
  };

  const query = draft.trim().toLowerCase();
  const matches = query
    ? offered
        .filter((s) => s.toLowerCase().includes(query) && !tokens.includes(s))
        .sort((a, b) => {
          // Prefix matches first, then shortest.
          const ap = a.toLowerCase().startsWith(query) ? 0 : 1;
          const bp = b.toLowerCase().startsWith(query) ? 0 : 1;
          return ap - bp || a.length - b.length;
        })
        .slice(0, 12)
    : [];

  useBeforePaint(() => {
    if (!focused || !matches.length || !wrapRef.current) {
      setPopupPos(null);
      return;
    }
    const r = wrapRef.current.getBoundingClientRect();
    setPopupPos({ left: r.left, top: r.bottom + 4, width: r.width });
  }, [focused, matches.length, draft]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // While the family menu is up it owns the arrows and Enter: the caret and
    // the suggestion list are both idle behind it.
    if (family) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        previewFamily(Math.min(famHighlight + 1, family.options.length - 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        previewFamily(Math.max(famHighlight - 1, 0));
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applyFamily(famHighlight);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeFamily(true);
        return;
      }
    }
    if (e.key === 'Backspace' && !draft) {
      e.preventDefault();
      removeAt(at - 1);
    } else if (e.key === 'Delete' && !draft) {
      e.preventDefault();
      removeAt(at);
    } else if (e.key === 'ArrowLeft' && !draft) {
      e.preventDefault();
      setCaret(Math.max(0, at - 1));
    } else if (e.key === 'ArrowRight' && !draft) {
      e.preventDefault();
      setCaret(Math.min(tokens.length, at + 1));
    } else if (e.key === 'ArrowDown' && matches.length) {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp' && matches.length) {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (matches.length) addToken(matches[Math.min(highlight, matches.length - 1)]);
      else addToken(draft);
    } else if (e.key === ' ') {
      e.preventDefault();
      addToken(draft);
    } else if (e.key === 'Tab' && draft) {
      e.preventDefault();
      addToken(matches.length ? matches[Math.min(highlight, matches.length - 1)] : draft);
    } else if (e.key === 'Escape') {
      setDraft('');
      inputRef.current?.blur();
    }
  };

  // While empty the input is just a caret-width sliver, with negative
  // margins swallowing the flex gap on either side so tags don't spread
  // apart around the cursor.
  const emptyAmongTags = !draft && tokens.length > 0;
  const inputEl = (
    <input
      key="caret"
      ref={inputRef}
      className={`class-input-field ${emptyAmongTags ? 'empty' : ''}`}
      value={draft}
      style={draft ? { width: `${draft.length + 1}ch` } : undefined}
      spellCheck={false}
      onChange={(e) => {
        setDraft(e.target.value);
        setHighlight(0);
      }}
      onKeyDown={onKeyDown}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        if (draft.trim()) addToken(draft);
      }}
    />
  );

  const locked = all.filter((name) => isElementClass(name));
  const items: ReactElement[] = [];
  tokens.forEach((t, i) => {
    if (i === at) items.push(inputEl);
    items.push(
      <span
        key={`${t}-${i}`}
        className={`class-tag${family?.index === i ? ' open' : ''}`}
        title={
          familyOf(t).length > 1
            ? 'Click to switch to a related class'
            : 'Click to place the caret after this class'
        }
        onMouseDown={(e: MouseEvent<HTMLSpanElement>) => {
          // preventDefault keeps the inline input from blurring.
          e.preventDefault();
          e.stopPropagation();
          setCaret(i + 1);
          inputRef.current?.focus();
          // Clicking the open tag again closes the menu, keeping whatever was
          // there before the preview.
          if (family?.index === i) {
            closeFamily(true);
            return;
          }
          closeFamily(true);
          const options = familyOf(t);
          if (options.length < 2) return;
          const r = e.currentTarget.getBoundingClientRect();
          famOriginal.current = t;
          famPreview.current = null;
          setFamHighlight(options.indexOf(t));
          setFamily({ index: i, options, left: r.left, top: r.bottom + 5 });
        }}
      >
        {t}
      </span>
    );
  });
  if (at >= tokens.length) items.push(inputEl);

  return (
    <>
      <div
        ref={wrapRef}
        className={`class-input ${focused ? 'focused' : ''}`}
        onMouseDown={(e) => {
          if (e.target === wrapRef.current) {
            e.preventDefault();
            setCaret(tokens.length);
            inputRef.current?.focus();
          }
        }}
      >
        {locked.map((name) => (
          <button
            key={name}
            type="button"
            className="class-tag is-locked"
            aria-label={copied === name ? `Copied ${name}` : `Copy ${name}`}
            title="Element class"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              copyClass(name);
            }}
            onClick={() => copyClass(name)}
          >
            {copied === name ? `Copied ${name}` : name}
          </button>
        ))}
        {items}
      </div>
      {popupPos && (
        <PopupSurface
          className="class-suggest"
          style={{ left: popupPos.left, top: popupPos.top, width: popupPos.width }}
        >
          {matches.map((s, i) => (
            <div
              key={s}
              className={`dd-option ${i === highlight ? 'highlight' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => addToken(s)}
            >
              <span className="dd-option-label">{s}</span>
            </div>
          ))}
        </PopupSurface>
      )}
      {family && (
        <PopupSurface
          ref={famRef}
          className="class-family"
          style={{ left: family.left, top: family.top }}
        >
          {family.options.map((s, i) => (
            <div
              key={s}
              className={`dd-option ${i === famHighlight ? 'highlight' : ''} ${
                s === famOriginal.current ? 'selected' : ''
              }`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => previewFamily(i)}
              onClick={() => applyFamily(i)}
            >
              <span className="dd-check">
                {s === famOriginal.current && <CheckIcon size={12} />}
              </span>
              <span className="dd-option-label">{s}</span>
            </div>
          ))}
        </PopupSurface>
      )}
    </>
  );
}
