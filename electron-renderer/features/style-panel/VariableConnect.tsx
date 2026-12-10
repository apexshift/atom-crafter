import { cloneElement, isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MutableRefObject, ReactElement, ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { ProjectVariable } from './lib/embed-sources'
import { panelBox, panelSpan } from '../../primitives/ui/panel-box'
import { caretOffset, highlightCss, setCaretOffset, stepNumberAt, stepSize } from './lib/css-code'
import CustomValue, { doesNotFit } from '../../primitives/ui/CustomValueEditor.jsx'
import { STYLE_TOKEN_VALUE_SELECTOR } from './styleFieldUndo'
import { consumeChooserHold, markChooserHold } from './useStyleFieldDraft'
import { insertBinding } from './lib/insert-binding'
import { UNTYPED_VARIABLE_TYPE } from './lib/variable-type'
import { inOwnedPopup, registerPopupLayer } from './lib/popup-layer'
import {
  ensureSharedProjectVars,
  peekSharedVars,
  subscribeSharedVars,
} from './lib/shared-project-vars'
import './embed-editor.css'
import { useHostReader } from './styleStoreReader'
import { useStyleStore } from './useStyleStore'
import { tellStylePreview } from '../../app/styleCanvasHost.ts'
import {
  CheckIcon, PlusIcon, ChevronRightIcon,
  ColorTypeIcon, NumberTypeIcon, PercentageTypeIcon, FontFamilyTypeIcon, SizeTypeIcon,
  variableTypeGlyph as tokenGlyph,
} from '../../primitives/icons/index.ts'

// Read the current value out of the wrapped <input> child, so callers don't have to
// thread it through — children IS the input element, and its `value` is the field draft.
function childValue(children: ReactNode): string {
  // eslint-disable-next-line local/no-unvalidated-assertion
  return isValidElement(children) && typeof (children.props as { value?: unknown }).value === 'string'
    // eslint-disable-next-line local/no-unvalidated-assertion
    ? (children.props as { value: string }).value
    : ''
}
// The wrapped input's placeholder ("Auto", "0", …). The rich field replaces that
// input on screen, so it has to show the same hint when the value is empty.
function childPlaceholder(children: ReactNode): string {
  // eslint-disable-next-line local/no-unvalidated-assertion
  const p = isValidElement(children) ? (children.props as { placeholder?: unknown }).placeholder : undefined
  return typeof p === 'string' ? p : ''
}

// A binding's display name — parsed from the custom-property tail (…--<name> → <name>),
// used as the chip label until the exact variable name resolves from the loaded list.
function bindingName(binding: string): string {
  const inner = binding.replace(/^var\(\s*/i, '').replace(/\s*\)\s*$/i, '').split(',')[0].trim()
  const parts = inner.split('--').filter(Boolean)
  return parts[parts.length - 1] ?? inner
}

// the host can append a resolved value to size-variable names on either side of the
// bridge (`space/2 (12px)`). Keep both forms because some projects include that text
// in the variable's actual name while others add it only to the property readback.
function nativeVariableNames(value: string): string[] {
  const exact = value.trim()
  const withoutResolved = exact.replace(/\s+\([^()]+\)\s*$/, '').trim()
  return withoutResolved && withoutResolved !== exact ? [exact, withoutResolved] : [exact]
}

// Per-type variable glyphs (the editor's), keyed by the variable's `type`; any other type
// (Size included) uses the Size glyph.
function VariableTypeIcon({ type }: { type: string }) {
  switch (type) {
    case 'Color': return <ColorTypeIcon />
    case 'Number': return <NumberTypeIcon />
    case 'Percentage': return <PercentageTypeIcon />
    case 'FontFamily': return <FontFamilyTypeIcon />
    default: return <SizeTypeIcon />
  }
}

// Which variable types make sense for the property being edited: a color property
// (color / *-color / fill / stroke) shows only Color variables; font-family shows only
// FontFamily; everything else shows anything BUT Color and FontFamily (sizes / numbers /
// percentages). No prop → no filter (show all).
const COLOR_PROP_RE = /(?:^|-)color$/
// Properties whose value is a keyword/string rather than a length/number/color — a
// FontFamily (string) variable is a valid connection for these.
const STRING_PROPS = new Set([
  'font-family',
  'text-transform', 'text-align', 'text-decoration', 'text-decoration-line',
  'text-decoration-style', 'text-decoration-skip-ink', 'font-style', 'white-space',
  'word-break', 'overflow-wrap', 'text-overflow', 'text-wrap', 'direction',
  'display', 'position', 'float', 'clear', 'visibility', 'box-sizing',
  'overflow', 'overflow-x', 'overflow-y', 'cursor', 'pointer-events',
  'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-self',
  'justify-self', 'justify-items', 'align-content', 'place-content', 'place-items',
  'place-self', 'grid-auto-flow',
  'background-repeat', 'background-attachment', 'background-clip', 'background-origin',
  'background-blend-mode', 'mix-blend-mode', 'object-fit',
  'border-style', 'border-top-style', 'border-right-style', 'border-bottom-style',
  'border-left-style', 'outline-style', 'column-rule-style', 'column-span',
  'backface-visibility', 'transform-style', 'will-change',
])
function varTypeAllowed(prop: string | undefined, type: string): boolean {
  // No property to filter, or a custom property with no known syntax.
  // String is a known type and stays on the rules below.
  if (!prop || type === UNTYPED_VARIABLE_TYPE) return true
  const p = prop.toLowerCase()
  if (COLOR_PROP_RE.test(p) || p === 'fill' || p === 'stroke') return type === 'Color'
  // A keyword field takes FontFamily or String. CSS-wide keywords are String.
  if (STRING_PROPS.has(p)) return type === 'FontFamily' || type === 'String'
  return type !== 'Color' && type !== 'FontFamily'
}

// Nest variables Collection → Group → variable (a group may be empty for a variable
// that isn't in a folder). Input is pre-sorted, so map insertion order is stable.
type VarCollection = { collection: string; groups: Array<{ group: string; items: ProjectVariable[] }> }
function byCollection(vars: ProjectVariable[]): VarCollection[] {
  const colls = new Map<string, Map<string, ProjectVariable[]>>()
  for (const v of vars) {
    let groups = colls.get(v.collection)
    if (!groups) { groups = new Map(); colls.set(v.collection, groups) }
    const list = groups.get(v.group)
    if (list) list.push(v)
    else groups.set(v.group, [v])
  }
  return [...colls.entries()].map(([collection, groups]) => ({
    collection,
    groups: [...groups.entries()].map(([group, items]) => ({ group, items })),
  }))
}

// Project variables are shared across VariableConnect instances for the open
// project only (#798): keyed by `projectPath`, invalidated on switch. A binding
// may read back as the variable's NAME (not var(…)), so chips match name OR
// var(…) binding. Streamed progressively; instances subscribe as entries resolve.
export function useSharedVars(active: boolean): { vars: ProjectVariable[]; loading: boolean } {
  const [, force] = useState(0)
  const reader = useHostReader()
  const projectPath = useStyleStore((s) => s.projectPath)
  useEffect(() => {
    if (!active) return
    ensureSharedProjectVars(reader)
    return subscribeSharedVars(() => force((n) => n + 1))
  }, [active, reader, projectPath])
  const snap = peekSharedVars()
  const scoped = snap.projectPath === (projectPath ?? null) ? snap.vars : []
  return { vars: scoped, loading: snap.projectPath === (projectPath ?? null) ? !snap.done : true }
}

// Where the picker sits horizontally.
//
// Inside the style panel it spans the panel, flush with both edges — the editor's shape,
// and what the panel's own fields are drawn around. It's portaled to <body>, so it has
// to measure the panel itself (panelSpan, in lib/panel-box).
//
// Anywhere else — the Variables view, whose rows are their own panel — there is no such
// column to span, and panelSpan's last resort is the style panel's published box. That
// put the menu across the app, on top of a panel the click had nothing to do with. With
// no panel around the anchor, the picker belongs under the thing that opened it.
const FREE_MIN_WIDTH = 280
const FREE_MAX_WIDTH = 420
function pickerSpan(anchor: HTMLElement): { left: number; width: number } {
  if (panelBox(anchor)) return panelSpan(anchor)
  const margin = 8
  const row = (anchor.parentElement ?? anchor).getBoundingClientRect()
  // At least readable, at most not a curtain — and never wider than the window.
  const width = Math.min(Math.max(row.width, FREE_MIN_WIDTH), FREE_MAX_WIDTH, window.innerWidth - margin * 2)
  // Left-aligned with the row, pushed back in if that would hang off the edge.
  const left = Math.max(margin, Math.min(row.left, window.innerWidth - width - margin))
  return { left, width }
}

// The picker popup: search field + grouped variable list (name + value). Portaled to
// <body>, anchored to the dot and clamped into the viewport.
export function VariablePicker({ anchor, vars, loading, prop, selectedBinding, onPick, onClose, onHighlight }: {
  anchor: HTMLElement
  vars: ProjectVariable[]
  loading: boolean
  prop?: string
  /** The currently-applied binding — highlighted and scrolled into view on open. */
  selectedBinding?: string
  onPick: (binding: string) => void
  onClose: () => void
  /** The row the arrow keys are on. `null` is no row. */
  onHighlight?: (binding: string | null) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  // This popup belongs to the field it was opened from — see lib/popup-layer. A
  // layout effect, so it is on the register before the search box takes focus and
  // blurs that field.
  useLayoutEffect(() => registerPopupLayer(ref.current, anchor), [anchor])
  const [q, setQ] = useState('')
  const [highlight, setHighlight] = useState<number | null>(null)
  const highlightRef = useRef(highlight)
  const visibleRef = useRef<ProjectVariable[]>([])
  const onPickRef = useRef(onPick)
  const onHighlightRef = useRef(onHighlight)
  // Scroll the selected item to the middle of the list, once, when it first mounts.
  const scrolledToSelected = useRef(false)
  const selectedItemRef = (el: HTMLButtonElement | null) => {
    if (!el || scrolledToSelected.current) return
    scrolledToSelected.current = true
    const list = el.closest<HTMLElement>('.embed-editor_varpicker-list')
    if (!list) return
    const l = list.getBoundingClientRect()
    const e = el.getBoundingClientRect()
    list.scrollTop += (e.top - l.top) - (list.clientHeight - el.clientHeight) / 2
  }
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  // Measure the hidden first pass at the final width, so the height the positioning
  // effect reads is the height it will actually have.
  const [style, setStyle] = useState<CSSProperties>(() => ({ position: 'fixed', top: 0, ...pickerSpan(anchor), visibility: 'hidden' }))
  const toggleCollapse = (name: string) => setCollapsed((prev) => {
    const next = new Set(prev)
    if (next.has(name)) next.delete(name); else next.add(name)
    return next
  })

  // Autofocus the search on open. React's `autoFocus` no-ops because the picker mounts
  // with `visibility: hidden` (a hidden element can't take focus); focus it on the next
  // frame, once the positioning effect has made it visible.
  useEffect(() => {
    const id = requestAnimationFrame(() => searchRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [])

  // Drops below the row that owns the anchor (the dot's wrapper, or the chip's cell),
  // flipping above only if it would overflow the bottom. Its width and left edge come
  // from pickerSpan: the style panel's span inside the panel, the row's own otherwise.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const margin = 8
    const row = (anchor.parentElement ?? anchor).getBoundingClientRect()
    const { height } = el.getBoundingClientRect()
    const { left, width } = pickerSpan(anchor)
    const below = row.bottom + 4
    if (below + height <= window.innerHeight - margin) {
      // Below the row: its TOP is the edge that must stay put, and it already
      // does. Filtering shortens it from the bottom, which is where the empty
      // space belongs.
      setStyle({
        position: 'fixed',
        top: below,
        left,
        width,
        maxHeight: Math.max(0, window.innerHeight - below - margin),
        visibility: 'visible',
      })
      return
    }
    // Flipped above: anchor the BOTTOM to the row rather than working out a top
    // from the height it happens to have right now.
    //
    // A top computed once is a top that stops being right the moment the list
    // gets shorter — and the list gets shorter on every keystroke. The box then
    // shrank away from the field it belongs to, leaving a growing gap between
    // them while its top edge stayed nailed where it opened. Held by the bottom,
    // it stays against the field and grows upward into the space it has.
    setStyle({
      position: 'fixed',
      bottom: Math.max(margin, window.innerHeight - (row.top - 4)),
      left,
      width,
      maxHeight: Math.max(0, row.top - 4 - margin),
      visibility: 'visible',
    })
  }, [anchor])

  useEffect(() => {
    let swallowClick: ((ev: Event) => void) | null = null
    const onDown = (e: PointerEvent) => {
      // eslint-disable-next-line local/no-unvalidated-assertion
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor.contains(t)) return
      onClose()
      // Consume the dismiss gesture: swallow the click this pointerdown becomes, so the
      // element under the pointer (e.g. a section's collapse toggle) isn't ALSO activated.
      swallowClick = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); document.removeEventListener('click', swallowClick!, true); swallowClick = null }
      document.addEventListener('click', swallowClick, true)
      window.setTimeout(() => { if (swallowClick) { document.removeEventListener('click', swallowClick, true); swallowClick = null } }, 300)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return }
      const list = visibleRef.current
      if (e.key === 'Enter') {
        const row = highlightRef.current == null ? undefined : list[highlightRef.current]
        if (!row) return
        e.preventDefault()
        e.stopPropagation()
        onPickRef.current(row.binding)
        return
      }
      const down = e.key === 'ArrowDown' || e.key === 'ArrowRight'
      const up = e.key === 'ArrowUp' || e.key === 'ArrowLeft'
      if ((!down && !up) || !list.length) return
      e.preventDefault()
      e.stopPropagation()
      setHighlight((i) => (down
        ? (i == null ? 0 : Math.min(list.length - 1, i + 1))
        : (i == null ? list.length - 1 : Math.max(0, i - 1))))
    }
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target
      if (!(t instanceof Node)) return
      if (ref.current?.contains(t) || anchor.contains(t)) return
      onClose()
    }
    document.addEventListener('pointerdown', onDown, true)
    // widget-local: Arrow keys, Enter, and Escape move inside the open variable chooser.
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('focusin', onFocusIn, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('focusin', onFocusIn, true)
      // NOTE: deliberately do NOT remove the swallow-click listener here. Closing the
      // popup unmounts this picker (running cleanup) BEFORE the pending click fires, so
      // removing it here would let that click through to the element underneath. It
      // removes itself once it swallows the click (or via its own 300ms fallback).
    }
  }, [anchor, onClose])

  // Lock the panel's scroll while the picker is open — it covers most of the panel, so
  // scrolling the rows behind it is disorienting (and moves the picker's anchor).
  // Hiding overflow removes the scrollbar; if it took up space (a classic, non-overlay
  // scrollbar), reserve that width as padding so the panel content doesn't shift.
  useEffect(() => {
    const scroller = panelBox(anchor)
    if (!scroller) return
    const barWidth = scroller.offsetWidth - scroller.clientWidth
    const prevOverflow = scroller.style.overflow
    const prevPad = scroller.style.paddingRight
    scroller.style.overflow = 'hidden'
    if (barWidth > 0) scroller.style.paddingRight = `${parseFloat(getComputedStyle(scroller).paddingRight) + barWidth}px`
    return () => { scroller.style.overflow = prevOverflow; scroller.style.paddingRight = prevPad }
  }, [anchor])

  // Type-filter for the property being edited, then sort for a stable Collection →
  // Group → name view.
  const typed = vars.filter((v) => varTypeAllowed(prop, v.type))
  const sorted = [...typed].sort((a, b) => a.collection.localeCompare(b.collection) || a.group.localeCompare(b.group) || a.name.localeCompare(b.name))
  const query = q.trim().toLowerCase()
  const filtered = query ? sorted.filter((v) => `${v.collection}/${v.group}/${v.name} ${v.value}`.toLowerCase().includes(query)) : sorted
  const visible = byCollection(filtered).flatMap(({ collection, groups }) => (
    query || !collapsed.has(collection) ? groups.flatMap((g) => g.items) : []
  ))
  visibleRef.current = visible
  highlightRef.current = highlight
  onPickRef.current = onPick
  onHighlightRef.current = onHighlight
  const highlightedBinding = highlight != null && highlight < visible.length ? visible[highlight].binding : null

  useLayoutEffect(() => {
    if (highlight != null && highlight >= visible.length) setHighlight(null)
  }, [highlight, visible.length])

  useLayoutEffect(() => {
    onHighlightRef.current?.(highlightedBinding)
  }, [highlightedBinding])

  useLayoutEffect(() => {
    if (highlight == null) return
    ref.current?.querySelectorAll<HTMLElement>('.embed-editor_varpicker-item')[highlight]?.scrollIntoView({ block: 'nearest' })
  }, [highlight])

  return createPortal(
    <div ref={ref} className="embed-editor_varpicker" role="dialog" aria-label="Connect to variable" style={style}>
      <input
        ref={searchRef}
        className="u-input embed-editor_varpicker-search"
        value={q}
        placeholder="Search variables, functions"
        spellCheck={false}
        autoFocus
        onChange={(e) => { setQ(e.target.value); setHighlight(null) }}
        aria-label="Search variables"
      />
      <div className="embed-editor_varpicker-list">
        {loading && !vars.length ? (
          <p className="embed-editor_varpicker-empty">Loading variables…</p>
        ) : !filtered.length ? (
          <p className="embed-editor_varpicker-empty">No variables found.</p>
        ) : (
          byCollection(filtered).map(({ collection, groups }) => {
            // A search always expands (so matches aren't hidden behind a collapsed head).
            const open = !!query || !collapsed.has(collection)
            return (
              <div key={collection} className="embed-editor_varpicker-collection">
                <button type="button" className="embed-editor_varpicker-collection-head" aria-expanded={open} onClick={() => toggleCollapse(collection)}>
                  <span className="embed-editor_varpicker-collection-name">{collection}</span>
                  <span className={`embed-editor_varpicker-collection-arrow ${open ? 'is-open' : ''}`} aria-hidden="true"><ChevronRightIcon /></span>
                </button>
                {open ? groups.map(({ group, items }) => (
                  <div key={group || '_'} className="embed-editor_varpicker-group">
                    {group ? <div className="embed-editor_varpicker-group-name">{group}</div> : null}
                    {items.map((v) => {
                      const selected = !!selectedBinding && v.binding === selectedBinding
                      const highlighted = highlight != null && visible[highlight] === v
                      return (
                        <button key={v.binding} ref={selected ? selectedItemRef : undefined} type="button" className={`embed-editor_varpicker-item${selected ? ' is-selected' : ''}${highlighted ? ' is-highlighted' : ''}`} aria-current={selected || undefined} onMouseEnter={() => { const index = visible.indexOf(v); if (index >= 0) setHighlight(index) }} onClick={() => onPick(v.binding)} title={`${collection} / ${group ? `${group} / ` : ''}${v.name}${v.value ? ` — ${v.value}` : ''}`}>
                          <span className="embed-editor_varpicker-item-icon" aria-hidden="true"><VariableTypeIcon type={v.type} /></span>
                          <span className="embed-editor_varpicker-item-name">{v.name}</span>
                          <span className="embed-editor_varpicker-item-value">{v.value}</span>
                          {selected ? <span className="embed-editor_varpicker-item-check" aria-hidden="true"><CheckIcon /></span> : null}
                        </button>
                      )
                    })}
                  </div>
                )) : null}
              </div>
            )
          })
        )}
      </div>
    </div>,
    document.body,
  )
}

