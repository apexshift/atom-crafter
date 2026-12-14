// consumer: style-panel declaration rows — the value field, property autocomplete,
// add-property row and resolved property row StyleCard lists for the active selector.
import Button from '../../primitives/ui/Button.tsx'
import { forwardRef, useMemo, useRef, useState } from 'react'
import { delay, useBeforePaint, useExternalSync, type Cancel } from '../../framework'
import { createPortal } from 'react-dom'
import type { CSSProperties } from 'react'
import FieldLabel from './components/FieldLabel'
import { ProvenanceLabel, orangeProvenanceNote } from './components/PropertyLabelTip'
import useScrub from './components/useScrub'
import DisplayControl from './DisplayControl'
import { handleArrowStep } from './lib/number-step'
import { filterCssProperties } from './lib/css-properties'
import { panelSpan } from '../../primitives/ui/panel-box'
import ProvenanceList from './ProvenanceList'
import VariableConnect from './VariableConnect'
import { useStyleFieldDraft } from './useStyleFieldDraft'
import type { ResolvedProp } from './lib/resolved'
import { overrideOf } from './lib/overridden-by'
import { OverrideNote } from './OverrideNote'

function parseImportant(input: string): { value: string; important: boolean } {
  const match = input.match(/!\s*important\s*$/i)
  if (match) return { value: input.slice(0, match.index).trim(), important: true }
  return { value: input.trim(), important: false }
}

