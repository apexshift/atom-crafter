// consumer: style-panel embed source — the "create styles in" picker: which embed new
// rules land in, following an open component's own embed and the file the selector
// already lives in, and the options and labels the picker shows.
import { useEffect, useMemo, useRef, useState } from 'react'
import { loadStyleSource } from './shared/tool-prefs'
import { contextKeyOf } from './lib/resolved'
import { styleSourceClassSuffix, type StyleDoc } from './lib/embed-sources'
import type { SourceOption } from './StyleCard'
import type { StyleScanState } from './useEmbedScan'
import type { RuleEdits } from './useRuleEdits'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'
import type { ResolvedStyleState } from './useResolvedStyle'

export function useEmbedSource({ scan }: { scan: StyleScanState }) {
  const { docByKey } = scan
  // null = follow the smart default (Native when the class already has native
  // values, else Embed so pre-existing embed CSS stays editable); a value = the
  // user's explicit choice, kept until the selected element changes.
  // The chosen style source: 'native' (native class) or a specific embed's key.
  // null = follow the default (native when a class Style exists, else the first
  // embed). Reset when the selected element changes.
  // Restore the last-targeted embed so a chosen source (e.g. a global-CSS embed)
  // persists across reloads; effectiveSourceSel still falls back if it's unavailable.
  const [sourceSel, setSourceSel] = useState<string | null>(() => loadStyleSource())
  // Auto-switch the "create styles in" source to the open component's embed while
  // inside a component, and restore the page pick on exit. Refs so the transition
  // effect reads live values without re-running on every source change.
  const sourceSelRef = useRef(sourceSel)
  useEffect(() => { sourceSelRef.current = sourceSel }, [sourceSel])
  const prevInCompRef = useRef(false)
  const pageSourceRef = useRef<string | null>(null) // page pick stashed while in a component
  const wantCompSourceRef = useRef(false) // pending switch until the component embed loads
  // The stylesheet a new rule would land in: the user's pick, or the first embed
  // in page order — the same default `effectiveSourceSel` settles on below, worked
  // out here because the queries dropdown needs it before that line runs.
  const sourceDoc = useMemo<StyleDoc | null>(() => {
    if (sourceSel && docByKey.has(sourceSel)) return docByKey.get(sourceSel) ?? null
    return [...docByKey.values()].sort((a, b) => a.source.order - b.source.order)[0] ?? null
  }, [sourceSel, docByKey])
  // Every embed that could style this element, in page/cascade order — later embeds
  // win (their CSS is injected after the editor's stylesheet and after earlier embeds).
  const embedList = useMemo(
    () => [...docByKey.values()].sort((a, b) => a.source.order - b.source.order),
    [docByKey],
  )
  // The dropdown picks the fallback embed only — native class styles are never a choice. Styles
  // always try to apply natively first; whatever the class can't take natively
  // lands in the selected embed. The user's pick (sourceSel) overrides the default
  // (first embed in page order) and persists across element switches.
  const sourceKeys = useMemo(() => embedList.map((doc) => doc.source.key), [embedList])
  // The source dropdown only picks where NEW styles are created — it does not scope
  // which existing rule is editable. So it just tracks the user's pick, defaulting to
  // the first embed in page order.
  const effectiveSourceSel = sourceSel && sourceKeys.includes(sourceSel) ? sourceSel : (sourceKeys[0] ?? '')
  // Open a component → point the source at that component's own embed; close it →
  // restore the page pick. The switch is in-memory only (persistence stays the page
  // pick). Component embeds stream in after the page tree, so a pending switch waits
  // for the component embed to appear rather than firing once on the transition.
  const inComponentContext = scan.scan?.inComponentContext ?? false
  useEffect(() => {
    const componentSourceKey = embedList.find((doc) => doc.source.fromComponent)?.source.key ?? null
    if (inComponentContext !== prevInCompRef.current) {
      prevInCompRef.current = inComponentContext
      if (inComponentContext) {
        pageSourceRef.current = sourceSelRef.current // stash the page pick to restore on exit
        wantCompSourceRef.current = true
      } else {
        wantCompSourceRef.current = false
        setSourceSel(pageSourceRef.current)
      }
    }
    // Fulfill a pending switch once the open component's embed has loaded.
    if (inComponentContext && wantCompSourceRef.current && componentSourceKey) {
      wantCompSourceRef.current = false
      setSourceSel(componentSourceKey)
    }
  }, [inComponentContext, embedList])
  // The chosen embed: always the fallback target, and the editable layer for props
  // the native class doesn't set.
  const selectedEmbedKey = effectiveSourceSel || null

  return { sourceSel, setSourceSel, sourceDoc, embedList, effectiveSourceSel, selectedEmbedKey, inComponentContext }
}