// ── Inline token editor ──────────────────────────────────────────────────────
// The applied variable renders as a purple chip *inside* the field, with editable
// text on either side (type `calc(` in front, ` + 10px)` behind, backspace to
// delete the whole chip). It's a contentEditable — a plain <input> can't hold an
// atomic, cursor-navigable token — that drives the real (hidden) <input> so the
// field's existing draft/live/commit logic runs unchanged: we push edits in via the
// native value setter + an `input` event, and mirror focus/blur so the parent's
// onFocus guard and onBlur commit still fire.



function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// One variable in the field, as it is drawn and as it is written back.
type Chip = { text: string; name: string; type: string }

// What the chips amount to, for the effects that redraw when they change.
const chipKey = (chips: Chip[]): string => chips.map((c) => `${c.text}|${c.name}|${c.type}`).join(',')

// The chip markup embedded in the contentEditable. `contenteditable="false"` makes it
// atomic (a single backspace removes it); `data-chip` marks it for serialization, and
// carries the text it stands for — a value can hold several variables, and each has to
// serialize back to its own, not to whichever one the field was opened on.
function tokenChipHtml(chip: Chip): string {
  return (
    `<span class="embed-editor_varconnect-token" contenteditable="false" data-chip="1" data-binding="${escapeHtml(chip.text)}">` +
    `<span class="embed-editor_varconnect-token-icon">${tokenGlyph(chip.type)}</span>` +
    `<span class="embed-editor_varconnect-token-name">${escapeHtml(chip.name)}</span>` +
    '</span>'
  )
}

