// consumer: style-panel embed content — reads every embed and stylesheet into the
// parsed docs and rules the panel resolves against, folding in the page embeds kept
// from the last page scan while a component is open, and writing out the page-embed
// edits held there once it closes.
import { useCallback, useRef } from 'react'
import { dedupeByKey, loadStyleDocs, rebuildRules, scanAllComponents, scanPage, writeStyleDoc, type StyleDoc, type StyleScan } from './lib/embed-sources'
import type { ParsedRule } from './lib/types'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'

export type Content = {
  scan: StyleScan
  docs: StyleDoc[]
  rules: ParsedRule[]
  errors: Array<{ label: string; message: string }>
  embedCount: number
  componentEmbedCount: number
  /** True for the page-only snapshot emitted before component embeds finish loading. */
  partial?: boolean
}

// The last completed embed scan, kept at module scope so it survives the tool being
// closed and reopened (ToolHost unmounts EmbedEditor on close, dropping its refs).
// Without this, every reopen re-scans every embed and the custom-code selector chips
// reappear only after that scan finishes. Restored into the refs on mount so those
// chips render from cache immediately; a background refresh still runs to catch edits,
// and scanHasElement guards against a stale page/component before reuse.
let persistedScan: {
  content: Content
  docs: StyleDoc[]
  pageDocs: StyleDoc[]
  inComponent: boolean
  scanAt: number
} | null = null

// Cache the component embed SOURCES (the expensive part: the per-component tree
// DFS to find embeds) at module scope, reused across page switches and reopens.
// The CODE is re-read on every build, so external edits to a component embed are
// picked up (our own edits are saved, so a fresh read reflects them too). A forced
// Rescan re-DFSes to catch added/removed component embeds.
let cachedComponentSources: StyleDoc['source'][] | null = null

