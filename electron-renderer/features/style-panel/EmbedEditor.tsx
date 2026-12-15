import { useMemo, useRef } from 'react'
import { useExternalSync } from '../../framework'
import { saveStyleSource } from './shared/tool-prefs'
import { ProvenanceEmbedNav } from './ProvenanceList'
import { STATES, type ResolvedStyle } from './lib/resolved'
import { StyleCard } from './StyleCard'
import './embed-editor.css'
import { pausedEditingBanner } from '../../app/styleCanvasHost.ts'
import { useHostReader } from './styleStoreReader'
import { useSaveState } from './useSaveState'
import { useStyleStore } from './useStyleStore'
import { useEditTarget } from './useEditTarget'
import { useNativeModelState, useNativeStyles } from './useNativeModel'
import { useEmbedScan } from './useEmbedScan'
import { useRuleEdits } from './useRuleEdits'
import { useSelectorChoice } from './useSelectorChoice'
import { useSelectorChips } from './useSelectorChips'
import { elementPresetState } from './lib/element-tokens'
import { useStyleContexts, useEditingBreakpoint } from './useStyleContexts'
import { useResolvedStyle } from './useResolvedStyle'
import { useBreakpointDots } from './useBreakpointDots'
import { useEmbedSource, useFollowHomeEmbed, useSourceOptions } from './useEmbedSource'
import { useStyleWrites } from './useStyleWrites'
import { useQueryEdits } from './useQueryEdits'
import { useRemovedClasses, useClassChangeNudge } from './useClassSync'
import { SaveIndicator } from './SaveIndicator'
import { SelectorPresets, STATE_PRESETS, PSEUDO_PRESETS, type SelectorPresetItem } from './SelectorPresets'
import { selectorsMatch } from './lib/resolved'
import { nestKey } from './lib/nest-identity'

/** Strip any preset suffix (state or pseudo) from the end of a selector. */
function stripPresetSuffix(selector: string): string {
  for (const p of [...STATE_PRESETS, ...PSEUDO_PRESETS]) {
    if (selector.endsWith(p.suffix)) return selector.slice(0, -p.suffix.length)
  }
  return selector
}

// Placeholder resolved-style so the panel frame (chips, selectors, sections) can
// render immediately while embeds are still scanning — every section shows unset
// and fills in the moment the real resolved model arrives.
const EMPTY_RESOLVED: ResolvedStyle = { props: new Map(), selectedRule: null, contexts: [], states: STATES }

type EmbedEditorProps = {
  hasStyleSurface?: boolean
  onCreateStylesheet?: () => void
  onCreateStyleBlock?: () => void
  onEnsureElementImport?: () => void
}