// Value → contentEditable HTML: literal text, the chip in place of the variable, more
// literal text. Zero-width spaces guarantee a caret slot on either side of the chip when
// it sits at the start/end of the value — browsers won't let you type in front of a
// leading, or behind a trailing, non-editable node (so without the leading one you can't
// type `calc(` before a variable that IS the whole value). serializeTokens strips them.
export function buildTokenHtml(value: string, chips: Chip[], code = false): string {
  const write = code ? highlightCss : escapeHtml
  if (!chips.length) return write(value)
  let out = ''
  let at = 0
  chips.forEach((chip, index) => {
    const idx = value.indexOf(chip.text, at)
    if (idx < 0) return
    let before = spaceRun(write(value.slice(at, idx)))
    if (before === '' && index === 0) before = '\u200B'
    out += before + tokenChipHtml(chip)
    at = idx + chip.text.length
  })
  let after = spaceRun(write(value.slice(at)))
  if (after === '') after = '\u200B'
  return out + after
}

// The space in `var(--space-1) var(--space-2)`, wrapped so it survives.
//
// The single-line field is a flex container (it centres the chip in a 26px row),
// and a flex container drops any run of text between two elements that is only
// whitespace: it never becomes a flex item, so the space had no width and — worse
// — no caret position. Two chips sat welded together with nowhere to click
// between them. Inside an element it is an item like any other.
//
// Only whitespace-only runs: text with anything else in it is a flex item
// already, and the serializer reads text nodes wherever they are, so nothing
// about the value changes either way.
function spaceRun(html: string): string {
  if (html === '' || html.trim() !== '') return html
  return `<span class="embed-editor_varconnect-space">${html}</span>`
}