// The value reads as a single scrollable line when idle. Once focused, it
// expands to a full-width, auto-height field the moment its content is too long
// to sit on one line — so long values wrap and grow tall instead of scrolling.
const ValueField = forwardRef<HTMLTextAreaElement, {
  value: string
  important: boolean
  busy: boolean
  /** Marks the field with [data-prop] so it can be focused programmatically. */
  dataProp?: string
  onCommit: (value: string, important: boolean) => void
  /** Fires (debounced) on every keystroke/step to push the value to the embed live. */
  onLiveCommit: (value: string, important: boolean) => void
}>(function ValueField({ value, important, busy, dataProp, onCommit, onLiveCommit }, forwardedRef) {
  const external = important ? `${value} !important` : value
  const [draft, setDraft] = useState(external)
  const [expanded, setExpanded] = useState(false)
  const focused = useRef(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  // Keep the local ref (used for sizing/caret work) and hand the same node to
  // whoever wrapped us.
  const attachRef = (el: HTMLTextAreaElement | null) => {
    // eslint-disable-next-line local/no-unvalidated-assertion
    ;(ref as { current: HTMLTextAreaElement | null }).current = el
    if (typeof forwardedRef === 'function') forwardedRef(el)
    // eslint-disable-next-line local/no-unvalidated-assertion
    else if (forwardedRef) (forwardedRef as { current: HTMLTextAreaElement | null }).current = el
  }
  const liveTimer = useRef<Cancel | null>(null)

  // Mirror external edits, but never clobber what the user is typing.
  useStyleFieldDraft(focused, external, setDraft)

  // Push the current draft to the embed as you type/scrub — debounced so the
  // canvas updates in near-real-time without a write per keystroke.
  const cancelLive = () => {
    if (liveTimer.current != null) { liveTimer.current(); liveTimer.current = null }
  }
  // Undelayed live write for the scrub, which throttles its own — see useScrub.
  const liveNow = (text: string) => {
    const parsed = parseImportant(text)
    if (parsed.value) onLiveCommit(parsed.value, parsed.important)
  }
  const scheduleLive = (text: string) => {
    cancelLive()
    liveTimer.current = delay(() => { liveTimer.current = null; liveNow(text) }, 100)
  }
  useExternalSync(() => cancelLive, [])

  // Expand the instant the collapsed single line can no longer hold the content.
  const maybeExpand = () => {
    const el = ref.current
    if (!el || !focused.current || expanded) return
    if (el.scrollWidth > el.clientWidth + 1) setExpanded(true)
  }

  // Grow the expanded field to fit its content (no inner scroll); reset on collapse.
  useBeforePaint(() => {
    const el = ref.current
    if (!el) return
    if (expanded) {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight}px`
    } else {
      el.style.height = ''
    }
  }, [expanded, draft])

  const commit = (text = draft) => {
    const parsed = parseImportant(text)
    if (parsed.value && (parsed.value !== value || parsed.important !== important)) {
      onCommit(parsed.value, parsed.important)
    }
  }

  const scrub = useScrub({
    value: draft,
    disabled: busy,
    onPreview: setDraft,
    onInput: liveNow,
    onCommit: (text) => { setDraft(text); commit(text) },
  })

  return (
    <textarea
      {...scrub.input}
      ref={attachRef}
      data-prop={dataProp}
      className={`u-input embed-editor_value-input ${expanded ? 'is-expanded' : 'is-collapsed'}`}
      rows={1}
      value={draft}
      onChange={(event) => { setDraft(event.target.value); maybeExpand(); scheduleLive(event.target.value) }}
      onFocus={() => { focused.current = true; maybeExpand() }}
      // Blur is the authoritative commit — cancel any pending live write first.
      onBlur={() => { focused.current = false; setExpanded(false); cancelLive(); commit() }}
      // Enter commits — a CSS value is one line, so we never insert a hard break.
      // Up/Down scrub the number under the caret (Shift = ×10, Alt = per-px).
      onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); return }
        const stepped = handleArrowStep(event)
        if (!stepped) return
        event.preventDefault()
        const el = event.currentTarget
        el.value = stepped.text
        el.setSelectionRange(stepped.caret, stepped.caret)
        setDraft(stepped.text)
        maybeExpand()
        scheduleLive(stepped.text)
      }}
      disabled={busy}
      spellCheck={false}
      aria-label="Value"
    />
  )
})

// The property-name field with an autocomplete of every CSS property. The suggestion
// list is portaled to <body> and positioned above the input (the add row sits at the
// panel bottom), flipping below only when there's more room there. Arrow keys move the
// highlight, Enter/Tab/click pick it; Enter with nothing highlighted submits the row and
// Escape closes the list (a second Escape cancels the row).
function PropertyCombobox({ value, busy, onChange, onPick, onEnter, onEscape }: {
  value: string
  busy: boolean
  onChange: (value: string) => void
  onPick: (prop: string) => void
  onEnter: () => void
  onEscape: () => void
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const matches = useMemo(() => filterCssProperties(value), [value])
  const [pos, setPos] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' })

  // Reset the highlight to the top whenever the query (and so the list) changes.
  const [seenValue, setSeenValue] = useState(value)
  if (seenValue !== value) {
    setSeenValue(value)
    setActive(0)
  }

  // Position the list vertically against the input (above it, flipping below only when
  // there's more room there); span the full panel width, like the variable picker, so
  // long property names aren't truncated in the input's narrow column. The panel is
  // measured — it's a column of the window here, not the window itself.
  useBeforePaint(() => {
    if (!open) return
    const input = inputRef.current
    if (!input) return
    const r = input.getBoundingClientRect()
    const span = panelSpan(input)
    const margin = 8
    const gap = 4
    const spaceAbove = r.top - margin
    const spaceBelow = window.innerHeight - r.bottom - margin
    const up = spaceAbove >= spaceBelow
    const maxHeight = Math.max(120, Math.min(340, (up ? spaceAbove : spaceBelow) - gap))
    setPos(up
      ? { position: 'fixed', left: span.left, width: span.width, bottom: window.innerHeight - r.top + gap, maxHeight, visibility: 'visible' }
      : { position: 'fixed', left: span.left, width: span.width, top: r.bottom + gap, maxHeight, visibility: 'visible' })
  }, [open, matches.length, value])



  // Keep the highlighted option scrolled into view during keyboard nav.
  useExternalSync(() => {
    if (!open) return
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const choose = (prop: string) => { onPick(prop); setOpen(false) }

  return (
    <div className="embed-editor_propcombo">
      <input
        ref={inputRef}
        className="u-input embed-editor_prop-input"
        value={value}
        autoFocus
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        disabled={busy}
        onChange={(event) => { onChange(event.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            if (!open) { setOpen(true); return }
            setActive((a) => Math.min(a + 1, matches.length - 1))
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            if (open) setActive((a) => Math.max(a - 1, 0))
          } else if (event.key === 'Enter') {
            if (open && matches[active]) { event.preventDefault(); choose(matches[active]) }
            else onEnter()
          } else if (event.key === 'Tab') {
            if (open && matches[active]) { event.preventDefault(); choose(matches[active]) }
          } else if (event.key === 'Escape') {
            if (open) { event.preventDefault(); event.stopPropagation(); setOpen(false) }
            else onEscape()
          }
        }}
        placeholder="property"
        spellCheck={false}
        aria-label="New property name"
      />
      {open && matches.length ? createPortal(
        <div ref={listRef} className="embed-editor_propsuggest" style={pos} role="listbox" aria-label="CSS properties">
          {matches.map((prop, i) => (
            <button
              key={prop}
              type="button"
              role="option"
              aria-selected={i === active}
              className={`embed-editor_propsuggest-item${i === active ? ' is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
              // mousedown (not click) + preventDefault so the input never blurs first.
              onMouseDown={(event) => { event.preventDefault(); choose(prop) }}
            >
              {prop}
            </button>
          ))}
        </div>,
        document.body,
      ) : null}
    </div>
  )
}

