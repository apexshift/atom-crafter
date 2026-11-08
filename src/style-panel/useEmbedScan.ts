// consumer: style-panel embed scan — reads every embed/stylesheet, resolves the
// selected element against them, and keeps that view fresh (selection changes,
// stylesheet list changes, undo/redo, out-of-app edits). Module-scope caches let a
// reopened panel paint from the last scan.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { forgetComputedStyles } from './lib/computed-style'
import { computeRuleModel, type RuleModel } from './lib/cascade'
import { STATES } from './lib/resolved'
import type { AtRule } from 'postcss'
import { listAtRuleBlocks } from './lib/css'
import type { MatchTarget } from './lib/selectors'
import type { HostSnapshot } from './lib/host-reader'
import { buildSnapshot, readNativeStyles, onDocsReloaded, rebuildRules, resolveIdentityElement, askCanvasAbout, primeDomMatches, resolveTarget, scanHasElement, serializeElementId, webflowApi, type EmbedDoc } from './lib/embed-sources'
import type { ElementSnapshot, NativeModel, ParsedRule } from './lib/types'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'
import { useEmbedContent, type Content } from './useEmbedContent'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState } from './useNativeModel'

type ScanState = {
  rootSnapshot: ElementSnapshot | undefined
  model: RuleModel
  /** Empty "add a rule here" scaffolds for queries that don't target the element yet. */
  placeholders: Placeholder[]
  embedCount: number
  componentEmbedCount: number
  /** Page-level embeds carried over from the last full page scan (in-component). */
  rememberedPageEmbedCount: number
  errors: Array<{ label: string; message: string }>
  inComponentContext: boolean
}

type Phase = 'idle' | 'scanning' | 'ready' | 'no-selection' | 'unsupported'

export const EMPTY_RULE_MODEL: RuleModel = { base: [], conditional: [], matchedRuleCount: 0 }

// An empty "add a rule here" card for the selected element inside an existing
// conditional query (@media/@container/…) that doesn't target it yet.
type Placeholder = {
  key: string
  atContext: string[]
  selector: string
  embedKey: string
  atRuleNode: AtRule
}

function normalizeSelector(selector: string): string {
  return selector.replace(/\s+/g, ' ').trim()
}

// For each conditional query in the given (writable, current-context) embeds,
// offer a scaffold for the element's primary class and full combo chain —
// skipping any the query already contains.
function computePlaceholders(docs: EmbedDoc[], classList: string[]): Placeholder[] {
  if (!classList.length) return []
  const primary = `.${classList[0]}`
  const full = `.${classList.join('.')}`
  const candidates = full === primary ? [primary] : [primary, full]

  const out: Placeholder[] = []
  for (const doc of docs) {
    doc.regions.forEach((region, regionIndex) => {
      for (const block of listAtRuleBlocks(region)) {
        const existing = new Set(block.selectors.map(normalizeSelector))
        for (const selector of candidates) {
          if (existing.has(normalizeSelector(selector))) continue
          out.push({
            key: `${doc.source.key}:${regionIndex}:${block.atContext.join('>')}:${selector}`,
            atContext: block.atContext,
            selector,
            embedKey: doc.source.key,
            atRuleNode: block.node,
          })
        }
      }
    })
  }
  return out
}

// Re-read every embed no more than this often when just switching selection.
const BG_REFRESH_THROTTLE_MS = 4000

/** Which stylesheets the host is offering, as a comparable string. */
function sheetSignature(host: HostSnapshot): string {
  return [...host.files, ...host.astroFiles].map((f) => f.path).join('|')
}

// How often to poll the Designer for out-of-app edits (classes / attributes /
// native styles). The API has no change events, so we re-read on this cadence and
// apply only when a signature actually differs.
const DESIGNER_SYNC_INTERVAL_MS = 1500

/** The selectors currently in play, as one comparable string: what the canvas was
 *  last asked about. Values aren't in it — changing one doesn't change which rules
 *  target the element, so it doesn't warrant asking again. */
const selectorKeyOf = (rules: ParsedRule[]): string => rules.map((r) => r.selectorText).join('\n')