// The field's text with the chip standing in as a single character — what the
// colouring is recomputed from, and what the caret offsets below count. The
// zero-width spaces buildTokenHtml adds are text like any other, so they stay:
// dropping them here would shift every offset after the chip.
const CHIP_MARK = '\u0000'
function fieldText(root: HTMLElement): string {
  let out = ''
  const walk = (node: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) out += child.textContent ?? ''
      else if (child instanceof HTMLElement && child.dataset.chip != null) out += CHIP_MARK
      else if (child instanceof HTMLElement && child.tagName === 'BR') { /* browser filler */ }
      else walk(child)
    })
  }
  walk(root)
  return out
}

/** The chips the field is showing, in the order they appear — read back before a
 *  repaint so each mark in the text is redrawn as the chip it actually was. */
function chipsOf(root: HTMLElement): Chip[] {
  return [...root.querySelectorAll<HTMLElement>('[data-chip]')].map((el) => ({
    text: el.dataset.binding ?? '',
    name: el.querySelector('.embed-editor_varconnect-token-name')?.textContent ?? '',
    type: el.dataset.type ?? 'Size',
  }))
}

/** Re-draw the field from `text`, keeping its chips, and put the caret at `at`. */
function paint(root: HTMLElement, text: string, at: number | null, chips: Chip[]): void {
  const parts = text.split(CHIP_MARK)
  let html = highlightCss(parts[0])
  for (let i = 1; i < parts.length; i++) {
    const chip = chips[i - 1]
    html += (chip ? tokenChipHtml(chip) : '') + highlightCss(parts[i])
  }
  if (html === root.innerHTML) return
  root.innerHTML = html
  if (at != null) setCaretOffset(root, at)
}

// contentEditable → value string. The chip serializes to `bare` when it stands alone and
// to `varForm` once wrapped in text. Callers pass the var(--…) binding for both, so the
// variable stays linked whether it's lone (`var(--x)`) or wrapped (`calc(var(--x) + 10px)`)
// — writing the plain variable NAME instead would make the host store a custom value and
// unlink it. The two params stay distinct for callers that want a different lone form.
export function serializeTokens(root: HTMLElement, bare: string, varForm: string): string {
  let out = ''
  let hasText = false
  // Each chip's own variable, in the order they appear — a value can hold several,
  // and every one of them has to come back as itself.
  const chips: string[] = []
  // Walk recursively: contentEditable may nest typed text inside a <div>/<span> it
  // inserts, so a flat childNodes pass could miss the chip (and capture its visible
  // label instead of the binding). A chip is atomic — record it, never descend into it.
  const walk = (node: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.textContent ?? ''
        out += t
        if (t.replace(/\u200B/g, '').trim() !== '') hasText = true
      } else if (child instanceof HTMLElement && child.dataset.chip != null) {
        chips.push(child.dataset.binding ?? '')
        out += '\u0000' // the variable — resolved below once we know if it stands alone
      } else if (child instanceof HTMLElement && child.tagName === 'BR') {
        // ignore line breaks the browser may insert
      } else {
        walk(child)
      }
    })
  }
  walk(root)
  // The lone form is for a field holding one variable and nothing else — that is
  // what a native binding reads back as. Anything else writes var(…) per chip.
  let at = 0
  return out
    .replace(/\u0000/g, () => {
      const binding = chips[at++]
      if (chips.length === 1 && !hasText) return bare
      return binding || varForm
    })
    .replace(/\u200B/g, '')
}

// Move a collapsed caret across the atomic chip when it sits right at the chip's edge —
// browsers otherwise stall there, so you can't arrow behind a lone variable to type
// `!important`. Returns true when it handled the key (so the caller preventDefaults).
function jumpCaretPastChip(root: HTMLElement, dir: 'left' | 'right'): boolean {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false
  const chip = root.querySelector<HTMLElement>('[data-chip]')
  if (!chip) return false
  const { startContainer: node, startOffset: off } = sel.getRangeAt(0)
  const before = chip.previousSibling
  const after = chip.nextSibling
  const place = (n: Node, o: number) => {
    const r = document.createRange()
    r.setStart(n, o); r.collapse(true)
    sel.removeAllRanges(); sel.addRange(r)
  }
  // Caret is immediately before the chip (end of the preceding text node, or the root
  // slot just before it) → drop it just after the chip, and vice-versa.
  const beforeLen = before?.textContent?.length ?? 0
  const rightAdjacent = (node === before && off === beforeLen) || (node === root && root.childNodes[off] === chip)
  const leftAdjacent = (node === after && off === 0) || (node === root && root.childNodes[off - 1] === chip)
  if (dir === 'right' && rightAdjacent && after) { place(after, 0); return true }
  if (dir === 'left' && leftAdjacent && before) { place(before, beforeLen); return true }
  return false
}

