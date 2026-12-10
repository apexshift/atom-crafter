import { useEffect, useRef, useState, type RefObject } from 'react';
import ExprInput, { type ExprChipRange, type ExprCompletion, type ExprInputApi } from '../../primitives/ui/ExprInput.jsx';
import BindInput, { type BindInputApi, type BindPart } from '../../primitives/ui/BindInput.jsx';
import DataPicker, { type DataPickerEntries, type DataQuery, type DataTreeNode } from '../../primitives/ui/DataPicker.jsx';
import {
  dataTree,
  findDeclaration,
  findImportOf,
  scopeChips,
  scopeCompletions,
} from '../../../engine/page/dataSuggest.js';
import {
  partsFromValue,
  templateHoles,
  valueFromParts,
  valueModeOf,
} from './component-model/bindings.js';
import { resolvePick } from '../../../shared/bindPick.ts';
import { checkStatement } from '../../../engine/page/jsCheck.js';
import { PencilIcon, PlusIcon, CodeIcon, CloseIcon } from '../../primitives/icons/index.ts';
import PopupSurface from '../../primitives/ui/PopupSurface.tsx';

// A prop's stored value: literal text, or an expression (which may itself be
// plain data, a template with data in it, or a program).
export type PropValue = { type: 'string' | 'expr'; value: string };

// What a field is for — enough to know how its value round-trips.
export interface FieldSpec {
  type?: 'number' | 'boolean' | 'code' | 'enum' | string;
  numeric?: boolean;
}

// Where a value's source can be edited from, and how: a `const` in this
// file's own frontmatter, or an import that opens another file.
export interface DataCtx {
  onSetFrontmatter?: (code: string) => void;
  frontmatter?: string;
  onOpenSymbol?: (name: string) => void;
  imports?: string;
}

// What the data picker and its callers need to know about the page's data:
// the current entry (for a dynamic route), and how to ask for more of it.
// Callers sometimes pass the same context object as both bindCtx and
// dataCtx (see propAttributes.tsx's AttrEditor uses), so this carries
// DataCtx's fields too — optional here exactly as they are there.
export interface BindCtx extends DataCtx {
  entryNav?: DataPickerEntries;
  onNeedSample?: (collection: string) => void;
  ensureQuery?: (collection: string) => string | undefined;
}

// A field's screen position, for a popup anchored under it.
interface PopupPos {
  top: number;
  left: number;
  width: number;
}

// The chip a field's picker was opened on: a hole in the code editor (a
// range), or a chip already sitting in a chips-and-text field (a DOM node).
// The `path?: undefined` on the Element branch is a deliberate lie of
// omission, not a lie: a real chip element never carries this field, and
// spelling it out is what lets `menu.chip?.path` type-check as the fast path
// it always was, falling back to `chipPath()` only for the DOM-node chips
// that don't have one.
type FieldChip = ExprChipRange | (Element & { path?: undefined });

const isElementChip = (chip: FieldChip): chip is Element => 'getAttribute' in chip;

// `bindings.js` hands back a plain `{type, value}` object it doesn't type as
// a literal union; this checks it actually is one before trusting it as one.
export function isPropValue(v: { type: string; value?: unknown } | undefined): v is PropValue {
  return !!v && (v.type === 'expr' || v.type === 'string');
}

// Whether `target` is inside `el` — the DOM-listener form of "outside click"
// checks throughout this file, where `target` starts as a bare `EventTarget`.
function closestFrom(target: EventTarget | null, selector: string): Element | null {
  return target instanceof Element ? target.closest(selector) : null;
}

function containsTarget(el: Element | null, target: EventTarget | null): boolean {
  return !!el && target instanceof Node && el.contains(target);
}

// Data-binding UI: the purple dot, the picker it opens, the chip-and-text
// field a prop's value edits as, and the editors reached from a chip's Edit
// row — a `const` in this file (VarSourceEditor) or an import in another one
// (opened elsewhere via dataCtx.onOpenSymbol).