export default function EmbedEditor({
  hasStyleSurface = true,
  onCreateStylesheet,
  onCreateStyleBlock,
  onEnsureElementImport,
}: EmbedEditorProps) {
  const reader = useHostReader()
  // The panel root — used to focus a specific property's field by [data-prop].
  const rootRef = useRef<HTMLDivElement>(null)
  const save = useSaveState()
  const target = useEditTarget()
  const native = useNativeModelState()
  // Classes removed since the panel last resolved — hidden from the chips at once.
  const removedClasses = useRemovedClasses()
  const scan = useEmbedScan({ reader, save, target, native })
  const editingBreakpoint = useEditingBreakpoint(reader, target.setContext)
  useClassChangeNudge(reader, scan.syncFromDesigner)
  const edits = useRuleEdits({
    reader,
    save,
    scan,
    target,
    ...(onEnsureElementImport ? { onEnsureElementImport } : {}),
  })
  const choice = useSelectorChoice({ reader, rootRef, save, scan, target, removedClasses })
  const nativeStyles = useNativeStyles({ reader, save, scan, target, native, choice })
  const source = useEmbedSource({ scan })
  const contexts = useStyleContexts({ scan, target, choice, native, source, editingBreakpoint })
  const style = useResolvedStyle({ choice, target, native, contexts, source })
  useBreakpointDots({ reader, choice, target, native, contexts, style, source })
  useFollowHomeEmbed({ source, choice, style })
  const selectorChips = useSelectorChips({ choice, target, native, contexts, removedClasses })
  const writes = useStyleWrites({
    reader,
    save,
    scan,
    target,
    native,
    nativeStyles,
    edits,
    choice,
    contexts,
    style,
    source,
    ...(onEnsureElementImport ? { onEnsureElementImport } : {}),
  })
  const queries = useQueryEdits({ reader, save, scan, target, choice, source, writeEmptyContext: writes.writeEmptyContext })
  const { sourceOptions, embedLabelByKey, embedNav } = useSourceOptions({ source, choice, contexts, edits })

  const { busy, saveError, nativeFallback, setNativeFallback, pendingKeys } = save
  const { selectedTokens, selectedSelectorText, context } = target
  const { nativeModel } = native
  const { phase, scan: scanState, scanningMore, resolving } = scan
  const { snapshot, model, selectorSuggestions, activeSelector, editSelector, chipHome, elementState, setElementState, pendingElement, selectTokens, selectActiveSelector, addTypedSelector, deselect, focusElement, onSelectSelector } = choice
  const { styleContexts, contextInfos, onContextChange } = contexts
  const { resolved, effectiveSource, selectedNativeIndex, creatableClass } = style
  const { sourceSel, setSourceSel, sourceDoc, embedList, effectiveSourceSel } = source
  const { onSaveRaw, onRemoveRule } = edits
  const { selectedRule, setProp, clearProp, patchProps, liveSetProp } = writes
  const { onAddQuery, queryUses, onRenameQuery, querySuggestions } = queries
  const breakpoints = useStyleStore((s) => s.breakpoints)
  const pausedEditingLabel = useMemo(() => {
    const hit = breakpoints.find((bp) => bp.id === editingBreakpoint && bp.paused)
    return hit?.label ?? null
  }, [breakpoints, editingBreakpoint])

  // The name to badge when editing a native class style.
  const nativeStyleName = effectiveSource === 'native'
    ? (selectedNativeIndex != null && nativeModel
        ? (nativeModel.styles[selectedNativeIndex].displayName || nativeModel.styles[selectedNativeIndex].className)
        : creatableClass)
    : null
  const sourceNote: string | null = null
  const nativeHasAny = (nativeModel?.styles.some((style) => style.propsByContext.size > 0)) ?? false

  // Selector presets — derive items and handler, mount only for single-select.
  const activeNest = target.activeNest
  const nestSelected = !!(activeNest && activeNest.length >= 2)
  const endsWithPseudo = activeSelector.endsWith('::before') || activeSelector.endsWith('::after')
  const presetsBase = stripPresetSuffix(activeSelector)
  const presetItems: SelectorPresetItem[] = [
    ...STATE_PRESETS,
    ...(endsWithPseudo ? [] : PSEUDO_PRESETS),
  ].map((p) => {
    const chipTarget = presetsBase + p.suffix
    const isActive = chipHome === 'element'
      ? elementState === p.suffix
      : !nestSelected && selectorsMatch(activeSelector, chipTarget)
    const hasChip = selectorChips.some((c) => !(c.nest && c.nest.length >= 2) && selectorsMatch(c.text, chipTarget))
    return { label: p.label, suffix: p.suffix, state: isActive ? 'active' : hasChip ? 'has-chip' : 'normal' }
  })

  // Keep a stable ref to setProp to avoid stale closure in the seed effect.
  const setPropRef = useRef(setProp)
  setPropRef.current = setProp

  // Seed content: "" after the selector state has settled for new ::before/::after chips.
  const pendingSeed = useRef<string | null>(null)
  useExternalSync(() => {
    if (pendingSeed.current && activeSelector === pendingSeed.current) {
      pendingSeed.current = null
      setPropRef.current('content', '""')
    }
  }, [activeSelector])

  const handlePreset = (suffix: string) => {
    if (chipHome === 'element') {
      const next = elementPresetState(elementState, suffix)
      if (next !== null) {
        setElementState(next)
        return
      }
      if (pendingElement) return
    }
    if (activeSelector.endsWith(suffix)) {
      selectActiveSelector(presetsBase)
    } else {
      const chipTarget = presetsBase + suffix
      const isNew = !selectorChips.some((c) => !(c.nest && c.nest.length >= 2) && selectorsMatch(c.text, chipTarget))
      addTypedSelector(chipTarget)
      if (isNew && (suffix === '::before' || suffix === '::after')) {
        pendingSeed.current = chipTarget
      }
    }
  }
  const presetsSlot = snapshot != null && (chipHome === 'element' || presetsBase)
    ? <SelectorPresets items={presetItems} onPreset={handlePreset} />
    : null

  return (
    <ProvenanceEmbedNav.Provider value={embedNav}>
    <div className="embed-editor_root" ref={rootRef}>
      {/* Save/context state lives in the header (spinner / check / error /
          in-component warning) — hover the header icon for details, no body text. */}
      <SaveIndicator
        busy={busy}
        error={saveError}
        pending={
          pendingKeys.size
            ? `${pendingKeys.size} change${pendingKeys.size === 1 ? '' : 's'} to the page's styles — not on the canvas until you leave this component`
            : null
        }
      />

      {pendingKeys.size ? (
        <p className="embed-editor_pending-note">
          {pendingKeys.size} change{pendingKeys.size === 1 ? '' : 's'} to the page's own &lt;style&gt;{' '}
          block{pendingKeys.size === 1 ? '' : 's'} {pendingKeys.size === 1 ? 'is' : 'are'} held here —
          the canvas won't show {pendingKeys.size === 1 ? 'it' : 'them'} until you leave this component,
          and {pendingKeys.size === 1 ? 'it saves' : 'they save'} when you do.
        </p>
      ) : null}

      {nativeFallback ? (
        <p className="embed-editor_fallback-note" role="status">
          {nativeFallback}
          <button type="button" className="embed-editor_fallback-dismiss" aria-label="Dismiss" onClick={() => setNativeFallback(null)}>✕</button>
        </p>
      ) : null}

      {pausedEditingLabel ? (
        <p className="embed-editor_paused-note" role="status">
          {pausedEditingBanner(pausedEditingLabel)}
        </p>
      ) : null}

      {hasStyleSurface && (phase === 'scanning' || phase === 'ready' || phase === 'no-selection') ? (
        <section className="embed-editor_section">
          <div className="embed-editor_list">
            <StyleCard
              snapshot={snapshot}
              selectedNames={selectedTokens}
              selectedSelector={activeSelector}
              activePicked={selectedSelectorText != null}
              onSelectNames={selectTokens}
              resolved={resolved ?? EMPTY_RESOLVED}
              contexts={styleContexts}
              contextInfos={contextInfos}
              context={context}
              onContext={onContextChange}
              onAddQuery={onAddQuery}
              onRenameQuery={onRenameQuery}
              queryUses={queryUses}
              // The name the source pill below shows for the same file, so the
              // two lines agree on what "ContentWrapper" is called.
              sourceLabel={(sourceDoc && embedLabelByKey.get(sourceDoc.source.key)) ?? sourceDoc?.source.label ?? 'this file'}
              querySuggestions={querySuggestions}
              selectors={selectorChips}
              suggestions={selectorSuggestions}
              activeSelector={activeSelector}
              editSelector={editSelector}
              activeNestKey={nestSelected && activeNest ? nestKey(activeNest) : null}
              chipHome={chipHome}
              onSelectActive={selectActiveSelector}
              onDeselect={deselect}
              onElement={focusElement}
              onAddSelector={addTypedSelector}
              sourceValue={effectiveSourceSel}
              sourceOptions={sourceOptions}
              onSourceChange={(value) => { setSourceSel(value); saveStyleSource(value) }}
              sourceNote={sourceNote}
              nativeStyleName={nativeStyleName}
              loading={phase === 'scanning' || scanningMore}
              resolving={resolving}
              busy={busy}
              pending={selectedRule ? pendingKeys.has(selectedRule.embedKey) : false}
              setProp={setProp}
              clearProp={clearProp}
              patchProps={patchProps}
              liveSetProp={liveSetProp}
              onSelectSelector={onSelectSelector}
              onAdd={setProp}
              onSaveRaw={onSaveRaw}
              onRemoveRule={onRemoveRule}
              sourceSel={sourceSel}
              editingBreakpoint={editingBreakpoint}
              effectiveSource={effectiveSource}
              embedList={embedList}
              presetsSlot={presetsSlot}
            />
          </div>
        </section>
      ) : null}

      {!hasStyleSurface ? (
        <div className="embed-editor_empty">
          <p>This page has no stylesheet and no style block, so styles set here have nowhere to go.</p>
          <div className="embed-editor_empty-actions">
            <button type="button" className="primary" onClick={onCreateStylesheet}>Create a stylesheet</button>
            <button type="button" onClick={onCreateStyleBlock}>Create a style block</button>
          </div>
        </div>
      ) : phase === 'ready' && !scanningMore && model && model.matchedRuleCount === 0 && !nativeHasAny ? (
        <div className="embed-editor_empty">
          {scanState?.embedCount
            ? `Scanned ${scanState.embedCount} style source${scanState.embedCount === 1 ? '' : 's'}${scanState.componentEmbedCount ? ` (${scanState.componentEmbedCount} in components)` : ''}, but none target this element.`
            : 'No stylesheets or style blocks were found on this page.'}
        </div>
      ) : null}
    </div>
    </ProvenanceEmbedNav.Provider>
  )
}
