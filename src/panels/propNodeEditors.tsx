import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react';
import { HTML_TAGS } from '../schema/elementSchemas.js';
import { elementIcon, astroAssetIcon, LayoutIcon, ElementComponentIcon, TagIcon, CodeIcon } from '../icons/index.ts';
import ExprInput, { type ExprInputApi } from '../ui/ExprInput.jsx';
import { dataTree, listsOnly } from '../page/dataSuggest.js';
import {
  BindHandle,
  FieldDataPicker,
  SourceEditButton,
  referencedName,
  type BindCtx,
  type DataCtx,
} from './propBindings.tsx';
import type { DataTreeNode } from '../ui/DataPicker.jsx';
import PopupSurface from '../ui/PopupSurface.tsx';

// Node-type-specific editors: the loop head (MapEditor) and the tag switcher
// (TagField), each reached from PropsPanel's per-node-kind dispatch.

const noLabelActivation = (event: ReactMouseEvent) => event.preventDefault();

interface PopupPos {
  top: number;
  left: number;
  width: number;
}

interface MapHead {
  data: string;
  item: string;
  index: string;
}

interface MapNode {
  head: string;
}

export interface TagOption {
  name: string;
  kind?: 'element' | 'component' | 'layout' | 'astroAsset';
}

// Parses a loop head like `service.tags.map((tag) => (` or
// `items.filter(i => i.on).map((item, index) => (` into friendly fields.
// The data part is any expression, so filtered/sorted collections still fit;
// the single parameter may be bare — `items.map(item => (` — the way a
// one-argument arrow is often written. Only destructured params or non-arrow
// callbacks fall back to code.
function parseMapHead(head: string): MapHead | null {
  const m = String(head)
    .trim()
    .match(
      /^([\s\S]+?)\.map\(\s*(?:\(\s*([\w$]+)\s*(?:,\s*([\w$]+)\s*)?\)|([\w$]+))\s*=>\s*\($/
    );
  return m ? { data: m[1].trim(), item: m[2] || m[4], index: m[3] || '' } : null;
}

// The leading name in an expression — what the value is a list OF, before
// anything is done to it. `posts.filter(p => p.draft)[0]` is `posts`; a lone
// `Astro.props.items` is all of it.
const SOURCE_RE = /^\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/;

function sourceChip(value: string): string {
  const text = String(value || '').trim();
  if (!text || text === NO_SOURCE) return '';
  const match = SOURCE_RE.exec(text);
  if (!match) return '';
  let name = match[1];
  // A segment that is called is not part of the path: `posts.filter(…)` is
  // `posts`, done to — and a call on the whole thing (`getPosts()`) names a
  // function, which is not a source anything can be swapped for.
  while (text[name.length] === '(') {
    const at = name.lastIndexOf('.');
    if (at < 0) return '';
    name = name.slice(0, at);
  }
  return name;
}

// The same expression with a different source: what follows the old one is
// kept, so choosing another list does not throw away the code around it.
function withSource(value: string, path: string): string {
  const current = sourceChip(value);
  if (!current) return path;
  const text = String(value);
  const at = text.indexOf(current);
  return text.slice(0, at) + path + text.slice(at + current.length);
}

const IDENT_RE = /^[A-Za-z_$][\w$]*$/;

// "No source yet" has to be written as real code, since the head is what
// lands in the page. An empty literal is valid, renders nothing, and — unlike
// a placeholder name like `items` — can't throw "items is not defined" and
// take the whole preview down before the user has picked anything.
const NO_SOURCE = '[]';
const DEFAULT_ITEM = 'item'; // a value no expression can collide with

export function MapEditor({
  node,
  loopContext,
  bindCtx,
  dataCtx,
  onSetText,
}: {
  node: MapNode;
  loopContext?: BindCtx;
  bindCtx?: BindCtx;
  dataCtx: DataCtx;
  onSetText: (head: string, renames?: { from: string; to: string }[]) => void;
}) {
  const parsed = parseMapHead(node.head);
  const [fields, setFields] = useState<MapHead>(parsed || { data: '', item: '', index: '' });
  const lastBuiltRef = useRef(node.head);

  // Whether the source is something the picker offers, or an expression
  // someone wrote themselves — which is what decides between showing the
  // picker's name and showing the code field.
  const isCustomData = (data: string) => {
    const d = (data || '').trim();
    if (!d || d === NO_SOURCE) return false;
    const known = new Set<string>();
    const walk = (nodes: DataTreeNode[] | null | undefined) => {
      for (const n of nodes || []) {
        if (n.pickable !== false) known.add(n.path);
        walk(n.children);
      }
    };
    walk(listsOnly(dataTree(bindCtx || loopContext || {})));
    return !known.has(d);
  };
  // Kept only so the picker's "write an expression" entry can put the caret in
  // the field; there is no longer a mode to be in — the field is always the
  // expression, with its source drawn as a chip inside it.
  const [, setCustom] = useState(false);

  // External changes (undo, file reload, code edits below) re-sync fields.
  useEffect(() => {
    if (node.head !== lastBuiltRef.current) {
      const p = parseMapHead(node.head);
      if (p) {
        setFields(p);
        setCustom(isCustomData(p.data));
      }
      lastBuiltRef.current = node.head;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.head]);

  // Typing only updates local state; the head is written on blur/Enter/pick
  // so half-typed values never run in the preview.
  const update = (patch: Partial<MapHead>) => setFields((f) => ({ ...f, ...patch }));
  const commit = (next: MapHead) => {
    setFields(next);
    const itemOk = IDENT_RE.test(next.item);
    const indexOk = !next.index || IDENT_RE.test(next.index);
    if (!next.data.trim() || !itemOk || !indexOk) return; // incomplete — don't write broken code
    const head = `${next.data.trim()}.map((${next.item}${next.index ? `, ${next.index}` : ''}) => (`;
    if (head === node.head) return;
    // Renaming the item or index has to carry into the children that
    // reference it. Only a rename counts — adding or removing an index
    // leaves nothing to point the old name at.
    const prev = parseMapHead(node.head);
    const renames: { from: string; to: string }[] = [];
    if (prev) {
      if (prev.item && next.item && prev.item !== next.item) {
        renames.push({ from: prev.item, to: next.item });
      }
      if (prev.index && next.index && prev.index !== next.index) {
        renames.push({ from: prev.index, to: next.index });
      }
    }
    lastBuiltRef.current = head;
    onSetText(head, renames);
  };
  const commitOnEnter = (e: ReactKeyboardEvent) => {
    if (e.key === 'Enter') commit(fields);
  };

  // Changing the source changes what the item *is*, so a name describing the
  // old data ("service" for a list of projects) is worse than none. Back to
  // the default; the rename above carries the children with it.
  const commitSource = (data: string) => {
    // The source, not the whole expression: `.slice(0, 3)` typed after a list
    // — or a value dropped into it — leaves the item exactly what it was, and
    // only picking a different list makes the old name wrong.
    const changed = sourceChip(parseMapHead(node.head)?.data || '') !== sourceChip(data);
    commit({ ...fields, data, item: changed ? DEFAULT_ITEM : fields.item });
  };

  // Anchors the source popup under the Data row.
  const dataRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const [sourceMenu, setSourceMenu] = useState<PopupPos | null>(null);
  // The bind handle's picker, and the way into whichever field it belongs to.
  // The source picker chooses what is being looped over; this drops a value
  // into the expression around it — `posts.slice(0, count)` needs `count` from
  // somewhere, and there was no way to reach it from here.
  const [insertAt, setInsertAt] = useState<{ field: 'data' | 'code'; pos: PopupPos } | null>(null);
  const dataApiRef = useRef<ExprInputApi | null>(null);
  const codeApiRef = useRef<ExprInputApi | null>(null);
  const openInsert = (field: 'data' | 'code', ref: RefObject<HTMLElement | null>) => {
    if (insertAt) {
      setInsertAt(null);
      return;
    }
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setInsertAt({
      field,
      pos: {
        left: r.left,
        top: Math.min(r.bottom + 4, Math.max(60, window.innerHeight - 340)),
        width: Math.max(r.width, 240),
      },
    });
  };
  const openSourceMenu = () => {
    const r = dataRef.current?.getBoundingClientRect();
    if (!r) return;
    setSourceMenu({
      left: r.left,
      top: Math.min(r.bottom + 4, Math.max(60, window.innerHeight - 340)),
      width: Math.max(r.width, 240),
    });
  };

  const parseableNow = !!parseMapHead(node.head);
  const isNoSource = !fields.data.trim() || fields.data.trim() === NO_SOURCE;
  const itemBad = fields.item !== '' && !IDENT_RE.test(fields.item);
  const indexBad = fields.index !== '' && !IDENT_RE.test(fields.index);

  return (
    <>
      {parseableNow ? (
        <>
          <div className="props-field" style={{ marginTop: 8 }} ref={dataRef}>
            <label onClick={noLabelActivation}>
              <span className="prop-label">Data</span>
              <BindHandle
                active={insertAt?.field === 'data'}
                onOpen={() => openInsert('data', dataRef)}
              />
            </label>
            {/* One field, holding one expression. What names the source is
                drawn as a chip inside it — the same purple a binding wears
                everywhere else — and everything after it is ordinary code, so
                `.filter(…)` or `[1]` is typed where it reads. The chip IS the
                way to another list: it is the thing on screen that names the
                one in use, so pressing it opens the picker, and the chevron
                that used to sit beside it was a second button for the job the
                chip was already doing. The pencil goes to where the list is
                declared, which is usually another file. */}
            <div className="prop-expr-row">
              <ExprInput
                value={isNoSource ? '' : fields.data}
                syncValue={isNoSource ? '' : fields.data}
                placeholder="Choose or write a list…"
                chip={sourceChip(fields.data)}
                apiRef={dataApiRef}
                onChipClick={() => (sourceMenu ? setSourceMenu(null) : openSourceMenu())}
                onChange={(v) => update({ data: v })}
                onCommit={(v) => commitSource(v.trim() || NO_SOURCE)}
              />
              <SourceEditButton
                name={referencedName(fields.data)}
                dataCtx={dataCtx}
                anchorRef={dataRef}
              />
            </div>
            {sourceMenu && (
              <FieldDataPicker
                pos={sourceMenu}
                bindCtx={bindCtx || loopContext}
                tree={listsOnly(dataTree(bindCtx || loopContext || {}))}
                current={isNoSource ? null : sourceChip(fields.data) || fields.data.trim()}
                onPick={(path) => {
                  setSourceMenu(null);
                  setCustom(false);
                  // Picking swaps the source and keeps the code after it: a
                  // list chosen again is still `.filter(…)`-ed the same way.
                  commitSource(withSource(fields.data, path));
                }}
                onWrite={() => {
                  setSourceMenu(null);
                  setCustom(true);
                  if (isNoSource) update({ data: '' });
                }}
                onClose={() => setSourceMenu(null)}
              />
            )}
          </div>
          <div className="props-field">
            <label onClick={noLabelActivation}>
              <span className="prop-label">Item name</span>
            </label>
            <input
              value={fields.item}
              placeholder="e.g. service"
              spellCheck={false}
              style={itemBad ? { borderColor: 'var(--color-danger)' } : undefined}
              onChange={(e) => update({ item: e.target.value })}
              onBlur={() => commit(fields)}
              onKeyDown={commitOnEnter}
            />
          </div>
          <div className="props-field">
            <label onClick={noLabelActivation}>
              <span className="prop-label">Index name</span>
              <span className="type-tag">optional</span>
            </label>
            <input
              value={fields.index}
              placeholder="e.g. index"
              spellCheck={false}
              style={indexBad ? { borderColor: 'var(--color-danger)' } : undefined}
              onChange={(e) => update({ index: e.target.value })}
              onBlur={() => commit(fields)}
              onKeyDown={commitOnEnter}
            />
          </div>
        </>
      ) : (
        <div
          className="props-field"
          style={{ marginTop: 8, fontSize: 11, color: 'var(--color-text-tertiary)' }}
        >
          Custom loop code — edit it below.
        </div>
      )}
      <div className="props-field" style={{ marginTop: parseableNow ? 2 : 0 }} ref={codeRef}>
        <label onClick={noLabelActivation}>
          <span className="prop-label">
            <CodeIcon size={12} className="prop-label-icon" />
            Code
          </span>
          <BindHandle
            active={insertAt?.field === 'code'}
            onOpen={() => openInsert('code', codeRef)}
          />
        </label>
        <ExprInput
          value={node.head}
          syncValue={node.head}
          apiRef={codeApiRef}
          onCommit={(v) => v !== node.head && onSetText(v)}
        />
      </div>
      {insertAt && (
        <FieldDataPicker
          pos={insertAt.pos}
          bindCtx={bindCtx || loopContext}
          current={null}
          onPick={(path) => {
            const field = insertAt.field;
            setInsertAt(null);
            const next =
              field === 'data' ? dataApiRef.current?.insert(path) : codeApiRef.current?.insert(path);
            if (next == null) return;
            if (field === 'data') commitSource(next.trim() || NO_SOURCE);
            else if (next !== node.head) onSetText(next);
          }}
          onClose={() => setInsertAt(null)}
        />
      )}
    </>
  );
}

// Tag switcher for plain elements: free text with a suggestion list of
// standard HTML tags. Committing renames the element — the navigator icon
// follows the tag, and attributes invalid for the new tag are dropped.
// The glyph an option wears in the tag list — the same ones the insert
// palette uses, so a component reads as a component in both places.
function tagOptionIcon(opt: TagOption) {
  if (opt.kind === 'astroAsset') return astroAssetIcon(opt.name, 13);
  if (opt.kind === 'layout') return <LayoutIcon size={13} style={{ color: '#79e09c' }} />;
  if (opt.kind === 'component')
    return <ElementComponentIcon size={13} style={{ color: '#79e09c' }} />;
  return elementIcon(opt.name, 13);
}

export function TagField({
  tag,
  options,
  onChangeTag,
}: {
  tag: string;
  options?: TagOption[];
  onChangeTag: (name: string) => boolean | undefined | Promise<boolean | undefined>;
}) {
  const [draft, setDraft] = useState(tag);
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [popupPos, setPopupPos] = useState<PopupPos | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Two refs, because picking from the list commits and then blurs in the same
  // tick — before React has re-rendered with either new value:
  //   committedRef — what the field has already asked for. `tag` doesn't catch
  //     up until the app re-renders, so it can't answer "did I just do this?".
  //   draftRef — the live text. The blur handler closes over the `draft` of the
  //     render it was created in, which is still the half-typed "bu" when a
  //     pick blurs the input; committing that put "bu" on the element and left
  //     the picked name sitting in the box.
  const committedRef = useRef(tag);
  const draftRef = useRef(tag);
  const updateDraft = (v: string) => {
    draftRef.current = v;
    setDraft(v);
  };
  useEffect(() => {
    committedRef.current = tag;
    updateDraft(tag);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tag]);

  // Components as well as tags: Astro tells them apart by case, and so does
  // this list — typing a capital narrows to what the page can actually
  // provide (a project component, an astro:assets one, or something the
  // frontmatter already imports).
  const pool: TagOption[] =
    options && options.length
      ? options
      : HTML_TAGS.map((name): TagOption => ({ name, kind: 'element' }));
  const q = draft.trim();
  const ql = q.toLowerCase();
  const matches =
    focused && q && q !== tag
      ? pool
          .filter((o) => o.name.toLowerCase().includes(ql))
          .sort((a, b) => {
            const ap = a.name.toLowerCase().startsWith(ql) ? 0 : 1;
            const bp = b.name.toLowerCase().startsWith(ql) ? 0 : 1;
            return ap - bp || a.name.length - b.name.length;
          })
          .slice(0, 12)
      : [];

  useLayoutEffect(() => {
    if (!matches.length || !wrapRef.current) {
      setPopupPos(null);
      return;
    }
    const r = wrapRef.current.getBoundingClientRect();
    setPopupPos({ left: r.left, top: r.bottom + 4, width: r.width });
  }, [matches.length, draft]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ask for a name, and put the old one back if the caller says nothing
  // provides it — a component that isn't imported anywhere, a layout name
  // that isn't a layout file.
  const apply = (name: string) => {
    committedRef.current = name;
    updateDraft(name);
    Promise.resolve(onChangeTag(name)).then((ok) => {
      if (ok === false) {
        committedRef.current = tag;
        updateDraft(tag);
      }
    });
  };

  const commit = (t: string) => {
    const raw = String(t).trim();
    if (raw === committedRef.current) return updateDraft(committedRef.current);
    // A capital means a component — passed through with its case intact, and
    // it's the caller that decides whether anything provides that name.
    if (/^[A-Z][\w$]*$/.test(raw)) return apply(raw);
    const clean = raw.toLowerCase();
    // Not `slot` either: switching into one here would be a one-way door —
    // insert a slot from the palette instead.
    if (/^[a-z][a-z0-9-]*$/.test(clean) && clean !== committedRef.current && clean !== 'slot') {
      apply(clean);
    } else updateDraft(committedRef.current);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && matches.length) {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp' && matches.length) {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' || (e.key === 'Tab' && matches.length)) {
      e.preventDefault();
      const picked = matches[Math.min(highlight, matches.length - 1)];
      commit(picked ? picked.name : draftRef.current);
      inputRef.current?.blur();
    } else if (e.key === 'Escape') {
      // Put the text back before blurring, or the blur below would commit
      // whatever was being typed — the opposite of what Escape means.
      updateDraft(committedRef.current);
      inputRef.current?.blur();
    }
  };

  return (
    <div className="props-field" ref={wrapRef}>
      <label onClick={noLabelActivation}>
        <span className="prop-label">
          <TagIcon size={12} className="prop-label-icon" />
          Tag
        </span>
      </label>
      <input
        ref={inputRef}
        value={draft}
        spellCheck={false}
        onChange={(e) => {
          updateDraft(e.target.value);
          setHighlight(0);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          // The ref, not `draft`: a pick blurs the input in the same tick it
          // sets the text, so the state this handler closed over is stale.
          commit(draftRef.current);
        }}
        onKeyDown={onKeyDown}
      />
      {popupPos && (
        <PopupSurface
          className="class-suggest"
          style={{ left: popupPos.left, top: popupPos.top, width: popupPos.width }}
        >
          {matches.map((o, i) => (
            <div
              key={o.name}
              className={`dd-option ${i === highlight ? 'highlight' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => {
                commit(o.name);
                inputRef.current?.blur();
              }}
            >
              <span className="dd-option-icon">{tagOptionIcon(o)}</span>
              <span className="dd-option-label">{o.name}</span>
            </div>
          ))}
        </PopupSurface>
      )}
    </div>
  );
}
