// consumer: style-panel style card — the selector picker, source and context
// dropdowns, registered style sections and declaration rows for one element.
// Provides StylePanelContext to the sections (ADR-0011).
import { useCallback, useMemo, useRef, useState } from 'react'
import { useExternalSync, useSubscription } from '../../framework'
import type { ReactNode } from 'react'
import Code from '../../primitives/ui/Code'
import CodeEditor from '../../primitives/ui/CodeEditor'
import Select from '../../primitives/ui/Select'
import ElementTokenPicker from './ElementTokenPicker'
import './loadStyleSections'
import { StyleSectionRegistry } from './StyleSectionRegistry'
import SectionBlock from '../../primitives/ui/SectionBlock'
import { groupProps } from './lib/sections'
import { formatSelectionOutput } from './lib/selection-output'
import type { ContextInfo, ContextKey, MatchedSelector, ResolvedStyle, SourceKey, StyleContext } from './lib/resolved'
import { breakpointIconComponentFor } from '../../primitives/icons/breakpointIconCatalog.ts'
import { useStyleStore } from './useStyleStore'
import { COALESCE_MS } from '../../../engine/page/history.ts'
import { companionRestore, replaceStyleText, type StyleCompanion } from './lib/settleBrokenClass'
import { queryKey } from './lib/css'
import type { StyleDoc } from './lib/embed-sources'
import type { BreakpointId, ElementSnapshot, ParsedRule } from './lib/types'
import { PencilIcon, EmbedCodeIcon, ComponentIcon, PlusIcon, CssSpinnerIcon, SaveIcon } from '../../primitives/icons/index.ts'
import { useStyleViewStore, type StyleView } from './useStyleViewStore'
import { setSaveSlot } from './SaveIndicator'
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore'
import { StylePanelContext } from './StylePanelContext'
import { styleRawCssMarker, styleTokenValueMarker } from './styleFieldUndo'
import { ADD_QUERY, AddQueryForm, EditQueryForm, type QuerySuggestion } from './QueryForms'
import { SelectorPicker, type SelectorSuggestion } from './SelectorPicker'
import { AddPropertyRow, ResolvedRow } from './DeclarationRows'
import { ProvenancePopover } from './ProvenancePopover'

// Reads the project's own breakpoint list (#210), not a fixed default-id
// switch, so a breakpoint added through the manager popover (#211) shows
// its own icon here too — the same catalog id the canvas button resolves.
function breakpointIcon(id: BreakpointId | null): ReactNode {
  if (id == null) return undefined
  const bp = useStyleStore.getState().breakpoints.find((b) => b.id === id)
  if (!bp) return undefined
  const Icon = breakpointIconComponentFor(bp)
  return <Icon />
}

// One entry in the Style surface source dropdown (stylesheet / style block).
// `value` is 'native' or the embed's key; `marked` dots embeds that already carry
// a rule for this element; `fromComponent` flags a component-shared embed.
export type SourceOption = {
  value: string
  label: string
  marked?: boolean
  fromComponent?: boolean
  /** A non-selectable component subheader grouping the embeds beneath it. */
  heading?: boolean
  /** Nested under a component subheader (indented in the list). */
  indent?: boolean
  /** Full name shown on the closed trigger (e.g. "Global Styles #1"), while the
   *  list row stays the group-scoped "Embed #1". */
  triggerLabel?: string
}