// A value's referenced name, when it is bare enough to have one — `hero` and
// `hero.src` both name `hero`; anything else (a call, a ternary) has none.
export function referencedName(expr: string): string {
  const m = String(expr ?? '')
    .trim()
    .match(/^([A-Za-z_$][\w$]*)(?:\s*\.\s*[A-Za-z_$][\w$]*)*$/);
  return m ? m[1] : '';
}

// Where the data behind an expression can be edited from here: 'local' when
// this file's frontmatter declares it (edited in place), 'file' when it's
// imported (opens the file that defines it), null when neither.
function symbolTarget(name: string, dataCtx: DataCtx | null | undefined): 'local' | 'file' | null {
  if (!name || !dataCtx) return null;
  if (dataCtx.onSetFrontmatter && findDeclaration(dataCtx.frontmatter || '', name)) return 'local';
  if (dataCtx.onOpenSymbol && findImportOf(dataCtx.imports || '', name)) return 'file';
  return null;
}

// The pencil beside a field bound to data: it opens whatever defines that
// data. A `const` in this file opens inline, right under the field; anything
// imported opens its own file, on the line that declares it. Renders nothing
// when the value doesn't name something we can find.
export function SourceEditButton({
  name,
  dataCtx,
  anchorRef,
  className = 'attr-asset-toggle',
}: {
  name: string;
  dataCtx: DataCtx;
  anchorRef?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const [pos, setPos] = useState<PopupPos | null>(null);
  const target = symbolTarget(name, dataCtx);
  if (!target) return null;

  const open = () => {
    if (target === 'file') {
      dataCtx.onOpenSymbol?.(name);
      return;
    }
    const r = anchorRef?.current?.getBoundingClientRect();
    const width = Math.max(r?.width ?? 240, 260);
    setPos({
      top: Math.min((r?.bottom ?? 200) + 6, Math.max(60, window.innerHeight - 240)),
      left: Math.min(r?.left ?? 0, window.innerWidth - width - 12),
      width,
    });
  };

  return (
    <>
      <button
        className={`${className} ${pos ? 'on' : ''}`}
        title={target === 'file' ? `Open where ${name} is defined` : `Edit ${name}`}
        onClick={() => (pos ? setPos(null) : open())}
      >
        <PencilIcon size={12} />
      </button>
      {pos && (
        <VarSourceEditor
          pos={pos}
          name={name}
          code={dataCtx.frontmatter || ''}
          onChangeCode={dataCtx.onSetFrontmatter}
          onClose={() => setPos(null)}
        />
      )}
    </>
  );
}

// The condition an `if` renders on, as the values it names rather than as a line
// of text: each one in scope is a purple chip, pressing one opens the list to swap
// it, and the dot inserts another at the caret.
//
// Its own component because it holds state, and PropsPanel returns early for every
// node kind above this one — a hook in that body runs for some selections and not
// others, which is what "Rendered fewer hooks than expected" means. A child's hooks
// are its own, so nothing above it has to change.
export function ConditionField({
  test,
  scope,
  chipsOf,
  bindCtx,
  onSetText,
}: {
  test: string;
  scope: ExprCompletion[];
  chipsOf: (text: string) => ExprChipRange[];
  bindCtx: BindCtx;
  onSetText: (text: string) => void;
}) {
  const [pick, setPick] = useState<{ chip: ExprChipRange | null; pos: PopupPos } | null>(null);
  const apiRef = useRef<ExprInputApi | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const open = (chip: ExprChipRange | null) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    setPick({
      chip: chip || null,
      pos: {
        left: r.left,
        top: Math.min(r.bottom + 4, Math.max(60, window.innerHeight - 340)),
        width: Math.max(r.width, 240),
      },
    });
  };

  return (
    <>
      <div className="props-cond-field attr-value-field" ref={wrapRef}>
        <ExprInput
          value={test}
          syncValue={test}
          placeholder="e.g. logo.src"
          completions={scope}
          apiRef={apiRef}
          // The values a condition names, drawn as the same purple chips the rest
          // of the panel shows data in — and pressing one opens the list to swap
          // it, rather than retyping a name inside a boolean.
          chipsOf={chipsOf}
          onChipClick={(chip) => open(chip)}
          onCommit={(v) => Boolean(v.trim()) && v !== test && onSetText(v.trim())}
        />
        {/* And the way a new one gets in: the same purple dot every bindable field
            has, inserting at the caret. */}
        <BindHandle active={!!pick} onOpen={() => (pick ? setPick(null) : open(null))} />
      </div>
      {pick ? (
        <FieldDataPicker
          pos={pick.pos}
          bindCtx={bindCtx}
          current={pick.chip?.path ?? null}
          onPick={(path) => {
            const chip = pick.chip;
            setPick(null);
            const next = chip
              ? apiRef.current?.replaceRange(chip.from, chip.to, path)
              : apiRef.current?.insert(path);
            if (next != null) onSetText(next);
          }}
          onClose={() => setPick(null)}
        />
      ) : null}
    </>
  );
}

