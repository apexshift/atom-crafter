// consumer: style-panel query edits — adding a query to the current selector, renaming
// a query across the source stylesheet, and the counts and suggestions the query
// forms show.
import { useMemo } from 'react'
import type { ContextKey } from './lib/resolved'
import { listAtRuleBlocks, parseNestedInput, type NestStep, renameAtRuleQuery, atRuleQueryText, queryKey, splitQuery } from './lib/css'
import { writeStyleDoc } from './lib/embed-sources'
import { asQuery, COMMON_QUERIES, type QuerySuggestion } from './QueryForms'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'
import type { EditTarget } from './useEditTarget'
import type { StyleScanState } from './useEmbedScan'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleSourceState } from './useEmbedSource'

export function useQueryEdits({ reader, save, scan, target, choice, source, writeEmptyContext }: {
  reader: HostReader
  save: SaveState
  scan: StyleScanState
  target: EditTarget
  choice: SelectorChoice
  source: StyleSourceState
  writeEmptyContext: (path: NestStep[] | null, ctxKey: string | null) => void
}) {
  const { setStatus, setBusyBoth, setSaveError, markPending, clearPending } = save
  const { docByKey, refreshDerived, inComponentRef } = scan
  const { setTypedContexts, setContext, typedPathRef } = target
  const { activeSelector, addTypedSelector } = choice
  const { sourceDoc } = source
  // Add a custom query (@media/@container/@supports) to the current selector from the
  // query dropdown's "Add query" form. `wrap` registers the query as a context and
  // switches to it — the first edit creates a new `@query { selector { … } }` block;
  // `nest` reuses the typed nesting path so the edit writes `selector { @query { … } }`
  // inside the selector's own rule. A bare `(…)` / condition defaults to `@media`.
  const onAddQuery = (raw: string, mode: 'wrap' | 'nest') => {
    const trimmed = raw.trim()
    if (!trimmed) return
    const query = asQuery(trimmed)
    if (mode === 'nest' && activeSelector) {
      const nestedInput = `${activeSelector} { ${query} }`
      addTypedSelector(nestedInput)
      // Scaffold the empty nested query block (`selector { @query {} }`) into the embed
      // now, so the query persists without waiting for the first property.
      const parsed = parseNestedInput(nestedInput)
      if (parsed && parsed.path.length) writeEmptyContext(parsed.path, null)
      return
    }
    typedPathRef.current = null
    setTypedContexts((prev) => (prev.includes(query) ? prev : [...prev, query]))
    setContext(query)
    // Scaffold the empty top-level query block (`@query {}`) into the embed now.
    writeEmptyContext(null, query)
  }
  // How many blocks in that stylesheet each query is written in. Drives the edit
  // pencil in the query dropdown (a query this file doesn't hold can't be renamed
  // from here) and the "3 blocks in ContentWrapper" count on the rename form.
  const queryUses = useMemo(() => {
    const uses = new Map<string, number>()
    if (!sourceDoc) return uses
    for (const region of sourceDoc.regions) {
      region.root?.walkAtRules((at) => {
        const name = at.name.toLowerCase()
        if (name !== 'media' && name !== 'supports' && name !== 'container') return
        // Keyed so two spellings of one query count as one — the pencil on
        // either row then reports, and renames, both.
        const text = queryKey(atRuleQueryText(at))
        uses.set(text, (uses.get(text) ?? 0) + 1)
      })
    }
    return uses
  }, [sourceDoc])
  // Rename a query everywhere the source stylesheet spells it. A breakpoint lives
  // in a file as several identical `@media` lines — changing one of them by hand
  // splits the breakpoint in two — so this rewrites all of them in one write, and
  // the panel follows the query it was showing to its new name.
  const onRenameQuery = (from: string, to: string) => {
    const doc = sourceDoc
    if (!doc) return
    const next = asQuery(to)
    if (!splitQuery(next)) { setStatus('A query starts with @ — @media, @container or @supports.'); return }
    if (next === from) return
    void (async () => {
      setBusyBoth(true)
      setStatus('Renaming query…')
      // try/finally so a throw mid-rename can't leave every button disabled.
      try {
        let n = 0
        for (const region of doc.regions) n += renameAtRuleQuery(region, from, next)
        if (!n) { setStatus('That query isn’t in this file any more.'); return }
        await refreshDerived()
        const res = await writeStyleDoc(reader, doc)
        if (!res.ok) {
          if (inComponentRef.current && !doc.source.fromComponent) {
            markPending(doc.source.key)
            setStatus('Held — this query lives in the page, so the canvas shows it once you leave the component.')
            return
          }
          setSaveError(res.error)
          return
        }
        clearPending(doc.source.key)
        // The context key is the at-rule chain; only the renamed link changes, so
        // a nested context stays selected too.
        const swap = (key: ContextKey) => key.split(' › ').map((part) => (part === from ? next : part)).join(' › ')
        setTypedContexts((prev) => prev.map(swap))
        setContext((prev) => swap(prev))
        setStatus(n === 1 ? `Renamed to ${next}.` : `Renamed ${n} blocks to ${next}.`)
      } finally {
        setBusyBoth(false)
      }
    })()
  }
  // Suggestions for the "Add query" form: every @media/@container/@supports already
  // used ANYWHERE in the project's embeds (labeled "used"), then a curated set of
  // common queries — deduped (normalized), project ones first.
  const querySuggestions = useMemo<QuerySuggestion[]>(() => {
    const seen = new Set<string>()
    const out: QuerySuggestion[] = []
    const add = (query: string, kind: string) => {
      const norm = query.trim()
      const key = norm.replace(/\s+/g, ' ').toLowerCase()
      if (!norm || seen.has(key)) return
      seen.add(key)
      out.push({ query: norm, kind })
    }
    for (const doc of docByKey.values()) {
      for (const region of doc.regions) {
        // Each LINK of a nesting chain, not the chain — `@media A › @supports B`
        // is how the panel names a context, but only `@media A` and `@supports B`
        // are queries somebody can write into a file.
        for (const block of listAtRuleBlocks(region)) for (const part of block.atContext) add(part, 'used')
      }
    }
    for (const c of COMMON_QUERIES) add(c.query, c.kind)
    // Size first. Breakpoints are what this list is reached for nearly every time
    // — a layout has several and they get edited together — while hover, pointer
    // and the prefers-* queries are set once and left. Sorting is stable, so
    // within each group the file's own queries still come before the suggested
    // ones, in the order the file has them.
    const bySize = (query: string) => (/@container\b/.test(query) || /\b(width|height)\b/.test(query) ? 0 : 1)
    return out.sort((a, b) => bySize(a.query) - bySize(b.query))
  }, [docByKey])

  return { onAddQuery, queryUses, onRenameQuery, querySuggestions }
}