// The keys bracket-matching cares about (see the handler below).
const BRACKET_KEYS = new Set(['(', ')', 'Backspace'])

// `var(` or `--` just typed in front of the caret. The range is the prefix to
// take back out, measured in the field text before this key lands.
function typedChooserPrefix(text: string, caret: number, key: string): { from: number; to: number } | null {
  if (key === '(' && text.slice(0, caret).toLowerCase().endsWith('var')) return { from: caret - 3, to: caret }
  if (key === '-' && caret > 0 && text[caret - 1] === '-') return { from: caret - 1, to: caret }
  return null
}

function TokenField({
  value, chips, chipBare, chipVar, className, ariaLabel, placeholder, disabled, code, stepMin,
  editorRef, onFocusField, onCommit, onAbandon, onDraft, onChipClick,
}: {
  value: string
  chips: Chip[]
  chipBare: string
  chipVar: string
  className: string
  ariaLabel: string
  /** Shown while the field is empty, like the input's own placeholder. */
  placeholder?: string
  disabled?: boolean
  editorRef: MutableRefObject<HTMLDivElement | null>
  onFocusField: () => void
  /** Serialized value on blur — pushed to the field and committed there. No live writes
   *  fire while typing: a partial expression (`calc(var(…)`, or `cvar(…)` mid-keystroke)
   *  is invalid CSS and the host coerces it to 0 on the canvas. The finished value applies
   *  on blur instead. */
  onCommit: (value: string) => void
  /** The chooser took focus. Put the committed value back. Do not store the strip. */
  onAbandon: () => void
  /** The value as it is being typed. Nothing is written — this is for whatever
   *  is watching the field rather than storing it. */
  onDraft?: (value: string) => void
  onChipClick: () => void
  /** Treat the value as code: colour it as it is typed, and let the arrow keys
   *  step the number the caret is in. */
  code?: boolean
  /** Floor for arrow-stepping, when the property has one (padding at 0). */
  stepMin?: number
}) {
  // Tracks the value the DOM already reflects, so our own edits (which round-trip back
  // through `value`) don't rebuild innerHTML and reset the caret.
  const synced = useRef<string | null>(null)
  // Every edit, to whoever is holding this field's value. Recorded as synced too: a
  // parent that stores it hands it straight back as `value`, and rebuilding the field
  // from a value it already shows would throw the caret to the end mid-word.
  const report = (el: HTMLElement) => {
    const next = serializeTokens(el, chipBare, chipVar)
    synced.current = next
    onDraft?.(next)
  }

  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el || value === synced.current) return
    synced.current = value
    // Rebuilding replaces every node in here, and the caret — with the focus — goes
    // with them. That is fine for a field nobody is in, and it is what happens on
    // every keystroke otherwise: a live-writing field (an object-position offset,
    // say) writes as you type, the value comes back normalised a beat later, and the
    // field you are typing in is torn out from under you. So carry the caret across.
    const focused = el.ownerDocument.activeElement === el
    const at = focused ? caretOffset(el) : null
    el.innerHTML = buildTokenHtml(value, chips, code)
    if (!focused) return
    el.focus()
    if (at != null) setCaretOffset(el, Math.min(at, fieldText(el).length))
  }, [value, chipKey(chips), code, editorRef])

  // Refresh the chip label if it resolves later (async variable load) — but only while
  // unfocused, so an active caret is never disturbed.
  useEffect(() => {
    const el = editorRef.current
    if (!el || document.activeElement === el) return
    synced.current = value
    el.innerHTML = buildTokenHtml(value, chips, code)
  }, [chipKey(chips), code])

  return (
    <div
      ref={editorRef}
      className={className}
      contentEditable={!disabled}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="false"
      aria-label={ariaLabel}
      data-placeholder={placeholder || undefined}
      spellCheck={false}
      onFocus={onFocusField}
      onBlur={() => {
        const el = editorRef.current
        // Opening the chooser moves focus to its search field. The text left
        // after the prefix is stripped is not a value to store.
        if (el && consumeChooserHold(el)) {
          onAbandon()
          return
        }
        onCommit(el ? serializeTokens(el, chipBare, chipVar) : '')
      }}
      onInput={(e) => {
        const el = e.currentTarget
        // What the field holds right now — not a write, just a reading. The
        // commit still waits for blur (a half-typed expression is invalid CSS
        // and applying it would flash the canvas), but anything that only
        // WATCHES the value — a badge saying this size cannot be enlarged —
        // has to move with the keystroke or it is telling you about the value
        // you had a moment ago.
        report(el)
        // Re-colour what was just typed. The browser has already put the
        // characters in; this replaces the markup around them and puts the
        // caret back where it was, counted in characters rather than nodes.
        if (!code) return
        paint(el, fieldText(el), caretOffset(el), chipsOf(el))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); return }
        // Brackets, the way an editor does them — a CSS value is nested calls more
        // often than not, and `calc(min(` is four keystrokes of closing parens to
        // remember. Typing `(` puts the pair in and leaves the caret between them;
        // typing `)` where one already sits steps over it instead of doubling it;
        // backspacing between an empty pair takes both. Only with a collapsed caret:
        // over a selection these keys mean what they always did.
        if (code && !e.metaKey && !e.ctrlKey && !e.altKey && BRACKET_KEYS.has(e.key)) {
          const el = e.currentTarget
          const at = caretOffset(el)
          const collapsed = el.ownerDocument.getSelection()?.isCollapsed !== false
          if (at != null && collapsed) {
            const text = fieldText(el)
            const put = (next: string, caret: number) => {
              e.preventDefault()
              paint(el, next, caret, chipsOf(el))
              report(el)
            }
            if (e.key === '(') { put(`${text.slice(0, at)}()${text.slice(at)}`, at + 1); return }
            if (e.key === ')' && text[at] === ')') { put(text, at + 1); return }
            if (e.key === 'Backspace' && text[at - 1] === '(' && text[at] === ')') {
              put(text.slice(0, at - 1) + text.slice(at + 1), at - 1)
              return
            }
          }
        }
        if (code && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          const el = e.currentTarget
          const at = caretOffset(el)
          const step = stepSize(e) * (e.key === 'ArrowUp' ? 1 : -1)
          const next = at == null ? null : stepNumberAt(fieldText(el), at, step, stepMin)
          // No number under the caret — let the key do whatever it normally does.
          if (!next) return
          e.preventDefault()
          paint(el, next.text, next.caret, chipsOf(el))
          report(el)
          return
        }
        if (e.key === 'ArrowRight' && jumpCaretPastChip(e.currentTarget, 'right')) e.preventDefault()
        else if (e.key === 'ArrowLeft' && jumpCaretPastChip(e.currentTarget, 'left')) e.preventDefault()
      }}
      onMouseDown={(e) => {
        // eslint-disable-next-line local/no-unvalidated-assertion
        if ((e.target as HTMLElement).closest('[data-chip]')) { e.preventDefault(); onChipClick() }
      }}
    />
  )
}