export function AddPropertyRow({ busy, onAdd }: { busy: boolean; onAdd: (prop: string, value: string, important: boolean) => void }) {
  const [expanded, setExpanded] = useState(false)
  const [prop, setProp] = useState('')
  const [value, setValue] = useState('')
  const valueRef = useRef<HTMLInputElement>(null)
  const ready = prop.trim() !== '' && value.trim() !== ''

  const cancel = () => { setProp(''); setValue(''); setExpanded(false) }
  const submit = () => {
    if (!ready) return
    const parsed = parseImportant(value)
    onAdd(prop.trim(), parsed.value, parsed.important)
    setProp('') // keep the row open + cleared so several can be added in a row
    setValue('')
  }

  if (!expanded) {
    return (
      <button className="embed-editor_add-btn" type="button" onClick={() => setExpanded(true)} disabled={busy}>
        <span className="embed-editor_add-plus" aria-hidden="true">+</span> Add property
      </button>
    )
  }

  return (
    <div className="embed-editor_decl is-add">
      <Button onClick={cancel} title="Cancel" aria-label="Cancel adding property" icon="✕" />
      <PropertyCombobox
        value={prop}
        busy={busy}
        onChange={setProp}
        onPick={(picked) => { setProp(picked); valueRef.current?.focus() }}
        onEnter={submit}
        onEscape={cancel}
      />
      <input
        ref={valueRef}
        className="u-input embed-editor_value-input"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') submit(); if (event.key === 'Escape') cancel() }}
        placeholder="value"
        spellCheck={false}
        aria-label="New value"
      />
      <Button onClick={submit} disabled={busy || !ready} title="Add property" aria-label="Add property" icon="+" />
    </div>
  )
}

// A generic property row from the resolved model: blue when the picked selector
// sets it (editable + removable), orange when another selector does (value from
// the cascade winner; clicking the label opens provenance; editing it adds the
// property to the picked selector — turning it blue).
export function ResolvedRow({ prop, resolved, busy, setProp, clearProp, liveSetProp, onProvenance, onSelectSelector }: {
  prop: string
  resolved: ResolvedProp
  busy: boolean
  setProp: (prop: string, value: string, important: boolean) => void
  clearProp: (prop: string | string[]) => void
  liveSetProp: (prop: string, value: string | null, important: boolean) => void
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: (selector: string, prop?: string) => void
}) {
  const isSelected = resolved.source === 'selected'
  const override = overrideOf(resolved)
  const display = isSelected && resolved.selectedValue
    ? resolved.selectedValue
    : { value: resolved.winner.value, important: resolved.winner.important }
  const isDisplay = prop === 'display'

  return (
    <div className={`embed-editor_decl ${isDisplay ? 'is-control' : ''}`}>
      {isSelected ? (
        <FieldLabel
          className={`embed-editor_prop-label is-blue ${override ? 'is-overridden' : ''}`}
          active
          disabled={busy}
          onReset={() => clearProp(prop)}
          resetLabel="Remove property"
          title={override?.label}
          responsiveProps={[prop]}
          menuNote={(close) => <><OverrideNote override={override} onSelect={(sel) => { onSelectSelector(sel, prop); close() }} /><ProvenanceList contributors={resolved.contributors} prop={prop} onSelect={(sel, p) => { onSelectSelector(sel, p); close() }} /></>}
        >
          {prop}
        </FieldLabel>
      ) : (
        <ProvenanceLabel
          label={prop}
          props={[prop]}
          className="embed-editor_prop-label"
          busy={busy}
          onProvenance={onProvenance}
          contributors={resolved.contributors}
          note={orangeProvenanceNote(
            resolved.contributors,
            `Set by ${resolved.winner.selectorText} — click to see all selectors`,
          )}
        />
      )}
      {isDisplay ? (
        <DisplayControl value={display.value} important={display.important} busy={busy} onCommit={(value, important) => setProp(prop, value, important)} />
      ) : (
        <VariableConnect
          ariaLabel={`Connect ${prop} to a variable`}
          disabled={busy}
          prop={prop}
          onPick={(binding) => setProp(prop, binding, false)}
        >
          <ValueField value={display.value} important={display.important} busy={busy} dataProp={prop} onCommit={(value, important) => setProp(prop, value, important)} onLiveCommit={(value, important) => liveSetProp(prop, value, important)} />
        </VariableConnect>
      )}
    </div>
  )
}