// The way data gets into a field: nothing until the field is hovered, then a
// small purple dot on its top-left corner — the same purple a binding is shown
// in, so what it does is legible before it is read. Hovering the dot itself
// grows it into a +, which is the click. A button that sat there permanently
// would be chrome on every field in the panel, for something most fields never
// need.
export function BindHandle({
  active,
  onOpen,
}: {
  active: boolean;
  onOpen: (target: Element | null) => void;
}) {
  return (
    <button
      type="button"
      className={`bind-handle${active ? ' on' : ''}`}
      title="Insert data — a component prop, a CMS field"
      aria-label="Insert data"
      onClick={(e) => onOpen(e.currentTarget.closest('.props-field'))}
    >
      <span className="bind-dot" />
      <PlusIcon size={10} className="bind-plus" />
    </button>
  );
}

/** Expression default editor for prop schema: ExprInput chips + bind handle
 *  scoped to the open definition's frontmatter (props-gate ExpressionBindingField). */
export function ExpressionBindingField({
  value,
  placeholder,
  bindCtx,
  disabled,
  onChange,
}: {
  value: string;
  placeholder?: string;
  bindCtx: BindCtx;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [pick, setPick] = useState<{
    chip: ExprChipRange | null;
    pos: PopupPos;
  } | null>(null);
  const apiRef = useRef<ExprInputApi | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const scope = scopeCompletions(bindCtx || {});
  const scopeNames = new Set(scope.map((item) => item.label.split('.')[0] ?? ''));
  const chipsOf = (text: string) => scopeChips(text, scopeNames);
  const open = (chip: ExprChipRange | null): void => {
    if (disabled) return;
    const rectangle = wrapRef.current?.getBoundingClientRect();
    if (!rectangle) return;
    setPick({
      chip,
      pos: {
        left: rectangle.left,
        top: Math.min(rectangle.bottom + 4, Math.max(60, window.innerHeight - 340)),
        width: Math.max(rectangle.width, 240),
      },
    });
  };

  if (disabled) {
    return (
      <input
        aria-label="Default expression"
        value={value}
        disabled
        readOnly
        placeholder={placeholder}
      />
    );
  }

  return (
    <>
      <div className="prop-expression-binding attr-value-field props-field" ref={wrapRef}>
        <ExprInput
          value={value}
          syncValue={value}
          placeholder={placeholder}
          multiline
          wrap={false}
          completions={scope}
          apiRef={apiRef}
          chipsOf={chipsOf}
          onChipClick={open}
          onChange={onChange}
        />
        <BindHandle active={!!pick} onOpen={() => (pick ? setPick(null) : open(null))} />
      </div>
      {pick ? (
        <FieldDataPicker
          pos={pick.pos}
          bindCtx={bindCtx}
          current={pick.chip?.path ?? null}
          onPick={(path) => {
            const chip = pick.chip;
            setPick(null);
            if (chip) {
              apiRef.current?.replaceRange(chip.from, chip.to, path);
            } else {
              apiRef.current?.insert(path);
            }
          }}
          onClose={() => setPick(null)}
        />
      ) : null}
    </>
  );
}

// The picker, over a field. Positioned against whatever the handle belongs to
// rather than against the handle itself, so it lines up with the field's edge.
export function FieldDataPicker({
  pos,
  bindCtx,
  current,
  tree,
  onPick,
  onWrite,
  onClose,
}: {
  pos: PopupPos;
  bindCtx?: BindCtx;
  current?: string | null;
  tree?: DataTreeNode[] | null;
  onPick: (path: string) => void;
  onWrite?: () => void;
  onClose: () => void;
}) {
  const pick = (path: string, query: DataQuery | null) => onPick(resolvePick(path, query, bindCtx));
  useEffect(() => {
    const close = (e: MouseEvent) => {
      // The thing that opened it is not "outside": letting the mousedown close
      // it would leave the click that follows to open it straight back up.
      //
      // A chip is in that list because it opens the picker ON MOUSEDOWN — the
      // caret must not land inside a name — and React flushes this effect
      // synchronously for a discrete event, so the listener below is live
      // while the very mousedown that opened the picker is still on its way up
      // to document. Without the chip here, pressing it opened the picker and
      // closed it again before the button came back up, which looked like a
      // chip that did nothing at all. Clicking it again still closes, through
      // the same toggle that opened it.
      if (closestFrom(e.target, '.bind-menu, .bind-handle, .cm-chip')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onScroll = (e: Event) => {
      if (closestFrom(e.target, '.bind-menu')) return;
      onClose();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey); // widget-local: Escape closes the binding menu.
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <PopupSurface className="bind-menu" style={{ left: pos.left, top: pos.top, width: pos.width }}>
      <DataPicker
        tree={tree || dataTree(bindCtx || {})}
        current={current}
        entries={bindCtx?.entryNav}
        onPick={pick}
        onExpand={(node: DataTreeNode) => node.query && bindCtx?.onNeedSample?.(node.query.collection)}
        onWrite={onWrite}
        footer={!!onWrite}
      />
    </PopupSurface>
  );
}

// A prop's value, edited as what it IS: text with the data in it shown as
// chips. `Posted ` · [post.data.pubDate] reads as one field rather than as a
// binding that took the field over — so a value can be part typed and part
// bound, and either half changed without touching the other.
//
// The expression a chip stands for. Two kinds reach here: the ones in the
// chips-and-text field are DOM nodes carrying it in an attribute, and the holes
// in the code editor are `{from, to, path}` objects. Both name a value, and
// that name is what the picker's Edit row goes and opens.
function chipExpr(chip: FieldChip | null): string {
  if (!chip) return '';
  if (!isElementChip(chip)) return chip.path;
  return chip.getAttribute('data-expr') || '';
}

// What the chip STANDS FOR, which is not always what it writes: a chip reached
// through a `?` (`featured` · "?" · `.data.title`) writes the tail and means the
// whole path. The picker marks the current value by this, so opening that chip
// shows `title` ticked rather than nothing at all.
function chipPath(chip: FieldChip | null): string {
  if (chip && isElementChip(chip)) {
    return chip.getAttribute('data-full') || chip.getAttribute('data-expr') || '';
  }
  return chipExpr(chip);
}

// Clicking a chip repoints it — or, through the same menu, opens whatever
// defines it. The pencil that used to sit beside the field could only ever mean
// ONE value, so a field holding two bindings had a button that silently spoke
// for the first; per chip, the question has an answer every time.
// The braces button drops a new chip in at the caret. All of it opens the same
// picker, which is where the data itself is.
export function BindField({
  value,
  field,
  placeholder,
  autoFocus,
  bindCtx,
  dataCtx,
  apiRef,
  onChange,
}: {
  value?: PropValue;
  field?: FieldSpec;
  placeholder?: string;
  autoFocus?: boolean;
  bindCtx: BindCtx;
  dataCtx: DataCtx;
  apiRef?: RefObject<{ insert: (path: string) => void } | null>;
  onChange: (value: PropValue | undefined, commit?: boolean) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<BindInputApi>(null);
  const [menu, setMenu] = useState<{ left: number; top: number; width: number; chip: FieldChip | null } | null>(
    null,
  );
  // Editing a `const` from this file happens right under the field, the way the
  // pencil used to open it — it is the menu that asks for it now.
  const [src, setSrc] = useState<{ name: string; top: number; left: number; width: number } | null>(null);
  // The code editor, so a chip pressed inside it can be repointed in place.
  const exprApiRef = useRef<ExprInputApi | null>(null);
  const [raw, setRaw] = useState(false);
  // What the code editor draws as chips: every `${…}` hole naming a path, plus
  // every value in scope the code names outright.
  const scopeNames = new Set(
    scopeCompletions(bindCtx || {}).map((c: ExprCompletion) => c.label.split('.')[0]),
  );
  const codeChips = (text: string): ExprChipRange[] => {
    const holes = templateHoles(text);
    const taken = (from: number, to: number) => holes.some((h) => from < h.to && to > h.from);
    return [...holes, ...scopeChips(text, scopeNames).filter((c: ExprChipRange) => !taken(c.from, c.to))].sort(
      (a, b) => a.from - b.from,
    );
  };
  // Typing must not move the field out from under the caret: an expression
  // half-way to becoming a call reads as code the moment the bracket lands,
  // and swapping in the code editor mid-word would take the text with it.
  const [editing, setEditing] = useState(false);
  const parts = partsFromValue(value);
  const expr = value?.type === 'expr' ? String(value.value ?? '').trim() : '';
  // Code no field of chips and text can hold keeps the code editor.
  const showInput = !raw && (parts !== null || editing);
  // What the parts mean when they are written back — content, or an
  // expression with data in it. The value decides, so a field never changes
  // the meaning of what it was opened on.
  const mode = valueModeOf(value);
  // Written as an expression rather than as text. Booleans and numbers are the
  // obvious ones — `cols={3}` — and a prop that takes an array or an object is
  // the same thing: typing `["Designer", "Developer"]` into it has to write
  // `options={["Designer", "Developer"]}`, not `options="[\"Designer\", …]"`,
  // which is a string the component then calls .map on. It also cost the field
  // its own editor: a string is text, so the panel showed the array in a plain
  // box with no highlighting, and there was no way to type one that stayed code.
  const numeric =
    field?.type === 'number' ||
    field?.type === 'boolean' ||
    field?.type === 'code' ||
    (field?.type === 'enum' && field?.numeric);

  const open = (chip: FieldChip | null) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    setMenu({
      left: r.left,
      // Below the field, or above it when the field sits near the bottom of
      // the panel — the popup is fixed, so it would otherwise run off-screen.
      top: Math.min(r.bottom + 4, Math.max(60, window.innerHeight - 340)),
      width: Math.max(r.width, 240),
      chip: chip || null,
    });
  };

  // What the menu's Edit row does, for the chip it was opened on. Null when the
  // menu wasn't opened on a chip, or when nothing in reach defines that name —
  // and then the row isn't drawn at all, rather than drawn and inert.
  const editName = referencedName(chipExpr(menu?.chip ?? null));
  const editTarget = symbolTarget(editName, dataCtx);
  const editChip = () => {
    setMenu(null);
    if (editTarget === 'file') {
      dataCtx.onOpenSymbol?.(editName);
      return;
    }
    const r = wrapRef.current?.getBoundingClientRect();
    const width = Math.max(r?.width ?? 240, 260);
    setSrc({
      name: editName,
      top: Math.min((r?.bottom ?? 200) + 6, Math.max(60, window.innerHeight - 240)),
      left: Math.min(r?.left ?? 0, window.innerWidth - width - 12),
      width,
    });
  };

  const pick = (rawPath: string, query: DataQuery | null) => {
    const chip = menu?.chip;
    const path = resolvePick(rawPath, query, bindCtx);
    setMenu(null);
    if (!showInput) {
      // A hole in the code was pressed: repoint THAT hole and leave the program
      // around it alone. Replacing the whole expression — which is what a pick
      // used to do, since the code editor holds one — would throw away the
      // ternary the hole was written inside.
      if (chip && !isElementChip(chip)) {
        const next = exprApiRef.current?.replaceRange(chip.from, chip.to, `\${${path}}`);
        if (next != null) onChange({ type: 'expr', value: next }, true);
        return;
      }
      // The code editor holds one expression, so a pick replaces it.
      setRaw(false);
      onChange({ type: 'expr', value: path }, true);
      return;
    }
    if (chip && isElementChip(chip)) inputRef.current?.replace(chip, path);
    else inputRef.current?.insert(path);
  };

  useEffect(() => {
    if (!menu) return undefined;
    const close = (e: MouseEvent) => {
      if (closestFrom(e.target, '.bind-menu, .bind-pick')) return;
      // `.cm-chip` for the same reason as the rest: a chip opens this picker on
      // mousedown, and this listener is live before that mousedown has finished
      // reaching document — so a chip missing from the list opens the picker and
      // closes it in the one press. Only a chip in THIS field, though: pressing
      // one somewhere else is how you move on, and leaving both open left two
      // pickers over the panel, one of them about a value nobody was looking at.
      if (!(e.target instanceof Element)) {
        setMenu(null);
        return;
      }
      const chip = e.target.closest?.('.expr-chip, .cm-chip');
      if (chip && wrapRef.current?.contains(chip)) return;
      setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    const onScroll = (e: Event) => {
      // The list scrolls inside itself; the panel behind it moves the field
      // out from under it, so that one closes it.
      if (closestFrom(e.target, '.bind-menu')) return;
      setMenu(null);
    };
    const onResize = () => setMenu(null);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey); // widget-local: Escape closes the expression picker.
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [menu]);

  const list = menu && (
    <PopupSurface
      className="bind-menu"
      style={{ left: menu.left, top: menu.top, width: menu.width }}
    >
      {/* Built on every render rather than captured when the popup opened:
          stepping to another entry from inside it changes what the data IS,
          and a snapshot would go on showing the entry you stepped away from. */}
      <DataPicker
        tree={dataTree(bindCtx || {})}
        current={menu.chip?.path ?? (menu.chip ? chipPath(menu.chip) : showInput ? null : expr)}
        entries={bindCtx?.entryNav}
        onPick={pick}
        onExpand={(node: DataTreeNode) => node.query && bindCtx?.onNeedSample?.(node.query.collection)}
        onEdit={editTarget ? editChip : undefined}
        editLabel={editTarget === 'file' ? `Open where ${editName} is defined` : `Edit ${editName}`}
        onWrite={() => {
          setMenu(null);
          setRaw(true);
        }}
      />
    </PopupSurface>
  );

  const srcEditor = src && (
    <VarSourceEditor
      pos={src}
      name={src.name}
      code={dataCtx?.frontmatter || ''}
      onChangeCode={dataCtx?.onSetFrontmatter}
      onClose={() => setSrc(null)}
    />
  );

  // The field's handle inserts through here, so one picker serves both the
  // chip already in the field and the next one. Null while the code editor is
  // up: that holds one expression, so a pick replaces it instead.
  useEffect(() => {
    if (!apiRef) return undefined;
    apiRef.current = showInput ? { insert: (path) => inputRef.current?.insert(path) } : null;
    return () => {
      apiRef.current = null;
    };
  });

  if (showInput) {
    return (
      <div className="prop-expr-row bind-row" ref={wrapRef}>
        <BindInput
          ref={inputRef}
          parts={parts}
          placeholder={placeholder || 'Type, or insert data'}
          autoFocus={autoFocus}
          // A code prop's parts join as code: text beside a chip is an
          // expression with a value in it, not a sentence with one quoted into
          // it, so `[...items, other]` stays what was typed.
          onChange={(next) => {
            const result = valueFromParts(next, { numeric, mode: field?.type === 'code' ? 'code' : mode });
            onChange(isPropValue(result) ? result : undefined);
          }}
          onChipClick={(chip) => open(chip)}
          onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)}
        />
        {list}
        {srcEditor}
      </div>
    );
  }

  return (
    <div className="prop-expr-row" ref={wrapRef}>
      {/* Code, with the data in it still shown as data: an expression this
          field can't hold as chips and text — a ternary, a template, a call —
          keeps the editor, and every `${…}` hole naming a plain path is drawn
          as a chip inside it. Pressing one repoints that hole and leaves the
          program around it exactly as written. */}
      <ExprInput
        value={expr}
        syncValue={expr}
        placeholder={placeholder || ''}
        apiRef={exprApiRef}
        // Both kinds of data in one field: a `${…}` hole in a template, and a
        // value named outright — `variantClasses` in a class list is as much a
        // binding as `${post.title}` in a sentence, and only one of them used to
        // look like one.
        chipsOf={codeChips}
        onChipClick={(hit) => open(hit)}
        // Code keeps its shape: wrapping an array across the panel's width throws
        // away the indentation that says what belongs to what. It scrolls instead.
        wrap={false}
        onChange={(v) => onChange({ type: 'expr', value: v })}
        onCommit={(v) => v !== expr && onChange({ type: 'expr', value: v }, true)}
      />
      {list}
      {srcEditor}
    </div>
  );
}

// Edits one declaration's source in place: the statement is spliced back into
// the frontmatter on every keystroke, so the canvas updates as you type, the
// rest of the file is untouched, and ⌘Z behaves like any other edit.
// The value, in a box big enough to write in. A one-line field is the wrong place
// to write an array across six lines, which is what an attribute like `class:list`
// usually is — so `=` opens this, the same key the style panel's fields use for the
// same thing. It edits the value as TEXT, braces and all, because that is what the
// attribute editor round-trips.
export function ValueCodeEditor({
  pos,
  name,
  value,
  scope,
  chipsOf,
  bindCtx,
  onChange,
  onClose,
}: {
  pos: PopupPos;
  name: string;
  value: string;
  scope?: ExprCompletion[];
  chipsOf?: (text: string) => ExprChipRange[];
  bindCtx?: BindCtx;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const apiRef = useRef<ExprInputApi | null>(null);
  const [pick, setPick] = useState<{ chip: ExprChipRange | null; pos: PopupPos } | null>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !containsTarget(ref.current, e.target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true); // widget-local: Escape closes the value code editor.
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="attr-editor var-src"
      style={{ top: pos.top, left: pos.left, width: pos.width }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      }}
    >
      <div className="var-src-head">
        <CodeIcon size={12} />
        <span className="var-src-name">{name}</span>
        <span style={{ flex: 1 }} />
        <button className="ghost" title="Close" onClick={onClose}>
          <CloseIcon size={12} />
        </button>
      </div>
      <ExprInput
        multiline
        autoFocus
        // Code opened to be read keeps its shape: the indentation says what is
        // nested in what, and wrapping every long line throws that away.
        wrap={false}
        className="var-src-code"
        value={value}
        syncValue={value}
        completions={scope}
        apiRef={apiRef}
        chipsOf={chipsOf}
        onChipClick={(chip) => {
          const r = ref.current?.getBoundingClientRect();
          if (!r) return;
          setPick({
            chip: chip || null,
            pos: {
              left: r.left,
              top: Math.min(r.bottom + 4, Math.max(60, window.innerHeight - 340)),
              width: Math.max(r.width, 240),
            },
          });
        }}
        onChange={onChange}
      />
      {pick ? (
        <FieldDataPicker
          pos={pick.pos}
          bindCtx={bindCtx}
          current={pick.chip?.path ?? null}
          onPick={(path) => {
            const chip = pick.chip;
            setPick(null);
            const next = chip
              ? apiRef.current?.replaceRange(chip.from, chip.to, path)
              : apiRef.current?.insert(path);
            if (next != null) onChange(next);
          }}
          onClose={() => setPick(null)}
        />
      ) : null}
    </div>
  );
}

export function VarSourceEditor({
  pos,
  name,
  code,
  onChangeCode,
  onClose,
}: {
  pos: PopupPos;
  name: string;
  code: string;
  onChangeCode?: (code: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const codeRef = useRef(code);
  codeRef.current = code;
  const [draft, setDraft] = useState<string>(() => findDeclaration(code, name)?.statement ?? '');
  // What is wrong with the draft, once there has been a reason to say. Empty
  // until the first commit: a statement is unfinished for most of the time it
  // takes to type one, and going red at every keystroke would be nagging about
  // a mistake that hasn't been made yet.
  const [error, setError] = useState('');
  const rangeRef = useRef<{ start: number; end: number } | null>(null);

  const apply = (text: string) => {
    const src = codeRef.current;
    // Re-locate on every write: the surrounding code can shift under us (an
    // undo, an edit elsewhere). Renaming the variable inside this editor is
    // the one case the lookup can't follow — fall back to where we last wrote.
    const found = findDeclaration(src, name);
    const range = found ? { start: found.start, end: found.end } : rangeRef.current;
    if (!range) return;
    rangeRef.current = { start: range.start, end: range.start + text.length };
    onChangeCode?.(src.slice(0, range.start) + text + src.slice(range.end));
  };

  // Nothing is written while typing. This is code being spliced into a file the
  // site is compiled from, so every keystroke used to be compiled — and the
  // half-finished shape of a statement is a build error, which replaced the
  // preview with a stack trace you then had to wait out. It goes in when you
  // leave the field, and only if it parses.
  const commit = (text: string): boolean => {
    if (text === draft && error) return false;
    const verdict = checkStatement(text);
    if (!verdict.ok) {
      setError(verdict.message ?? '');
      return false;
    }
    setError('');
    if (text !== (findDeclaration(codeRef.current, name)?.statement ?? '')) apply(text);
    return true;
  };

  // Capture phase: what's inside is CodeMirror and what's around it is the
  // panel's own pointer/key handling, either of which can stop an event before
  // a bubbling listener on the document would see it.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current || containsTarget(ref.current, e.target)) return;
      // A press outside commits, the way leaving any field does — and if that
      // fails, the popup stays up holding the message. Closing on the press
      // that produced the error would be showing it to nobody. Escape and the
      // × still close, so this is a reason to stay, not a trap.
      if (commit(draftRef.current)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true); // widget-local: Escape closes the declaration editor.
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  });

  // Read by the document listener above, which is registered once per render
  // and must not close over a stale draft.
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Outside edits (undo) reach the editor as a changed statement; our own
  // writes come back identical, so typing isn't fought.
  const external = findDeclaration(code, name)?.statement;

  return (
    <div
      ref={ref}
      className="attr-editor var-src"
      style={{ top: pos.top, left: pos.left, width: pos.width }}
      // Escape typed inside the code editor closes the popup, independently of
      // the document listener above.
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="var-src-head">
        <CodeIcon size={12} />
        <span className="var-src-name">{name}</span>
        <span style={{ flex: 1 }} />
        <button className="ghost" title="Close" onClick={onClose}>
          <CloseIcon size={12} />
        </button>
      </div>
      <ExprInput
        multiline
        autoFocus
        className="var-src-code"
        value={draft}
        syncValue={external ?? draft}
        invalid={!!error}
        onChange={(text) => {
          setDraft(text);
          // Only once it has already gone red: then it is a correction being
          // watched for, not a running commentary on an unfinished line.
          if (error) setError(checkStatement(text).ok ? '' : error);
        }}
        onCommit={commit}
      />
      {error ? (
        <div className="var-src-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