export function StyleCard({
  snapshot,
  selectedNames,
  selectedSelector,
  activePicked,
  onSelectNames,
  resolved,
  contexts,
  contextInfos,
  context,
  onContext,
  onAddQuery,
  onRenameQuery,
  queryUses,
  sourceLabel,
  querySuggestions,
  selectors,
  suggestions,
  activeSelector,
  editSelector,
  activeNestKey = null,
  chipHome = 'element',
  onSelectActive,
  onDeselect,
  onElement = () => {},
  onAddSelector,
  sourceValue,
  sourceOptions,
  onSourceChange,
  sourceNote,
  nativeStyleName,
  loading,
  resolving,
  busy,
  pending,
  setProp,
  clearProp,
  patchProps,
  liveSetProp,
  onSelectSelector,
  onAdd,
  onSaveRaw,
  onRemoveRule,
  sourceSel,
  editingBreakpoint,
  effectiveSource,
  embedList,
  presetsSlot,
}: {
  snapshot: ElementSnapshot | undefined
  selectedNames: string[]
  selectedSelector: string
  activePicked: boolean
  onSelectNames: (names: string[]) => void
  resolved: ResolvedStyle
  contexts: StyleContext[]
  contextInfos: ContextInfo[]
  context: ContextKey
  onContext: (context: ContextKey) => void
  onAddQuery: (query: string, mode: 'wrap' | 'nest') => void
  onRenameQuery: (from: string, to: string) => void
  /** How many blocks in the source stylesheet each query is written in — the
   *  queries it's possible to rename from here, and how much a rename touches. */
  queryUses: Map<string, number>
  sourceLabel: string
  querySuggestions: QuerySuggestion[]
  selectors: MatchedSelector[]
  suggestions: SelectorSuggestion[]
  activeSelector: string
  editSelector: string
  /** nestKey of the selected nested selector, or null for a flat selector. */
  activeNestKey?: string | null
  chipHome?: 'element' | 'selector' | 'winners'
  onSelectActive: (selector: string) => void
  onDeselect: () => void
  onElement?: () => void
  onAddSelector: (selector: string) => void
  sourceValue: string
  sourceOptions: SourceOption[]
  onSourceChange: (value: string) => void
  sourceNote: string | null
  nativeStyleName: string | null
  /** Still fetching embeds — show a spinner in place of the source picker. */
  loading: boolean
  /** Still working out which selectors style this element — the well says so
   *  rather than reading as "none". */
  resolving: boolean
  busy: boolean
  pending: boolean
  setProp: (prop: string | string[], value: string, important: boolean) => void
  clearProp: (prop: string | string[]) => void
  patchProps: (
    sets: ReadonlyArray<{ prop: string; value: string; important: boolean }>,
    clear?: readonly string[],
  ) => void
  liveSetProp: (
    prop: string | string[],
    value: string | null,
    important: boolean,
    clear?: readonly string[],
  ) => void
  onSelectSelector: (selector: string, prop?: string) => void
  onAdd: (prop: string, value: string, important: boolean) => void
  onSaveRaw: (rule: ParsedRule, css: string, recordHistory?: boolean) => Promise<{
    ok: boolean
    path: string | null
    before: string
    after: string
    companion: StyleCompanion | null
  }>
  onRemoveRule: (rule: ParsedRule) => void
  sourceSel: string | null
  editingBreakpoint: BreakpointId
  effectiveSource: SourceKey
  embedList: StyleDoc[]
  presetsSlot?: ReactNode
}) {
  const selectedRule = resolved.selectedRule
  // Whether the "Add query" form is open (below the context dropdown).
  const [addingQuery, setAddingQuery] = useState(false)
  // The query being renamed, if any — same slot as the add form, one at a time.
  const [editingQuery, setEditingQuery] = useState<string | null>(null)
  // The open provenance popover: which prop + the clicked label's rect (so the
  // popover anchors to the bottom of that label, not a fixed corner of the card).
  const [provenance, setProvenance] = useState<{ prop: string; rect: DOMRect } | null>(null)
  // When the popover is closed by pressing its own trigger label again, that
  // label's click must not re-open it — this holds that prop so openProvenance
  // skips the reopen once (toggle).
  const suppressProvenance = useRef<string | null>(null)
  const openProvenance = useCallback((prop: string, rect: DOMRect) => {
    if (suppressProvenance.current === prop) { suppressProvenance.current = null; return }
    suppressProvenance.current = null
    setProvenance({ prop, rect })
  }, [])
  const closeProvenance = useCallback(() => setProvenance(null), [])
  const suppressProvenanceReopen = useCallback((prop: string) => { suppressProvenance.current = prop }, [])
  const view = useStyleViewStore((s) => s.view)
  const setView = useStyleViewStore.getState()._setView
  const [rawDraft, setRawDraft] = useState('')
  const cssHold = useRef<{ rule: ParsedRule; seeded: string } | null>(null)
  const selectedRuleRef = useRef(selectedRule)
  const rawDraftRef = useRef(rawDraft)
  selectedRuleRef.current = selectedRule
  rawDraftRef.current = rawDraft
  const held = cssHold.current
  if (view === 'css' && selectedRule && held && held.rule.ruleId === selectedRule.ruleId && held.rule !== selectedRule) {
    cssHold.current = { rule: selectedRule, seeded: held.seeded }
  }

  const onSaveRawRef = useRef(onSaveRaw)
  onSaveRawRef.current = onSaveRaw
  // One cell per typing burst. A save turns every open cell on so that burst's
  // undo rewrites the rule, and the save itself does not push a second row.
  const rawBursts = useRef<{ on: boolean; saved: { path: string; before: string; after: string; companion: StyleCompanion } | null }[]>([])
  const rawBurstAt = useRef(0)
  const suppressRawEcho = useRef<string | null>(null)

  const seedHold = (rule: ParsedRule) => {
    const seeded = rule.node.toString()
    cssHold.current = { rule, seeded }
    suppressRawEcho.current = seeded
    rawDraftRef.current = seeded
    setRawDraft(seeded)
  }

  const applyDraft = (text: string) => {
    suppressRawEcho.current = text
    rawDraftRef.current = text
    setRawDraft(text)
  }

  const rawBurst = () => {
    const now = Date.now()
    const latest = rawBursts.current[rawBursts.current.length - 1]
    if (latest && now - rawBurstAt.current < COALESCE_MS) return latest
    const next = { on: false, saved: null }
    rawBursts.current.push(next)
    return next
  }

  const rememberRaw = (before: string, after: string) => {
    const rule = selectedRuleRef.current
    const record = useStyleStore.getState().recordUndo
    if (!rule || !record || before === after) return
    const burst = rawBurst()
    rawBurstAt.current = Date.now()
    const apply = (text: string) => async () => {
      rawBurstAt.current = 0
      applyDraft(text)
      if (!burst.on) return
      const saved = burst.saved
      if (saved) {
        const undo = text === before
        await replaceStyleText(saved.path, undo ? saved.after : saved.before, undo ? saved.before : saved.after)
        await companionRestore(saved.companion, undo ? 'undo' : 'redo')()
        return
      }
      const live = selectedRuleRef.current
      const target = live && live.ruleId === rule.ruleId ? live : rule
      await onSaveRawRef.current(target, text, false)
    }
    record({
      label: `Edit styles (${rule.embedLabel})`,
      coalesceKey: `css-raw:${rule.embedKey}:${rule.ruleId}`,
      undo: apply(before),
      redo: apply(after),
    })
  }

  const persistRaw = useCallback(async (rule: ParsedRule, draft: string) => {
    const armed = rawBursts.current.length > 0
    const saved = await onSaveRawRef.current(rule, draft, !armed)
    if (!saved.ok || !armed) return saved.ok
    for (const burst of rawBursts.current) burst.on = true
    const latest = rawBursts.current[rawBursts.current.length - 1]
    if (latest && saved.companion && saved.path) {
      latest.saved = {
        path: saved.path,
        before: latest.saved?.before ?? saved.before,
        after: saved.after,
        companion: saved.companion,
      }
    }
    rawBursts.current = latest ? [latest] : []
    return true
  }, [])

  const leaveCss = async () => {
    const current = selectedRuleRef.current
    const draft = rawDraftRef.current
    const hold = cssHold.current
    if (!current) {
      cssHold.current = null
      setView('tokens')
      return
    }
    if (hold && hold.rule.ruleId !== current.ruleId) {
      if (draft !== hold.seeded) {
        const ok = await persistRaw(hold.rule, draft)
        if (!ok) return
      }
      cssHold.current = null
      setView('tokens')
      return
    }
    if (draft === current.node.toString()) {
      cssHold.current = null
      setView('tokens')
      return
    }
    const ok = await persistRaw(current, draft)
    if (!ok) return
    cssHold.current = null
    setView('tokens')
  }

  const onStyleView = (next: StyleView) => {
    if (next === view || busy) return
    if (next === 'css') {
      if (selectedRule) seedHold(selectedRule)
      else cssHold.current = null
      setView('css')
      return
    }
    void leaveCss()
  }

  // Register this card's view-change handler in the store so the panel-header
  // toggle (which lives outside StyleCard) can trigger it. The ref ensures the
  // store always calls the latest closure without re-registering on every render.
  const onStyleViewRef = useRef(onStyleView)
  onStyleViewRef.current = onStyleView
  useSubscription(() => {
    const handler = (v: StyleView) => onStyleViewRef.current(v)
    useStyleViewStore.getState()._setRequestView(handler)
    return () => useStyleViewStore.getState()._setRequestView(null)
  }, [])

  const isDirty = view === 'css' && rawDraft !== (cssHold.current?.seeded ?? '')
  const toastTimerRef = useRef<number | null>(null)

  const showToast = (msg: string, kind: 'info' | 'success' | 'error' = 'info') => {
    useWorkspaceStore.getState().setToast({ msg, kind })
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => useWorkspaceStore.getState().setToast(null), 5000)
  }

  const saveCss = () => {
    const rule = selectedRuleRef.current
    const draft = rawDraftRef.current
    if (!rule) return
    void persistRaw(rule, draft).then((ok) => {
      if (ok) {
        showToast('Rule saved', 'success')
        const current = selectedRuleRef.current
        if (current && current.ruleId === rule.ruleId) cssHold.current = { rule: current, seeded: draft }
      } else {
        showToast('Save failed', 'error')
      }
    })
  }

  const selectedRuleId = selectedRule?.ruleId ?? null
  useExternalSync(() => {
    if (view !== 'css') return
    const next = selectedRuleRef.current
    const hold = cssHold.current
    if (!next) return
    if (!hold) {
      seedHold(next)
      return
    }
    if (hold.rule.ruleId === next.ruleId) return
    const draft = rawDraftRef.current
    const previous = hold
    if (draft === previous.seeded) {
      seedHold(next)
      return
    }
    let cancelled = false
    void (async () => {
      const ok = await persistRaw(previous.rule, draft)
      if (cancelled || !ok) return
      const current = selectedRuleRef.current
      if (!current || current.ruleId !== next.ruleId) return
      seedHold(current)
    })()
    return () => { cancelled = true }
  }, [view, selectedRuleId, persistRaw])

  const read = (prop: string) => resolved.props.get(prop)

  const panelCtxValue = useMemo(() => ({
    read, busy, setProp, clearProp, patchProps, liveSetProp,
    onProvenance: openProvenance, onSelectSelector,
    activeSelector, sourceSel, editingBreakpoint, effectiveSource, embedList,
  }), [read, busy, setProp, clearProp, patchProps, liveSetProp, openProvenance, onSelectSelector, activeSelector, sourceSel, editingBreakpoint, effectiveSource, embedList])

  // Registry order + visibility drive the section list; groupProps only buckets props.
  const registrySections = StyleSectionRegistry.getSections(panelCtxValue)
  const groups = groupProps(
    [...resolved.props.keys()],
    [...registrySections.map(e => e.id), 'other'],
  )
  const groupById = new Map(groups.map(g => [g.def.id, g]))
  const outputCss = formatSelectionOutput(resolved, activeSelector)
  const outputMark = selectedRule || [...resolved.props.values()].some((p) => p.source === 'selected')
    ? 'own' as const
    : null

  return (
    <StylePanelContext.Provider value={panelCtxValue}>
    <div className="embed-editor_rule u-surface-surface">
      {/* The query/context selector leads the panel (and sticks to the top on
          scroll); its "Add query" option opens the form right below it. */}
      <div className="embed-editor_head">
      <div className="embed-editor_switchers">
        {/* Always shown (even with only "Base") for a stable panel layout. The last
            option opens a form to add a custom query to the current selector. */}
        {contexts.length > 0 ? (
          <Select
            className="embed-editor_context-select"
            value={context}
            options={[
              ...contexts.map((ctx) => {
                // Editable when this stylesheet is where the query is written. A
                // row can be here for a query held in some other file (or for a
                // native breakpoint, which is no at-rule at all) — nothing to
                // rename there, so no pencil. A nested chain's own query is its
                // last link; the ones before it are rows of their own.
                const query = (ctx.embedAtContext || '').split(' › ').pop() || ''
                const uses = queryUses.get(queryKey(query)) ?? 0
                return {
                  value: ctx.key,
                  label: ctx.label,
                  icon: breakpointIcon(ctx.breakpoint),
                  marked: contextInfos.find((info) => info.key === ctx.key)?.hasStyles ?? false,
                  action: uses > 0
                    ? { icon: <PencilIcon />, label: `Edit ${query}`, onSelect: () => { setAddingQuery(false); setEditingQuery(query) } }
                    : undefined,
                }
              }),
              { value: ADD_QUERY, label: 'Add query', icon: <PlusIcon /> },
            ]}
            onChange={(next) => { if (next === ADD_QUERY) { setEditingQuery(null); setAddingQuery(true) } else onContext(next) }}
            ariaLabel="Style context"
          />
        ) : null}
      </div>
      {addingQuery ? (
        <AddQueryForm
          canNest={activeSelector.length > 0}
          suggestions={querySuggestions}
          onCancel={() => setAddingQuery(false)}
          onAdd={(query, mode) => { setAddingQuery(false); onAddQuery(query, mode) }}
        />
      ) : null}
      {editingQuery ? (
        <EditQueryForm
          query={editingQuery}
          uses={queryUses.get(queryKey(editingQuery)) ?? 0}
          sourceLabel={sourceLabel}
          suggestions={querySuggestions}
          onCancel={() => setEditingQuery(null)}
          onRename={(from, to) => { setEditingQuery(null); onRenameQuery(from, to) }}
        />
      ) : null}
      <div className="embed-editor_selector">
        <div className="embed-editor_selector-box">
          {snapshot ? (
            <ElementTokenPicker snapshot={snapshot} selected={selectedNames} onChange={(names) => onSelectNames(names)} />
          ) : (
            <div className="embed-editor_element-id is-empty">No element selected</div>
          )}
          {/* Right-aligned slot the save indicator portals into — sits on the
              `div.test` row (see SaveIndicator). */}
          <span ref={setSaveSlot} className="embed-editor_selector-save" />
        </div>
      </div>

      {/* Every selector that styles this element — click to edit it (like a combo
          class); the input adds a new one (native for a class[:state], embed for a
          complex selector). Replaces the old None/Hover/Focus/Active switch. */}
      <SelectorPicker
        selectors={selectors}
        suggestions={suggestions}
        activeSelector={activeSelector}
        activeNestKey={activeNestKey}
        activePicked={activePicked}
        chipHome={chipHome}
        busy={busy}
        loading={resolving}
        onSelect={onSelectActive}
        onDeselect={onDeselect}
        onElement={onElement}
        onAdd={onAddSelector}
        presetsSlot={presetsSlot}
      />
      {/* Where edits go: Style surface picker (stylesheet / style block). */}
      <div className="embed-editor_selector-head">
        <div className="embed-editor_source-picker">
          <span className="embed-editor_source-prefix">Add styles in:</span>
          {/* Always rendered so it's openable while sources are still fetching —
              page sources load first; component style blocks fill in as they arrive. */}
          <Select
            variant="link"
            searchable
            searchPlaceholder="Search style sources…"
            className="embed-editor_source-link"
            value={sourceValue}
            options={sourceOptions.map((opt) => ({
              value: opt.value,
              label: opt.label,
              marked: opt.heading ? false : (opt.marked ?? false),
              heading: opt.heading,
              indent: opt.indent,
              triggerLabel: opt.triggerLabel,
              icon: opt.heading ? <ComponentIcon /> : <EmbedCodeIcon />,
              // Trigger tag: component sources show the component icon in green,
              // page-level sources the code icon in blue.
              triggerIcon: opt.fromComponent ? <ComponentIcon /> : <EmbedCodeIcon />,
              tone: opt.fromComponent ? 'component' : 'embed',
            }))}
            onChange={(next) => onSourceChange(next)}
            ariaLabel="Style surface — stylesheet or style block edits go to"
          />
          {loading ? (
            <span className="embed-editor_source-loading" title="Fetching embeds…" aria-live="polite">
              <CssSpinnerIcon className="embed-editor_source-spinner" />
            </span>
          ) : null}
        </div>
        {pending ? (
          <span className="embed-editor_unsaved" title="Not yet saved — applies when you exit the component">Unsaved</span>
        ) : null}
      </div>
      </div>
      {sourceNote ? <p className="embed-editor_source-note">{sourceNote}</p> : null}

      {/* Own card before category stack — inspect the 
      result of edits without sitting in the primary control path. */}
      <div className="embed-editor_output">
        <SectionBlock label="CSS Output" defaultOpen={true} mark={outputMark}>
          <div className="embed-editor_output-code" role="region" aria-label="CSS output for selection">
            <Code language="css" text={outputCss} maxHeight={220} />
          </div>
        </SectionBlock>
      </div>

      {view === 'css' ? (
        <div className="embed-editor_output" {...styleRawCssMarker()}>
          <SectionBlock
            label="Edit Rule"
            defaultOpen={true}
            mark={selectedRule ? 'own' : null}
            headerAction={selectedRule ? (
              <button
                type="button"
                className="u-button is-ghost is-icon"
                aria-label="Save rule"
                disabled={busy || !isDirty}
                onClick={saveCss}
              >
                <SaveIcon size={12} />
              </button>
            ) : null}
          >
            {selectedRule ? (
              <CodeEditor
                value={rawDraft}
                language="css"
                ariaLabel={`CSS for ${selectedRule.selectorText}`}
                onChange={(text) => {
                  if (suppressRawEcho.current != null) {
                    const echo = suppressRawEcho.current
                    suppressRawEcho.current = null
                    if (echo === text) {
                      rawDraftRef.current = text
                      return
                    }
                  }
                  const before = rawDraftRef.current
                  rawDraftRef.current = text
                  setRawDraft(text)
                  rememberRaw(before, text)
                }}
                className="embed-editor_rule-code"
              />
            ) : (
              <p className="embed-editor_decls-empty">No rule for this selector yet.</p>
            )}
          </SectionBlock>
        </div>
      ) : (
        <div className="embed-editor_decls" {...styleTokenValueMarker()}>
          {registrySections.map((entry) => {
            const group = groupById.get(entry.id)
            if (!group) return null
            const mark = group.props.some((prop) => read(prop)?.source === 'selected')
              ? 'own'
              : (group.props.length ? 'other' : null)
            const { component: Comp, headerAction, keyBySelector, controlledProps } = entry
            const compKey = keyBySelector ? `${entry.id}-${editSelector}` : entry.id
            const fallthrough = controlledProps
              ? group.props.filter((prop) => !controlledProps.has(prop))
              : []

            return (
              <SectionBlock key={entry.id} label={group.def.label} mark={mark} headerAction={headerAction?.()}>
                <Comp key={compKey} />
                {fallthrough.map((prop) => (
                  <ResolvedRow key={prop} prop={prop} resolved={resolved.props.get(prop)!} busy={busy} setProp={setProp} clearProp={clearProp} liveSetProp={liveSetProp} onProvenance={openProvenance} onSelectSelector={onSelectSelector} />
                ))}
              </SectionBlock>
            )
          })}
          {(() => {
            // 'other' / custom properties — not in the registry; always last.
            const group = groupById.get('other')
            if (!group) return null
            const mark = group.props.some((prop) => read(prop)?.source === 'selected')
              ? 'own'
              : (group.props.length ? 'other' : null)
            return (
              <SectionBlock key="other" label={group.def.label} mark={mark}>
                {!group.props.length ? (
                  <p className="embed-editor_decls-empty">No custom properties — add one below.</p>
                ) : group.props.map((prop) => (
                  <ResolvedRow key={prop} prop={prop} resolved={resolved.props.get(prop)!} busy={busy} setProp={setProp} clearProp={clearProp} liveSetProp={liveSetProp} onProvenance={openProvenance} onSelectSelector={onSelectSelector} />
                ))}
                <AddPropertyRow busy={busy} onAdd={onAdd} />
              </SectionBlock>
            )
          })()}
        </div>
      )}

      {provenance && resolved.props.get(provenance.prop) ? (
        <ProvenancePopover prop={provenance.prop} anchor={provenance.rect} resolved={resolved.props.get(provenance.prop)!} onClose={closeProvenance} onAnchorReclick={suppressProvenanceReopen} onSelectSelector={onSelectSelector} />
      ) : null}
    </div>
    </StylePanelContext.Provider>
  )
}