// A fingerprint of the selected element's identity (tag + id + classes + attrs) —
// changes when a class or data attribute is added/removed in the Designer.
function snapshotSignature(snap: ElementSnapshot): string {
  return JSON.stringify([snap.tag, snap.id, snap.classes, snap.attributes])
}

// A fingerprint of the element's native Webflow class styles — changes when a
// style value is edited on a class (even without touching the element's classes).
function nativeSignature(model: NativeModel | null): string {
  if (!model) return ''
  return model.styles
    .map((style) => `${style.className}:${[...style.propsByContext]
      .map(([ctx, props]) => `${ctx}{${[...props].map(([prop, v]) => `${prop}=${v.value}${v.isVariable ? '~' : ''}`).join(';')}}`)
      .join('|')}`)
    .join('||')
}

// The last RESOLVED view — the matched model and the element snapshot the selector
// chips are drawn from. persistedScan (useEmbedContent) keeps the parsed stylesheets; this keeps
// what they resolved to for the selected element. The panel is unmounted whenever the
// right tab isn't Style — and removing a class happens in Settings, which is exactly
// that — so without this, coming back blanks the selector well until a full re-resolve
// (a canvas round trip plus a re-match of every rule) lands. Restored only while the
// same element is still selected; a background refresh reconciles it either way.
let persistedView: {
  /** Node id + the file it belongs to: ids are per-page, so the file has to match too. */
  hostId: string
  filePath: string | null
  elementKey: string
  scan: ScanState
  quick: ElementSnapshot | null
} | null = null

const viewKeyMatches = (view: typeof persistedView, host: HostSnapshot) => {
  return !!view && !!host.selectedId && view.hostId === host.selectedId && view.filePath === host.openFilePath
}