export type StyleSourceState = ReturnType<typeof useEmbedSource>

export function useFollowHomeEmbed({ source, choice, style }: {
  source: StyleSourceState
  choice: SelectorChoice
  style: ResolvedStyleState
}) {
  const { setSourceSel, inComponentContext } = source
  const { elementIdentity, activeSelector } = choice
  const { resolved } = style
  // The stylesheet the active selector's rule already lives in. resolveStyle
  // picks selectedRule by selector identity and explicitly does NOT scope it to
  // the source dropdown, so reading it here can't feed back into itself.
  const homeEmbedKey = resolved.selectedRule?.embedKey ?? null
  // Selecting an element points "Add custom styles in" at the file that already
  // defines its selector, so a new declaration joins the rule that's there
  // instead of landing in whichever stylesheet happens to be first in page
  // order. An explicit pick still wins: the effect only re-runs when the element
  // or the selector's home changes, not on every render. Left alone inside a
  // component, where the source is pinned to that component's own embed.
  useEffect(() => {
    if (!homeEmbedKey || inComponentContext) return
    setSourceSel((prev) => (prev === homeEmbedKey ? prev : homeEmbedKey))
  }, [elementIdentity, activeSelector, homeEmbedKey, inComponentContext])
}

export function useSourceOptions({ source, choice, contexts, edits }: {
  source: StyleSourceState
  choice: SelectorChoice
  contexts: StyleContexts
  edits: RuleEdits
}) {
  const { embedList } = source
  const { model } = choice
  const { currentContext } = contexts
  const { openEmbedByKey } = edits
  // Which embeds carry a rule for this element in the current context (dropdown dot).
  const embedsWithRules = useMemo(() => {
    const set = new Set<string>()
    if (!model || currentContext.embedAtContext == null) return set
    for (const m of [...model.base, ...model.conditional]) {
      if (contextKeyOf(m.rule) === currentContext.embedAtContext) set.add(m.rule.embedKey)
    }
    return set
  }, [model, currentContext])
  // The source dropdown: every embed in page order (later embeds win the cascade).
  // the host isn't a choice — styles apply natively first and fall back to the
  // picked embed. This just chooses which embed catches that fallback. Page-level
  // embeds lead; component embeds are grouped under a component subheader so it's
  // clear which embeds belong to which component.
  const sourceOptions = useMemo<SourceOption[]>(() => {
    const embedOpt = (doc: StyleDoc, indent = false): SourceOption => ({
      value: doc.source.key,
      label: doc.source.label,
      marked: embedsWithRules.has(doc.source.key),
      fromComponent: doc.source.fromComponent,
      indent,
    })
    const opts: SourceOption[] = []
    for (const doc of embedList) if (!doc.source.fromComponent) opts.push(embedOpt(doc))
    const byComponent = new Map<string, StyleDoc[]>()
    for (const doc of embedList) {
      if (!doc.source.fromComponent) continue
      const name = doc.source.componentName ?? 'Component'
      byComponent.set(name, [...(byComponent.get(name) ?? []), doc])
    }
    for (const [name, docs] of byComponent) {
      opts.push({ value: `__component__${name}`, label: name, heading: true })
      docs.forEach((doc, i) => {
        // List row: group-scoped "Embed #1"; closed trigger: full "Global Styles #1".
        const triggerName = docs.length > 1 ? `${name} #${i + 1}` : name
        opts.push({
          ...embedOpt(doc, true),
          triggerLabel: `${triggerName}${styleSourceClassSuffix(doc.source)}`,
        })
      })
    }
    return opts
  }, [embedList, embedsWithRules])
  // The full embed label per key (e.g. "Global Styles #1" for a component embed),
  // matching the source dropdown's trigger — used by provenance chips.
  const embedLabelByKey = useMemo(() => {
    const map = new Map<string, string>()
    for (const opt of sourceOptions) {
      if (opt.heading) continue
      map.set(opt.value, opt.triggerLabel ?? opt.label)
    }
    return map
  }, [sourceOptions])
  // Provided to every ProvenanceList so its embed chips can name (full label) and
  // navigate to the source embed on the canvas.
  const embedNav = useMemo(
    () => ({ open: openEmbedByKey, labelFor: (key: string) => embedLabelByKey.get(key) ?? key }),
    [openEmbedByKey, embedLabelByKey],
  )

  return { sourceOptions, embedLabelByKey, embedNav }
}
