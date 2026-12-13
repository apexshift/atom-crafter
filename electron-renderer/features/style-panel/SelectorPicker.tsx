// consumer: style-panel selector picker — the chip well and selector input at the
// top of StyleCard.
import { useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useExternalSync, useSubscription } from '../../framework'
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { selectorKey, selectorsMatch, type MatchedSelector } from './lib/resolved'
import { formatNestSource } from './lib/nest-identity'
import { canonicalCompound } from './lib/selectors'
import { SpinnerIcon } from '../../primitives/icons/index.ts'
import { useHostReader } from './styleStoreReader'
import { suggestMarkupClasses } from './lib/class-suggest'
import { useSelectionStore, selectSelectorFocus, selectSelectedIds } from '../../client/selection/useSelectionStore'
import { findNode, propText } from './lib/host'
import { elementOnlyAction } from './lib/element-only'
import { isElementClass, mintElementClass } from '../../../shared/elementClass.ts'

// A selector the element can be targeted by, offered as an autocomplete suggestion:
// its tag, each class, each data attribute (presence then valued), and its combo
// class chains.
export type SelectorSuggestion = { selector: string; kind: 'tag' | 'class' | 'attribute' | 'attribute-value' | 'combo' }

// Every class in the project, kept in step with the app (the same list the Settings
// panel's class field autocompletes from).
function useHostClassList(key: 'projectClasses' | 'markupClasses'): string[] {
  const reader = useHostReader()
  const [list, setList] = useState<string[]>(() => reader.getState()[key] ?? [])
  useSubscription(() => {
    const sync = () => setList((prev) => {
      const next = reader.getState()[key] ?? []
      return next.length === prev.length && next.every((c, i) => c === prev[i]) ? prev : next
    })
    sync()
    return reader.subscribe(sync)
  }, [reader, key])
  return list
}

// How many project-wide classes the suggestion list will show for one query — enough
// to pick from, few enough that the list stays a list.
const PROJECT_CLASS_LIMIT = 30

const SUGGESTION_KIND_LABEL: Record<SelectorSuggestion['kind'], string> = {
  tag: 'tag', class: 'class', attribute: 'attribute', 'attribute-value': 'attribute', combo: 'combo',
}