// Update the hidden input's DOM value before invoking its controlled onChange handler.
// The handler is called directly by VariableConnect below; dispatching a native `input`
// event from inside the contentEditable's blur proved timing-sensitive in React.
// The native setter, so React's own tracker sees the change (assigning `.value`
// straight would be swallowed as "no change" on a controlled field). It has to be
// the setter for the element's OWN class: the big value editor wraps a <textarea>,
// and HTMLInputElement's setter refuses to run on one — it throws mid-commit, so
// everything typed into the rich field never reached the parent's draft.
function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  // The element's OWN prototype, whichever it is — read off the element rather than
  // named, so this doesn't depend on the global being there.
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set
  setter?.call(input, value)
}

export default function VariableConnect({ onPick, onDraft, disabled, ariaLabel = 'Connect to variable', className, prop, code, stepMin, expanded, children }: {
  onPick: (binding: string) => void
  /** Called with the value as it is typed, before it is committed. */
  onDraft?: (value: string) => void
  disabled?: boolean
  ariaLabel?: string
  /** Layout modifier for the wrapper (e.g. 'is-fill' to grow inside a flex row). */
  className?: string
  /** The CSS property being edited. A known type is offered only when it fits.
   *  A custom property with no known syntax is offered for every property. */
  prop?: string
  /** Edit the value as code: syntax colouring, and arrow keys that step the
   *  number under the caret. Implies the rich field even for a value with no
   *  variable in it — there is nothing to colour in a plain <input>. */
  code?: boolean
  /** Floor for the rich field's arrow-stepping — passed through to the editor. */
  stepMin?: number
  /** This field is already the room a long value needs — a multi-line editor
   *  given its own space in the panel. A long value opens the big editor from
   *  an ordinary field because a slot showing a third of what you are changing
   *  is the worst place to change it from; opening one over a field that is
   *  already that size just puts a box in front of the box. */
  expanded?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  // True while the token editor's contentEditable holds focus — keeps it mounted even if
  // the user edits the value down to a non-variable mid-type (so focus/caret aren't lost).
  const [active, setActive] = useState(false)
  const dotRef = useRef<HTMLButtonElement>(null)
  const editorRef = useRef<HTMLDivElement | null>(null)
  // The wrapped child: an <input> in a panel field, a <textarea> in the big editor.
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const reader = useHostReader()
  const showOnCanvas = useCallback((binding: string | null) => {
    if (!binding || !prop) {
      tellStylePreview(null)
      return
    }
    const host = reader.getState()
    const path = host.selectedId ? (host.pathOf?.(host.selectedId) ?? '') : ''
    if (!path) {
      tellStylePreview(null)
      return
    }
    tellStylePreview({ path, prop, value: binding })
  }, [prop, reader])
  useLayoutEffect(() => {
    if (!open) return undefined
    return () => { tellStylePreview(null) }
  }, [open])

  // A variable is applied when the value contains a var(…) — pure, or inside an expression
  // like calc(var(…) + 10px) — or when a bare value equals a project variable's NAME (a
  // native binding reads back as its "group/leaf" name). Load the shared list only when
  // the value could carry a variable (so numbers, lengths, colors don't trigger it).
  const value = childValue(children)
  const raw = value.replace(/!\s*important\s*$/i, '').trim()
  const embedVar = raw.match(/var\(\s*--[A-Za-z0-9_-]+[^)]*\)/i)?.[0]
  // Native size variables may read back as `group/name (resolved value)`. Match using
  // the name portion while keeping the complete raw text as the replaceable token.
  const nativeNames = nativeVariableNames(raw)
  const nameLike = !embedVar && nativeNames.some((name) => name !== '' && /[A-Za-z]/.test(name) && !name.includes('(') && !/^[#.\d]/.test(name))
  const { vars, loading } = useSharedVars(open || !!embedVar || nameLike)


  // Resolve the applied variable — by its var() binding, or by NAME / "group/leaf" path.
  const fullPath = (v: ProjectVariable) => (v.group ? `${v.group}/${v.name}` : v.name)
  const cur = embedVar
    ? vars.find((v) => v.binding === embedVar)
    : (nameLike ? vars.find((v) => {
        if (!varTypeAllowed(prop, v.type)) return false
        const catalogNames = [...nativeVariableNames(v.name), ...nativeVariableNames(fullPath(v))]
        return nativeNames.some((name) => catalogNames.includes(name))
      }) : undefined)


  const isVar = !!embedVar || !!cur
  const binding = cur?.binding ?? embedVar
  const chipName = cur?.name ?? (embedVar ? bindingName(embedVar) : raw)
  const chipType = cur?.type ?? 'Size'
  // The exact substring of the value that IS the variable — the token editor splits
  // around it. For a native binding the whole (bare) value is the variable.
  const varText = embedVar ?? (cur ? raw : '')
  // …and every other variable in it. An expression built out of tokens — a clamp() of
  // four of them — is the normal case in a variables sheet, and showing only the first
  // as a chip left the rest looking like text that happens to say `var(`.
  const chips: Chip[] = varText
    ? [...raw.matchAll(/var\(\s*--[A-Za-z0-9_-]+[^)]*\)/gi)].map((m) => {
        const known = vars.find((v) => v.binding === m[0])
        return { text: m[0], name: known?.name ?? bindingName(m[0]), type: known?.type ?? 'Size' }
      })
    : []
  if (!chips.length && varText) chips.push({ text: varText, name: chipName, type: chipType })
  // Render the token editor while a variable is applied, or while it still has focus.
  const showToken = isVar || active || !!code


  // Hand the token editor a ref to the real <input> so it can push serialized edits back
  // through the field's own onChange/commit; merge with any ref the child already carries.
  const child = isValidElement(children) ? children : null
  const attachRef = (el: HTMLInputElement | HTMLTextAreaElement | null) => {
    inputRef.current = el
    // eslint-disable-next-line local/no-unvalidated-assertion
    const r = child ? (child as unknown as { ref?: unknown }).ref : null
    // eslint-disable-next-line local/no-unvalidated-assertion
    if (typeof r === 'function') (r as (n: HTMLInputElement | null) => void)(el as HTMLInputElement | null)
    // eslint-disable-next-line local/no-unvalidated-assertion
    else if (r && typeof r === 'object') (r as MutableRefObject<HTMLInputElement | null>).current = el as HTMLInputElement | null
  }
  // eslint-disable-next-line local/no-unvalidated-assertion
  const prepared = child ? cloneElement(child as ReactElement<{ ref?: unknown }>, { ref: attachRef }) : children
  // eslint-disable-next-line local/no-unvalidated-assertion
  const childClass = child ? ((child.props as { className?: string }).className ?? 'u-input') : 'u-input'
  // The wrapped input's own focus/blur handlers (draft guard + commit). We call them
  // directly from the token editor rather than dispatching synthetic focus events —
  // React's focusin/focusout delegation isn't a reliable target, and missing the blur
  // would leave the edit uncommitted. On commit we first push the finished value into the
  // input via the native setter (flushSync so the parent's draft state is up to date),
  // then invoke its onBlur so commit() reads the final value.
  // eslint-disable-next-line local/no-unvalidated-assertion
  const childHandlers = child?.props as {
    onChange?: (e: unknown) => void
    onFocus?: (e: unknown) => void
    onBlur?: (e: unknown) => void
    onMouseEnter?: (e: unknown) => void
    onMouseLeave?: (e: unknown) => void
  } | undefined
  // …but onBlur's commit() closes over the input's `draft`. Our flushSync push re-renders
  // the input with a NEW closure (draft = the serialized value); the handler we captured
  // this render still sees the PRE-edit draft and would commit that (e.g. the bare
  // variable name, dropping the calc() we just typed). Read the LATEST handler via a ref,
  // updated after the flushSync re-render, so commit() reads the pushed value.
  const childHandlersRef = useRef(childHandlers)
  childHandlersRef.current = childHandlers
  const fakeEvent = () => ({ preventDefault() {}, stopPropagation() {}, target: inputRef.current, currentTarget: inputRef.current })

  const anchor = showToken ? editorRef.current : dotRef.current

  // The whole value, in a box big enough to read it.
  //
  // The variables sheet has had this for a while and the style panel had
  // nothing: a `calc()` of three variables in a 90px field is edited through a
  // slot showing a third of itself. Both now open it the same two ways — a
  // press on a field whose value does not fit, and `=` in any field at all —
  // and it is the same box, so it behaves identically wherever it appears.
  //
  // Here rather than on each field because this wraps nearly every input in
  // the panel, and `onPick` is already the path a value takes to be written.
  // Where the caret was when the picker was opened.
  //
  // Read on the dot's mousedown, which is the last moment it still exists — the
  // click that follows has already moved focus off the field, and by the time a
  // variable is chosen there is no selection left to ask about.
  //
  // The token editor's own offset counts a chip as ONE character, while the
  // value it serializes to spells that chip out as `var(--x)`. An offset from
  // one measured against the other lands in the wrong place, so the marks
  // before the caret are expanded to the length they serialize to.
  // What the field says RIGHT NOW, rather than what the parent last heard.
  //
  // No caller passes `onDraft`, so text typed into the rich token editor never
  // reaches the parent's state — the child's `value` prop still holds whatever
  // was there before the edit began. Reading that was how picking a variable
  // wiped an expression: the field showed `calc(2rem + )`, the prop still said
  // `70rem`, and a plain value is one a variable is supposed to replace.
  //
  // (Pressing the dot used to blur the field, which committed the draft and
  // hid this by accident. Keeping focus so the caret survives took that
  // accident away, which is what made the wipe show up every time.)
  const liveValue = (): string => {
    const el = editorRef.current
    if (el) return serializeTokens(el, binding ?? varText, binding ?? varText)
    return inputRef.current?.value ?? value
  }

  // Every edit, into the field this stands in for. Without it the rich editor is a
  // different field with the same look: the input behind it keeps the value from
  // before the edit, and whatever live preview that input drives while you type never
  // runs. A caller that wants the drafts itself (the big value editor) passes its own.
  const pushDraft = (next: string) => {
    const el = inputRef.current
    if (!el) return
    setInputValue(el, next)
    childHandlersRef.current?.onChange?.(fakeEvent())
  }

  const caretRef = useRef<number | null>(null)
  // Recorded as it moves, not grabbed when the dot is pressed.
  //
  // Reading it on the press alone was too late to be reliable: the picker's
  // search field takes focus the moment it opens, and a field that has lost
  // focus has no selection to ask about. Keeping the last known position means
  // the answer is already in hand before anything moves.
  const readCaret = () => {
    const el = editorRef.current
    if (!el) {
      const input = inputRef.current
      caretRef.current = typeof input?.selectionStart === 'number' ? input.selectionStart : null
      return
    }
    const at = caretOffset(el)
    // Nothing selected IN THE FIELD at this moment — the wrapper hears focus and
    // select events from everything inside it, and the field itself goes quiet the
    // instant the picker takes focus. Keep the last position we knew rather than
    // forgetting it: recording the caret as it moves is only worth anything if the
    // answer survives until the pick, and a forgotten one puts the variable at the
    // end of the value.
    if (at == null) return
    // Each chip serializes to its OWN binding — a value can hold several, and
    // they need not be the same variable — so the lengths are read off the
    // chips themselves rather than assumed equal.
    const bindings = Array.from(el.querySelectorAll<HTMLElement>('[data-chip]')).map(
      (n) => n.dataset.binding ?? ''
    )
    let len = 0
    let chip = 0
    for (const ch of fieldText(el).slice(0, at)) {
      if (ch === CHIP_MARK) len += (bindings[chip++] ?? '').length
      else len += 1
    }
    caretRef.current = len
  }

  const [big, setBig] = useState<DOMRect | null>(null)
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const openBig = () => {
    const el = wrapRef.current
    if (el) setBig(el.getBoundingClientRect())
  }

  // var( or two hyphens opens this field's picker. The prefix comes back out
  // of the value first, so the pick writes through the same path as the dot.
  const summonChooser = (e: ReactKeyboardEvent) => {
    if (disabled || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key !== '(' && e.key !== '-') return
    const target = e.target
    if (!(target instanceof Node)) return
    const editor = editorRef.current
    if (editor && editor.contains(target)) {
      const sel = editor.ownerDocument.getSelection()
      if (!sel?.isCollapsed) return
      const at = caretOffset(editor)
      if (at == null) return
      const text = fieldText(editor)
      const hit = typedChooserPrefix(text, at, e.key)
      if (!hit) return
      e.preventDefault()
      e.stopPropagation()
      paint(editor, text.slice(0, hit.from) + text.slice(hit.to), hit.from, chipsOf(editor))
      const bare = binding ?? varText
      const serialized = serializeTokens(editor, bare, bare)
      if (onDraft) onDraft(serialized)
      else pushDraft(serialized)
      readCaret()
      // The search field takes focus, and that blur is not the author leaving.
      markChooserHold(editor)
      setOpen(true)
      return
    }
    const input = inputRef.current
    if (!input || target !== input) return
    const at = input.selectionStart
    if (at == null || at !== input.selectionEnd) return
    const hit = typedChooserPrefix(input.value, at, e.key)
    if (!hit) return
    e.preventDefault()
    e.stopPropagation()
    const next = input.value.slice(0, hit.from) + input.value.slice(hit.to)
    setInputValue(input, next)
    input.setSelectionRange(hit.from, hit.from)
    if (onDraft) onDraft(next)
    else childHandlersRef.current?.onChange?.(fakeEvent())
    caretRef.current = hit.from
    markChooserHold(input)
    setOpen(true)
  }

  return (
    <span
      ref={wrapRef}
      className={`embed-editor_varconnect${className ? ` ${className}` : ''}${showToken ? ' is-token' : ''}`}
      // Every way a caret can end up somewhere: typing, clicking into the
      // field, dragging a selection, arrowing about.
      // The token editor covers the input it stands for, so the pointer never
      // reaches it — a field that lights something up while hovered (gap's
      // bands on the canvas) stayed dark unless it also had focus. Hand enter
      // and leave over the same way focus and blur are handed over, and only
      // while the editor is the thing on top; otherwise the input hears them
      // itself.
      onMouseEnter={showToken ? (e) => childHandlersRef.current?.onMouseEnter?.(e) : undefined}
      onMouseLeave={showToken ? (e) => childHandlersRef.current?.onMouseLeave?.(e) : undefined}
      onKeyUp={readCaret}
      onMouseUp={readCaret}
      onInput={readCaret}
      onSelect={readCaret}
      // Including the focus the big value editor puts there itself when it
      // opens — nothing has been typed or clicked at that point, so without
      // this the first thing you do in it has no recorded position.
      onFocus={readCaret}
      onKeyDownCapture={(e) => {
        // `=` is not something a CSS value starts with, and it is what the
        // variables sheet already uses — one key, the same everywhere.
        if (e.key === '=' && !disabled && !big && !expanded) {
          e.preventDefault()
          e.stopPropagation()
          openBig()
          return
        }
        summonChooser(e)
      }}
      onMouseDownCapture={(e) => {
        // …or while the picker is up. It portals to <body>, but a portal is still a
        // React CHILD, so its presses capture through here: on a value long enough to
        // open the big editor, choosing a variable was taken as a press on the field —
        // the pick never landed and the big editor opened over it instead.
        if (disabled || big || expanded || open) return
        // The dot and the swatch are their own controls; a press on those means
        // what it has always meant.
        const t = e.target
        if (t instanceof Element && t.closest('.embed-editor_varconnect-dot, .u-color-swatch, .embed-editor_varpicker, .var-custom')) return
        // Only when the value has outgrown the field. Putting the caret in a
        // slot showing a third of what is being changed is the worst place in
        // the app to edit from, and it is exactly where a long value lands you.
        if (!wrapRef.current || !doesNotFit(wrapRef.current, liveValue())) return
        e.preventDefault()
        e.stopPropagation()
        openBig()
      }}
    >
      {prepared}
      {showToken ? (
        <TokenField
          value={value}
          chips={chips}
          chipBare={binding ?? varText}
          chipVar={binding ?? varText}
          onDraft={onDraft ?? pushDraft}
          className={`${childClass} embed-editor_varconnect-editor`}
          ariaLabel={ariaLabel}
          placeholder={childPlaceholder(children)}
          disabled={disabled}
          editorRef={editorRef}
          onFocusField={() => { setActive(true); childHandlers?.onFocus?.(fakeEvent()) }}
          onAbandon={() => {
            const input = inputRef.current
            markChooserHold(input)
            childHandlersRef.current?.onBlur?.(fakeEvent())
            setActive(false)
          }}
          onCommit={(final) => {
            const el = inputRef.current
            if (el) {
              // Drive the controlled field directly. This guarantees its draft becomes
              // the serialized expression before the latest blur closure commits it;
              // a synthetic DOM input event could remain batched and commit the original
              // bare variable instead.
              flushSync(() => {
                setInputValue(el, final)
                childHandlersRef.current?.onChange?.(fakeEvent())
              })
            }
            childHandlersRef.current?.onBlur?.(fakeEvent())
            setActive(false)
          }}
          onChipClick={() => { if (!disabled) setOpen(true) }}
          code={code}
          stepMin={stepMin}
        />
      ) : null}
      {/* The dot is how a value with no variable in it reaches the picker. It
          used to be the token field's alternative, which was the same thing
          while the token field only ever appeared for a value that HAD one —
          but a field editing code shows for every value, and without this a
          plain number had no way to connect. A chip is its own way in, so it
          stays the one case with no dot. */}
      {!isVar ? (
        <button
          ref={dotRef}
          type="button"
          className="embed-editor_varconnect-dot"
          disabled={disabled}
          title={ariaLabel}
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          onMouseDown={(e) => {
            // Don't let the press move focus off the field. The picker takes
            // focus for its search box a moment later either way, but the
            // caret stays put — and stays visible — rather than the field
            // going dark the instant the dot is touched.
            e.preventDefault()
            readCaret()
          }}
          onClick={() => setOpen((v) => !v)}
        >
          <PlusIcon />
        </button>
      ) : null}
      {open && anchor ? (
        <VariablePicker
          anchor={anchor}
          vars={vars}
          loading={loading}
          prop={prop}
          selectedBinding={isVar ? binding : undefined}
          // A plain value is replaced; an expression has the variable put in
          // where the caret was, so picking one inside a calc() no longer
          // throws the calc away. See insert-binding.ts.
          onPick={(b) => { onPick(insertBinding(liveValue(), b, caretRef.current)); setOpen(false) }}
          onClose={() => setOpen(false)}
          onHighlight={showOnCanvas}
        />
      ) : null}
      {big ? (
        <CustomValue
          value={liveValue()}
          label={prop || ariaLabel}
          anchor={big}
          anchorEl={wrapRef.current}
          styleTokenValue={wrapRef.current?.closest(STYLE_TOKEN_VALUE_SELECTOR) != null}
          registerLayer={registerPopupLayer}
          wrapField={(setDraft, field) => (
            <VariableConnect className="is-multiline" code onDraft={setDraft} onPick={(next) => setDraft(next)}>
              {field}
            </VariableConnect>
          )}
          onCancel={() => setBig(null)}
          onSave={(next: string) => {
            setBig(null)
            // The same path a picked variable takes — one way in and out of a
            // field, whether the value came from the picker or was typed.
            if (next !== value) onPick(next)
          }}
        />
      ) : null}
    </span>
  )
}