export function useEmbedContent({ reader, save }: { reader: HostReader; save: SaveState }) {
  const { setStatus, pendingKeysRef, setPendingKeys } = save
  const contentRef = useRef<Content | null>(persistedScan?.content ?? null)
  const docsRef = useRef<StyleDoc[]>(persistedScan?.docs ?? [])
  // Page-level embeds from the last full page scan — kept alive across the
  // enter/exit-component boundary so their rules still match (and stay editable)
  // while a component is open, then flushed on exit.
  const pageDocsRef = useRef<StyleDoc[]>(persistedScan?.pageDocs ?? [])
  // The current page's component instances — used to enter a component when
  // navigating to one of its (globally-read) embeds from a provenance chip.
  const pageInstancesRef = useRef<unknown[]>([])
  const inComponentRef = useRef(persistedScan?.inComponent ?? false)
  const lastScanAtRef = useRef(persistedScan?.scanAt ?? 0)
  // The expensive part — walk the tree + read every embed. Cache the result.
  // Rules/counts are (re)derived in storeContent so they can fold in the
  // remembered page embeds; buildContent just does the raw scan + read.
  //
  // Two phases so results stream in: the page tree + page embeds (enough to
  // resolve ancestor chains and show page-level rules) render first via
  // onPartial, then component embeds fill in. Reads within each phase run
  // concurrently (bounded by the read limiter in embed-sources.ts).
  const buildContent = useCallback(async (onPartial?: (content: Content) => void, rescanComponents = false): Promise<Content> => {
    const page = await scanPage(reader)
    pageInstancesRef.current = page.instances
    const pageScan: StyleScan = {
      parentByKey: page.parentByKey,
      childrenByKey: page.childrenByKey,
      elementByKey: page.elementByKey,
      embeds: page.pageEmbeds,
      inComponentContext: page.inComponentContext,
    }
    // Stream: accumulate docs as each embed is read and render them right away,
    // rather than waiting for the whole batch. Emits are coalesced (≤ ~1/100ms)
    // so the re-resolve per partial can't thrash. Dedupe by key because a page and
    // component scan can surface the same embed.
    const streamed: StyleDoc[] = []
    const streamedKeys = new Set<string>()
    let lastEmitAt = 0
    const onDoc = (doc: StyleDoc) => {
      if (streamedKeys.has(doc.source.key)) return
      streamedKeys.add(doc.source.key)
      streamed.push(doc)
      if (!onPartial) return
      const now = Date.now()
      if (now - lastEmitAt < 100) return
      lastEmitAt = now
      onPartial({
        scan: pageScan,
        docs: [...streamed],
        rules: [],
        errors: [],
        embedCount: 0,
        componentEmbedCount: 0,
        partial: true,
      })
    }

    // Page and component embeds both re-read their CODE fresh so out-of-app edits
    // show up; only the component tree DFS (finding which embeds exist) is cached.
    const pagePromise = loadStyleDocs(reader, page.pageEmbeds, onDoc)
    const componentPromise = (async () => {
      // Warm cache (and not a forced rescan): skip the DFS, just re-read the known
      // component embeds' code — that's what catches external edits.
      if (cachedComponentSources && !rescanComponents) {
        return loadStyleDocs(reader, cachedComponentSources, onDoc)
      }
      // Cold / forced: DFS every component for its embeds (streamed) and cache the
      // sources for next time.
      const sources: StyleDoc['source'][] = []
      const docs: StyleDoc[] = []
      const errors: Content['errors'] = []
      await scanAllComponents(reader, async (embeds) => {
        sources.push(...embeds)
        const res = await loadStyleDocs(reader, embeds, onDoc)
        docs.push(...res.docs)
        errors.push(...res.errors)
      })
      cachedComponentSources = sources
      return { docs, errors }
    })()
    const [pageResult, componentResult] = await Promise.all([pagePromise, componentPromise])

    const seenDocs = new Set<string>()
    const docs = [...pageResult.docs, ...componentResult.docs].filter((doc) => {
      if (seenDocs.has(doc.source.key)) return false
      seenDocs.add(doc.source.key)
      return true
    })
    const embeds = dedupeByKey(docs.map((doc) => doc.source))

    return {
      scan: { ...pageScan, embeds },
      docs,
      rules: [],
      errors: [...pageResult.errors, ...componentResult.errors],
      embedCount: 0,
      componentEmbedCount: 0,
      partial: false,
    }
  }, [])
  // While a component is open, the scan can only see that component's own embeds
  // — the page tree is out of scope (getAllElements/getRootElement are scoped to
  // the entered component). Fold in the page embeds remembered from the last full
  // page scan (dedup by key) so page rules still match.
  const composeDocs = useCallback((content: Content): StyleDoc[] => {
    if (!content.scan.inComponentContext) return content.docs
    const seen = new Set(content.docs.map((d) => d.source.key))
    const remembered = pageDocsRef.current.filter((d) => !seen.has(d.source.key))
    return [...content.docs, ...remembered]
  }, [])
  const storeContent = useCallback((content: Content) => {
    // Only a complete (non-partial) page scan refreshes the remembered page
    // embeds; while in a component we keep the previous ones (they hold any
    // unsaved edits), and a partial snapshot must not clobber them either.
    if (!content.scan.inComponentContext && !content.partial) pageDocsRef.current = content.docs
    const active = composeDocs(content)
    content.rules = rebuildRules(active)
    content.embedCount = active.length
    content.componentEmbedCount = active.filter((d) => d.source.fromComponent).length
    contentRef.current = content
    docsRef.current = active
    inComponentRef.current = content.scan.inComponentContext
    lastScanAtRef.current = Date.now()
    // Persist completed scans so a reopen restores them (see persistedScan). Skip
    // partials — restoring a page-only snapshot would drop the component chips.
    if (!content.partial) {
      persistedScan = {
        content,
        docs: active,
        pageDocs: pageDocsRef.current,
        inComponent: content.scan.inComponentContext,
        scanAt: lastScanAtRef.current,
      }
    }
  }, [composeDocs])
  // Write out every page embed that was edited while a component was open, now
  // that the page is writable again. Best-effort: reported, then cleared.
  const flushPending = useCallback(async () => {
    const keys = [...pendingKeysRef.current]
    if (!keys.length) return
    const byKey = new Map(pageDocsRef.current.map((d) => [d.source.key, d]))
    let failed = 0
    for (const key of keys) {
      const doc = byKey.get(key)
      if (!doc) continue
      const res = await writeStyleDoc(reader, doc)
      if (!res.ok) failed += 1
    }
    pendingKeysRef.current = new Set()
    setPendingKeys(new Set())
    setStatus(failed
      ? `Saved your page-embed edits — ${failed} couldn't be written.`
      : 'Saved the page-embed edits you made inside the component.')
  }, [])
  // Rebuild content, flushing any deferred page-embed edits the moment we detect
  // the component was closed (so the fresh page read reflects them). onPartial
  // (foreground only) renders the page-level rules as soon as they're ready,
  // before component embeds finish loading.
  const rebuildAndStore = useCallback(async (onPartial?: (content: Content) => void, rescanComponents = false): Promise<Content> => {
    const wasInComponent = inComponentRef.current
    const emitPartial = onPartial
      ? (partial: Content) => {
          storeContent(partial)
          onPartial(partial)
        }
      : undefined
    let content = await buildContent(emitPartial, rescanComponents)
    if (wasInComponent && !content.scan.inComponentContext && pendingKeysRef.current.size) {
      await flushPending()
      content = await buildContent(undefined, rescanComponents)
    }
    storeContent(content)
    return content
  }, [buildContent, flushPending, storeContent])

  return { contentRef, docsRef, pageDocsRef, pageInstancesRef, inComponentRef, lastScanAtRef, rebuildAndStore }
}