// A selector that says nothing about *this* element — `:target`, `:focus-visible`,
// `*`, `::selection`, `body > *`. They match almost everything on the page, so a
// project with a couple of them tacks them onto every element's chip list and
// buries the selectors that actually describe what's selected. Kept behind a
// toggle instead. A class, id or attribute anywhere in the selector (including
// inside `:is(...)`) makes it specific enough to show.
export function isGlobalSelector(text: string): boolean {
  if (/[.#[]/.test(text)) return false
  return canonicalCompound(text).tokens.length === 0
}

// The selector picker: a chip per selector that styles the element (its own
// classes, stateful, and complex/ancestor selectors), plus an input to add a new
// one. Clicking a chip makes it the edit target (like clicking a combo class);
// the active selector's chip is highlighted, a not-yet-created one dashed. The
// input offers an autocomplete list of the element's targetable selectors:
// ↑/↓ move, Enter applies the highlighted one (or the typed text), Tab fills it
// into the input to keep typing.
export function SelectorPicker({ selectors, suggestions, activeSelector, activeNestKey = null, activePicked, busy, loading, onSelect, onDeselect, onAdd, presetsSlot }: {
  selectors: MatchedSelector[]
  suggestions: SelectorSuggestion[]
  activeSelector: string
  /** nestKey of the selected nested selector, or null when a flat selector is selected. */
  activeNestKey?: string | null
  /** True when the active selector is one the user clicked or typed, rather than
   *  the panel's auto-composed default. */
  activePicked: boolean
  busy: boolean
  /** Still scanning — the chips that will fill this well are on their way. */
  loading: boolean
  onSelect: (selector: string) => void
  onDeselect: () => void
  onAdd: (selector: string) => void
  /** Optional slot rendered between the chip row and the add input. */
  presetsSlot?: ReactNode
}) {
  const [draft, setDraft] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const [inputOpen, setInputOpen] = useState(false)
  const [showGlobals, setShowGlobals] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wantFocus = useRef(false)
  // The selector that was active when the add input took focus — restored on blur
  // if no new selector was added (cleared once one is, or a chip is clicked instead).
  const restoreRef = useRef<string | null>(null)
  // ⌘Enter bumps this; open + focus the add input (same as clicking the well).
  const selectorFocus = useSelectionStore(selectSelectorFocus)
  const singleSelection = useSelectionStore(selectSelectedIds).length === 1
  const reader = useHostReader()
  const node = useSyncExternalStore(reader.subscribe, () => {
    const { nodes, selectedId } = reader.getState()
    return selectedId ? findNode(nodes, selectedId) : null
  })
  const reasonId = useId()

  // The add input stays hidden until you click into the well (like the editor's Style
  // selector) — including while selectors are still loading, so the empty box shows
  // as just the black well (with its min-height) rather than an add-selector field.
  const showInput = inputOpen

  // Global selectors are folded away behind a count chip. The one exception is a
  // global the user PICKED — it has to stay on screen for the panel below it to
  // make sense. A global that is merely the current default target stays hidden,
  // so the checkbox means what it says.
  const globals = useMemo(() => selectors.filter((sel) => isGlobalSelector(sel.text)), [selectors])
  const shownSelectors = useMemo(
    () =>
      showGlobals
        ? selectors
        : selectors.filter(
            (sel) =>
              !isGlobalSelector(sel.text) ||
              (activePicked && selectorsMatch(sel.text, activeSelector)),
          ),
    [selectors, showGlobals, activeSelector, activePicked],
  )

  const projectClasses = useHostClassList('projectClasses')
  const markupClasses = useHostClassList('markupClasses')
  const q = draft.trim().toLowerCase()
  // The element's own tokens first. Once something is typed, markup and script
  // names follow (subsequence, so `btnprim` reaches `button-primary`), then the
  // rest of the project classes by substring, including a stylesheet-only name.
  // Held back while the box is empty so the whole project list does not bury
  // the handful that describe this element.
  // Selectors already in the well aren't suggestions — picking one would just be the
  // chip that's already sitting above the input.
  const chipKeys = useMemo(
    () => new Set(selectors.filter((sel) => !(sel.nest && sel.nest.length >= 2)).map((sel) => selectorKey(sel.text))),
    [selectors],
  )
  const filtered = useMemo(() => {
    const own = suggestions.filter(
      (s) => (!q || s.selector.toLowerCase().includes(q)) && !chipKeys.has(selectorKey(s.selector)),
    )
    if (!q) return own
    const taken = new Set(own.map((s) => s.selector))
    const extra: SelectorSuggestion[] = []
    const bare = q.replace(/^\./, '')
    // Markup and script names first. `btnprim` reaches `button-primary`.
    // A stylesheet-only name is not in this set, so it waits for the substring pass.
    for (const cls of suggestMarkupClasses(bare, markupClasses)) {
      const selector = `.${cls}`
      if (taken.has(selector) || chipKeys.has(selectorKey(selector))) continue
      taken.add(selector)
      extra.push({ selector, kind: 'class' })
      if (extra.length >= PROJECT_CLASS_LIMIT) break
    }
    for (const cls of projectClasses) {
      if (extra.length >= PROJECT_CLASS_LIMIT) break
      const selector = `.${cls}`
      if (taken.has(selector) || chipKeys.has(selectorKey(selector))) continue
      if (!cls.toLowerCase().includes(bare)) continue
      taken.add(selector)
      extra.push({ selector, kind: 'class' })
    }
    return [...own, ...extra]
  }, [suggestions, projectClasses, markupClasses, q, chipKeys])
  const showList = open && filtered.length > 0

  const ownClasses = useMemo(
    () => [
      ...propText(node, 'class').split(/\s+/).filter(Boolean),
      ...suggestions.filter((s) => s.kind === 'class').map((s) => s.selector.slice(1)),
    ],
    [node, suggestions],
  )
  const elementOnly = elementOnlyAction(node?.kind, ownClasses)
  const styleElementOnly = () => {
    if (elementOnly.kind === 'select') onSelect(`.${elementOnly.className}`)
    else if (elementOnly.kind === 'mint') onAdd(`.${mintElementClass(new Set([...projectClasses, ...markupClasses, ...ownClasses]))}`)
  }

  // Keep the highlighted row visible while arrowing through a long list.
  useExternalSync(() => {
    if (!showList || highlight < 0) return
    listRef.current?.children[highlight]?.scrollIntoView({ block: 'nearest' })
  }, [highlight, showList])

  // Focus the input once it's revealed by a well click (it may have just mounted).
  useExternalSync(() => {
    if (showInput && wantFocus.current) { wantFocus.current = false; inputRef.current?.focus() }
  }, [showInput])

  // ⌘Enter / command palette: reveal the add field, then focus once it exists.
  const [seenFocus, setSeenFocus] = useState<{ selectorFocus: number; busy: boolean } | null>(null)
  if (seenFocus?.selectorFocus !== selectorFocus || seenFocus.busy !== busy) {
    setSeenFocus({ selectorFocus, busy })
    if (selectorFocus && !busy) setInputOpen(true)
  }
  useExternalSync(() => {
    if (!selectorFocus || !showInput || busy) return
    // Gate the caret the same way a well click does (wantFocus) so this
    // impulse never focuses unasked on mount.
    wantFocus.current = false
    inputRef.current?.focus()
  }, [selectorFocus, showInput, busy])

  // Clicking empty space in the well reveals + focuses the add input; clicks on a
  // chip (select/deselect), the input, or the suggestion list are left alone.
  const onWellMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (busy) return
    // eslint-disable-next-line local/no-unvalidated-assertion
    const target = event.target as HTMLElement
    // Clicking a chip selects/deselects it — don't let the input's blur restore the
    // previously-active selector over that choice.
    if (target.closest('.embed-editor_selector-chip')) { restoreRef.current = null; return }
    if (target.closest('.embed-editor_selector-presets')) return
    if (target.closest('.embed-editor_selector-suggest')) return
    if (inputRef.current && target === inputRef.current) return
    event.preventDefault() // keep focus on the input rather than blurring it
    if (showInput) inputRef.current?.focus()
    else { wantFocus.current = true; setInputOpen(true) }
  }

  const apply = (text: string) => {
    const t = text.trim()
    if (!t) return
    restoreRef.current = null // a new selector is now the active one — nothing to restore
    onAdd(t)
    setDraft('')
    setOpen(false)
    setHighlight(-1)
  }
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setHighlight((h) => Math.min(h + 1, filtered.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlight((h) => Math.max(h - 1, -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      apply(showList && highlight >= 0 && filtered[highlight] ? filtered[highlight].selector : draft)
    } else if (event.key === 'Tab') {
      // Fill the highlighted (or first) suggestion into the input to keep editing.
      const pick = highlight >= 0 ? filtered[highlight] : filtered[0]
      if (showList && pick) { event.preventDefault(); setDraft(pick.selector); setHighlight(-1) }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      setHighlight(-1)
    }
  }

  return (
    <>
    <div className="embed-editor_selectors">
      {/* One grey well wraps the selector tags; clicking empty space reveals the add
          input at its bottom (the input has no chrome of its own). */}
      <div className="embed-editor_selector-well" onMouseDown={onWellMouseDown}>
        {/* Nothing to show yet and the scan still running: the well would read as
            "this element has no selectors", which is a different (and wrong) answer
            than "not counted yet". A spinner where the first chip will land says
            which one it is, and holds the box's height so nothing jumps when the
            chips arrive. */}
        {loading && !shownSelectors.length ? (
          <div className="embed-editor_selector-loading" aria-live="polite">
            <SpinnerIcon />
            <span className="u-sr-only">Finding the selectors that style this element…</span>
          </div>
        ) : null}
        {shownSelectors.length ? (
          <div className="embed-editor_selector-chips">
            {shownSelectors.map((sel) => {
              const nestIdentity = sel.nest && sel.nest.length >= 2 ? formatNestSource(sel.nest) : null
              const active = nestIdentity
                ? activeNestKey === sel.key
                : !activeNestKey && selectorsMatch(sel.text, activeSelector)
              const dimmed = sel.inContext === false
              // A nested chip's label and click identity are the nest source.
              const label = nestIdentity ?? sel.display ?? sel.text
              const elementChip = !nestIdentity && sel.text.startsWith('.') && isElementClass(sel.text.slice(1))
              return (
                <button
                  key={sel.key}
                  type="button"
                  className={`embed-editor_selector-chip ${active ? 'is-active' : ''} ${sel.pending ? 'is-pending' : ''} ${dimmed ? 'is-dimmed' : ''}`}
                  disabled={busy}
                  // Click the active chip again to deselect (show all winners read-only).
                  onClick={() => (active ? onDeselect() : onSelect(nestIdentity ?? sel.text))}
                  title={active ? `${label} — click to deselect` : dimmed ? `${label} — styled in another query` : sel.pending ? `${label} — no styles yet` : label}
                >
                  {label}
                  {elementChip ? <> <span className="embed-editor_selector-badge">element</span></> : null}
                </button>
              )
            })}
          </div>
        ) : null}
        {presetsSlot}
        {showInput ? (
          <div className="embed-editor_selector-field">
            <input
              ref={inputRef}
              className="u-input embed-editor_selector-add"
              value={draft}
              placeholder="Add a class or selector (e.g. card, .card:hover)"
              spellCheck={false}
              disabled={busy}
              role="combobox"
              aria-expanded={showList}
              aria-autocomplete="list"
              // Focusing the add field clears the active pick — you're composing a new
              // selector, so the panel drops back to showing all winners read-only. Stash
              // the previously-active selector to restore if you leave without adding one.
              onFocus={() => { restoreRef.current = activeSelector || null; onDeselect(); setOpen(true) }}
              // On blur the half-typed selector is abandoned: clicking away from it is
              // not a way of adding one (Enter and the suggestion list are), and text
              // left sitting in a collapsed-looking field reads as applied. Clear it,
              // collapse the input, and re-select whatever was active before focus.
              onBlur={() => {
                setOpen(false)
                setDraft('')
                setHighlight(-1)
                setInputOpen(false)
                if (restoreRef.current) { onSelect(restoreRef.current); restoreRef.current = null }
              }}
              onChange={(event) => { setDraft(event.target.value); setOpen(true); setHighlight(-1) }}
              onKeyDown={onKeyDown}
              aria-label="Add a selector"
            />
            {showList ? (
              <div className="embed-editor_selector-suggest" ref={listRef} role="listbox" aria-label="Selector suggestions">
                {filtered.map((s, i) => (
                  <button
                    key={`${s.kind}:${s.selector}`}
                    type="button"
                    role="option"
                    aria-selected={i === highlight}
                    className={`embed-editor_suggest-item ${i === highlight ? 'is-active' : ''}`}
                    // Keep the input focused so its blur doesn't close the list before the click.
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={() => setHighlight(i)}
                    onClick={() => apply(s.selector)}
                  >
                    <span className="embed-editor_suggest-sel">{s.selector}</span>
                    <span className="embed-editor_suggest-kind">{SUGGESTION_KIND_LABEL[s.kind]}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
    {/* Outside the well's box — a view option, not one of the selectors. Always
        here, even with none to show: appearing when the scan lands moved everything
        under it down a row, so the panel rearranged itself under the pointer just as
        it became usable. With nothing to reveal it sits inert instead. */}
    <div className="embed-editor_selector-options">
    <label
      className={`embed-editor_check embed-editor_globals-check ${globals.length ? '' : 'is-empty'}`}
      title="Selectors like :target, :focus-visible and * match nearly every element on the page"
    >
      <input
        type="checkbox"
        checked={showGlobals && globals.length > 0}
        disabled={busy || !globals.length}
        onChange={(event) => setShowGlobals(event.target.checked)}
      />
      <span>Show global selectors ({globals.length})</span>
    </label>
    {singleSelection ? (
      <button
        type="button"
        className="embed-editor_element-only"
        disabled={busy || elementOnly.kind === 'disabled'}
        title={elementOnly.kind === 'disabled' ? elementOnly.reason : undefined}
        aria-describedby={elementOnly.kind === 'disabled' ? reasonId : undefined}
        onClick={styleElementOnly}
      >
        Style this element only
      </button>
    ) : null}
    </div>
    {singleSelection && elementOnly.kind === 'disabled' ? (
      <p id={reasonId} className="embed-editor_element-only-reason">{elementOnly.reason}</p>
    ) : null}
    </>
  )
}