export function useEmbedScan({ reader, save, target, native }: {
  reader: HostReader
  save: SaveState
  target: EditTarget
  native: NativeModelState
}) {
  const { setStatus, busyRef } = save
  const { resetEditTarget } = target
  const { setNativeModel, nativeModelRef, clearNativeModel } = native
  const { contentRef, docsRef, pageDocsRef, pageInstancesRef, inComponentRef, lastScanAtRef, rebuildAndStore } = useEmbedContent({ reader, save })
  const selectedRef = useRef<unknown>(null)
  // The view this panel had when it was last unmounted, if the same element is still
  // selected — the chips render from it on the first paint instead of an empty well.
  const restoredRef = useRef(viewKeyMatches(persistedView, reader.getState()) ? persistedView : null)
  // Identity of the last element we reset the selection for — so a NEW element clears
  // the previous one's picked selector (the token signature isn't reliable: distinct
  // elements can share it, especially when classes aren't readable in a component).
  // Seeded from the restored view, so returning to the SAME element doesn't read as a
  // change and blank everything.
  const selectedElementKeyRef = useRef(restoredRef.current?.elementKey ?? '')
  // Selected element's ordered classes — for recomputing query scaffolds on edit.
  const classListRef = useRef<string[]>([])
  const targetRef = useRef<MatchTarget | null>(null)
  const seqRef = useRef(0)
  // Monotonic ordering key so a slow partial render can never overwrite the
  // fuller result that followed it (key = seq * 2 + (partial ? 0 : 1)).
  const appliedKeyRef = useRef(-1)
  const refreshingRef = useRef(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [scan, setScan] = useState<ScanState | null>(restoredRef.current?.scan ?? null)
  // A fast, scan-independent snapshot (tag + classes) read straight off the
  // selected element so the chips appear immediately, before the embed scan's
  // fuller rootSnapshot arrives.
  const [quickSnapshot, setQuickSnapshot] = useState<ElementSnapshot | null>(restoredRef.current?.quick ?? null)
  // True between showing page-level rules and the component embeds finishing.
  const [scanningMore, setScanningMore] = useState(false)
  const [rawRuleId, setRawRuleId] = useState<string | null>(null)
  const docByKey = useMemo(() => {
    const map = new Map<string, EmbedDoc>()
    docsRef.current.forEach((doc) => map.set(doc.source.key, doc))
    return map
  }, [scan])
  // The cheap part — resolve the selected element against cached content.
  const applyResolve = useCallback(async (element: unknown, content: Content, seq: number, silent = false) => {
    // Ask the rendered page first — it knows what components render and what
    // classes ran at runtime; the source tree can't see either. One question
    // covers both halves (identity + which selectors match), so the chips wait
    // out a single round trip rather than two back to back.
    // eslint-disable-next-line local/no-unvalidated-assertion
    const asked = await askCanvasAbout(reader, serializeElementId(element as never), content.rules)
    // eslint-disable-next-line local/no-unvalidated-assertion
    const { target, rootSnapshot } = await resolveTarget(reader, element as never, content.scan, asked)
    if (seq !== seqRef.current) return
    targetRef.current = target
    await primeDomMatches(reader, target, content.rules, asked)
    primedRef.current = { target, key: selectorKeyOf(content.rules) }
    const model = await computeRuleModel(content.rules, target)
    if (seq !== seqRef.current) return
    // Don't let a lagging partial clobber the final (partials share seq*2+0, the
    // final is seq*2+1 so it always wins; a late partial after it is dropped). A
    // background refresh reuses the same seq and re-applies (equal key ⇒ proceeds).
    const key = seq * 2 + (content.partial ? 0 : 1)
    if (key < appliedKeyRef.current) return
    appliedKeyRef.current = key
    // Scaffolds come from the current context's own (writable) embeds — the
    // component's embeds while inside one, the page's otherwise.
    classListRef.current = rootSnapshot.classList
    setScan({
      rootSnapshot,
      model,
      placeholders: content.scan.inComponentContext
        ? computePlaceholders(content.docs, rootSnapshot.classList)
        : [],
      embedCount: content.embedCount,
      componentEmbedCount: content.componentEmbedCount,
      rememberedPageEmbedCount: content.scan.inComponentContext
        ? pageDocsRef.current.length
        : 0,
      errors: content.errors,
      inComponentContext: content.scan.inComponentContext,
    })
    setPhase('ready')
    setScanningMore(!!content.partial)
    if (!silent) {
      if (content.partial) {
        setStatus(model.matchedRuleCount > 0
          ? `${model.matchedRuleCount} matching rule${model.matchedRuleCount === 1 ? '' : 's'} so far — scanning components…`
          : 'Scanning component embeds…')
      } else {
        setStatus(
          model.matchedRuleCount > 0
            ? `${model.matchedRuleCount} matching rule${model.matchedRuleCount === 1 ? '' : 's'}.`
            : content.embedCount
              ? 'No embed styles target this element.'
              : 'No HTML embeds with <style> blocks found.',
        )
      }
    }
  }, [])
  // Rebuild content in the background (coalesced + throttled) to pick up embed
  // edits, then re-resolve the current selection — without blocking the UI.
  const backgroundRefresh = useCallback(async ({ now = false }: { now?: boolean } = {}) => {
    if (refreshingRef.current || busyRef.current) return
    // `now` skips the throttle: something rewrote the files or the model out
    // from under the panel (an undo), and waiting out a polling interval to
    // notice is what made the panel trail the canvas.
    if (!now && Date.now() - lastScanAtRef.current < BG_REFRESH_THROTTLE_MS) return
    refreshingRef.current = true
    try {
      const content = await rebuildAndStore()
      const element = selectedRef.current
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (element && scanHasElement(content.scan, element as never)) {
        await applyResolve(element, content, seqRef.current, true)
      }
    } catch {
      // Background failures are non-fatal — the cached view stays usable.
    } finally {
      refreshingRef.current = false
    }
  }, [applyResolve, rebuildAndStore])
  // Poll the Designer for out-of-app edits to the SELECTED element — added/removed
  // classes or data attributes, and native class-style changes — and reflect them
  // (the API has no change events). Cheap in steady state: it reads + compares
  // signatures and only touches state when something actually differs. Embed-code
  // edits are picked up separately by the (throttled) backgroundRefresh.
  // What the canvas was last asked about, and for which element — see
  // refreshDerived.
  const primedRef = useRef<{ target: MatchTarget; key: string } | null>(null)
  const lastSnapSigRef = useRef('')
  const syncFromDesigner = useCallback(async () => {
    if (busyRef.current || refreshingRef.current) return
    if (typeof document !== 'undefined' && document.hidden) return
    const element = selectedRef.current
    const content = contentRef.current
    // eslint-disable-next-line local/no-unvalidated-assertion
    if (!element || !content || !scanHasElement(content.scan, element as never)) return
    let target: MatchTarget
    let snap: ElementSnapshot
    let native: NativeModel
    let asked: Awaited<ReturnType<typeof askCanvasAbout>>
    try {
      // eslint-disable-next-line local/no-unvalidated-assertion
      asked = await askCanvasAbout(reader, serializeElementId(element as never), content.rules)
      // eslint-disable-next-line local/no-unvalidated-assertion
      const resolved = await resolveTarget(reader, element as never, content.scan, asked)
      target = resolved.target
      snap = resolved.rootSnapshot
      // Read from the RESOLVED identity element (as refreshNative and the load effect
      // do), NOT the raw selection — reading the raw element yields a different model
      // for in-component selections, so its signature would never match the displayed
      // one and the poll would re-render every tick.
      // eslint-disable-next-line local/no-unvalidated-assertion
      const identity = await resolveIdentityElement(element as never)
      native = await readNativeStyles(identity, STATES)
    } catch {
      return // transient read failure — try again next tick
    }
    if (busyRef.current || element !== selectedRef.current) return // a user edit / reselect began
    const snapSig = snapshotSignature(snap)
    // Compare against the model CURRENTLY DISPLAYED (nativeModelRef), not a separate
    // last-seen ref: every authoritative write (refreshNative) and the load effect
    // update nativeModelRef, so this stays in sync automatically. A stale ref here made
    // the poll re-apply an identical model — a redundant full-panel re-render (the
    // flicker) 0–1500ms after every value edit or reset.
    const snapChanged = snapSig !== lastSnapSigRef.current
    const nativeChanged = nativeSignature(native) !== nativeSignature(nativeModelRef.current)
    if (!snapChanged && !nativeChanged) return
    lastSnapSigRef.current = snapSig
    if (nativeChanged) {
      nativeModelRef.current = native
      setNativeModel(native)
    }
    if (snapChanged) {
      // Classes / attributes changed → selectors re-match; re-resolve against the
      // cached embeds and refresh the header identity.
      // Reuses the answer the identity read above already got back.
      await primeDomMatches(reader, target, content.rules, asked)
      primedRef.current = { target, key: selectorKeyOf(content.rules) }
      const model = await computeRuleModel(content.rules, target)
      if (busyRef.current || element !== selectedRef.current) return
      targetRef.current = target
      classListRef.current = snap.classList
      setScan((prev) => (prev ? {
        ...prev,
        rootSnapshot: snap,
        model,
        placeholders: content.scan.inComponentContext ? computePlaceholders(content.docs, snap.classList) : [],
      } : prev))
    }
  }, [])
  const resolveSelection = useCallback(async (element: unknown | null, opts: { force?: boolean } = {}) => {
    const seq = ++seqRef.current
    selectedRef.current = element

    // A new element must not inherit the previous one's picked selector. Reset the
    // moment the SELECTED ELEMENT changes (not when its token signature does — those
    // can collide across elements), then the tokens effect re-defaults it.
    // eslint-disable-next-line local/no-unvalidated-assertion
    const elKey = element ? serializeElementId((element as { id?: unknown }).id) : ''
    if (elKey !== selectedElementKeyRef.current) {
      selectedElementKeyRef.current = elKey
      resetEditTarget()
      setQuickSnapshot(null) // drop the previous element's chips
      // The chips are derived from these two models, and both are refilled by
      // async reads. Left alone they keep listing the PREVIOUS element's
      // selectors until those land — the list looks stale for as long as the
      // scan takes. Blank them now: an empty well for a moment is honest,
      // another element's selectors are not. A cached native model comes
      // straight back in the identity effect, so that case barely blinks.
      setScan((prev) => (prev ? { ...prev, model: EMPTY_RULE_MODEL } : prev))
      clearNativeModel()
    }

    if (!element) {
      setPhase('no-selection')
      setScan(null)
      setStatus('No element selected — type a selector to style it directly.')
      // The style panel does not depend on a canvas selection. Keep scanning embeds
      // so its source picker and custom-selector writes remain available, but project
      // them through an empty match model until the user types a selector.
      const showContent = (content: Content) => {
        if (seq !== seqRef.current || selectedRef.current) return
        setScan({
          rootSnapshot: undefined,
          model: EMPTY_RULE_MODEL,
          placeholders: [],
          embedCount: content.embedCount,
          componentEmbedCount: content.componentEmbedCount,
          rememberedPageEmbedCount: content.scan.inComponentContext ? pageDocsRef.current.length : 0,
          errors: content.errors,
          inComponentContext: content.scan.inComponentContext,
        })
        setScanningMore(!!content.partial)
      }
      const cached = contentRef.current
      if (cached) showContent(cached)
      setScanningMore(true)
      try {
        const content = await rebuildAndStore((partial) => showContent(partial), opts.force)
        showContent(content)
      } catch (error) {
        if (seq !== seqRef.current || selectedRef.current) return
        setScanningMore(false)
        setStatus(error instanceof Error ? error.message : String(error))
      }
      return
    }

    // Read a fast snapshot (tag + classes) straight off the element so the chips
    // render right away, before the (slower) embed scan produces the full model.
    // eslint-disable-next-line local/no-unvalidated-assertion
    void buildSnapshot(reader, element as never)
      .then((snap) => { if (seq === seqRef.current) setQuickSnapshot(snap) })
      .catch(() => {})

    const cached = contentRef.current
    // eslint-disable-next-line local/no-unvalidated-assertion
    const canReuse = !opts.force && cached != null && scanHasElement(cached.scan, element as never)

    if (canReuse && cached) {
      // Instant: re-match against cached content, then refresh in the background.
      await applyResolve(element, cached, seq)
      void backgroundRefresh()
      return
    }

    // First load, a context switch, or a forced rescan → rebuild content.
    // Stream: render page-level rules as soon as the page scan finishes.
    setPhase('scanning')
    setStatus(cached ? 'Loading this view…' : 'Scanning embeds…')
    try {
      const content = await rebuildAndStore((partial) => {
        if (seq === seqRef.current) void applyResolve(element, partial, seq)
      }, opts.force)
      if (seq !== seqRef.current) return
      await applyResolve(element, content, seq)
      setRawRuleId(null)
    } catch (error) {
      if (seq !== seqRef.current) return
      setPhase('ready')
      setScanningMore(false)
      setStatus(error instanceof Error ? error.message : String(error))
    }
  }, [applyResolve, backgroundRefresh, rebuildAndStore, resetEditTarget, clearNativeModel])
  // Whether the panel is still working out what styles the selected element.
  //
  // The chips are blanked the moment the selection changes (another element's
  // selectors are worse than none) and refilled from canvas round trips, so in
  // between, the selector well is empty — and an empty well otherwise says "nothing
  // styles this". The wait needs to be able to say it is a wait. Counted rather than
  // flagged: reselecting starts a second pass before the first has unwound, and the
  // first one finishing does not mean the panel is settled.
  const [resolving, setResolving] = useState(false)
  const resolvingRef = useRef(0)
  const refresh = useCallback(async (element: unknown | null, opts: { force?: boolean } = {}) => {
    resolvingRef.current += 1
    setResolving(true)
    try {
      await resolveSelection(element, opts)
    } finally {
      resolvingRef.current -= 1
      if (resolvingRef.current === 0) setResolving(false)
    }
  }, [resolveSelection])
  // The project's stylesheets are listed asynchronously (style:listFiles and the
  // Astro global-block scan), and the panel is usually mounted and finished
  // scanning before that list lands: it reads no files, matches nothing, and
  // calls itself ready with an empty well. It used to stay that way until the
  // next background refresh came round — throttled to 4s, which is exactly how
  // long the well sat empty on a layout. Rescan as soon as the list changes
  // instead.
  const sheetSigRef = useRef(sheetSignature(reader.getState()))
  useEffect(
    () =>
      reader.subscribe(() => {
        const sig = sheetSignature(reader.getState())
        if (sig === sheetSigRef.current) return
        sheetSigRef.current = sig
        void refresh(selectedRef.current, { force: true })
      }),
    [reader, refresh]
  )
  useEffect(() => {
    const api = webflowApi(reader)
    if (!api?.getSelectedElement) {
      setPhase('unsupported')
      setStatus('The Webflow selection API is unavailable. Open this inside the Designer.')
      return
    }
    void api.getSelectedElement().then((el) => refresh(el))
    const unsubscribe = api.subscribe?.('selectedelement', (el) => void refresh(el))
    return () => {
      seqRef.current += 1
      unsubscribe?.()
    }
  }, [refresh])
  // Undo and redo rewrite the stylesheets and the page model directly, so the
  // panel's cached docs are stale the moment they run. The app bumps a counter;
  // re-read as soon as it moves rather than on the next poll.
  const historyRef = useRef(reader.getState().historyTick)
  useEffect(
    () =>
      reader.subscribe(() => {
        const tick = reader.getState().historyTick
        if (tick === historyRef.current) return
        historyRef.current = tick
        void backgroundRefresh({ now: true })
      }),
    [reader, backgroundRefresh]
  )
  // While an element is shown, poll for out-of-app edits and keep the panel in sync.
  useEffect(() => {
    if (phase !== 'ready') return
    const id = window.setInterval(() => {
      void syncFromDesigner() // classes / attributes / native styles
      void backgroundRefresh() // embed-code edits (self-throttled)
    }, DESIGNER_SYNC_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [phase, syncFromDesigner, backgroundRefresh])
  const refreshDerived = useCallback(async () => {
    // The page's computed values were measured against the CSS as it was a
    // moment ago, and an edit is exactly what changes them. They used to be
    // forgotten only when the canvas re-walked its markers — which a CSS-only
    // edit never makes it do, because the dev server delivers CSS by swapping a
    // <style> in <head> rather than re-rendering the page.
    //
    // A control that shows a COMPUTED value while nothing declares its property
    // therefore went on showing the value from before the edit: clear
    // `text-align` and the segment for the old alignment stayed lit, while the
    // canvas behind it had already gone back to the inherited one.
    forgetComputedStyles()
    const rules = rebuildRules(docsRef.current)
    if (contentRef.current) contentRef.current.rules = rules
    const target = targetRef.current
    if (!target) return
    // Only re-ask the page when the question changed. domMatched is keyed by
    // selector text, so as long as the same element is selected and the same
    // selectors exist, the answers it holds are still the answers — and an
    // edit that only changed a VALUE (most of them) changes neither. Asking
    // anyway put a round trip, and its 1.5s ceiling, after every click.
    const key = selectorKeyOf(rules)
    if (!(primedRef.current?.target === target && primedRef.current.key === key)) {
      await primeDomMatches(reader, target, rules)
      primedRef.current = { target, key }
    }
    const model = await computeRuleModel(rules, target)
    const placeholders = contentRef.current?.scan.inComponentContext
      ? computePlaceholders(contentRef.current.docs, classListRef.current)
      : []
    setScan((prev) => (prev ? { ...prev, model, placeholders } : prev))
  }, [])
  // An undo/redo rewrote a stylesheet and re-parsed its doc in place — re-resolve
  // so the fields show what the file now says.
  useEffect(() => onDocsReloaded(() => { void refreshDerived() }), [refreshDerived])
  // Keep the resolved view at module scope so the next mount starts from it (see
  // persistedView). Written as it changes rather than on unmount, which React skips
  // when the whole tree goes.
  useEffect(() => {
    const host = reader.getState()
    if (!host.selectedId || !scan) return
    persistedView = {
      hostId: host.selectedId,
      filePath: host.openFilePath,
      elementKey: selectedElementKeyRef.current,
      scan,
      quick: quickSnapshot,
    }
  }, [reader, scan, quickSnapshot])

  return {
    selectedRef, inComponentRef, pageInstancesRef, primedRef,
    phase, scan, quickSnapshot, scanningMore, resolving, rawRuleId, setRawRuleId,
    docByKey, refresh, refreshDerived, syncFromDesigner,
  }
}

export type EmbedScanState = ReturnType<typeof useEmbedScan>
