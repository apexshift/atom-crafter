// consumer: style-panel native model — the selected element's native class styles:
// the model itself, its reads (per element, per standalone class, after a write) and
// the serialized native write primitives the write router uses.
import { useCallback, useEffect, useRef, useState } from 'react'
import { STATES } from './lib/resolved'
import type { NativeStyleOptions } from './lib/native-styles'
import { readNativeStyleByName, readNativeStyles, removeNativePropertyAt, resolveIdentityElement, liveSetNativeProperty, webflowApi, webflowClassToCss, type NativeWriteTarget } from './lib/embed-sources'
import type { NativeModel } from './lib/types'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'
import type { EditTarget } from './useEditTarget'
import type { EmbedScanState } from './useEmbedScan'
import type { SelectorChoice } from './useSelectorChoice'

// A selector Webflow can represent as one base class without an element carrying it.
// Interaction states remain native-capable; complex selectors and other pseudos need
// an embed because the Style API has no standalone selector object for them.
export function standaloneNativeClass(selector: string): string | null {
  const match = selector.trim().match(/^\.([_a-z-][\w-]*)(?::(?:hover|focus|active))?$/i)
  return match ? webflowClassToCss(match[1]) : null
}

// Native class styles are determined by an element's class signature, so cache the
// read NativeModel by that signature (module scope → survives reopen). A re-selected
// element serves instantly from here while a background re-read reconciles; cleared
// on any native edit, since a class change can affect every element that uses it.
const nativeModelCache = new Map<string, NativeModel>()

export function useNativeModelState() {
  // Native Webflow class styles on the selected element (read via the Style API),
  // the layer being edited (Native/Embed), and the Designer's current breakpoint
  // (which defaults the context on load).
  const [nativeModel, setNativeModel] = useState<NativeModel | null>(null)
  const nativeModelRef = useRef<NativeModel | null>(null)
  // The element identity `nativeModel` was last read for. Native styles load via a
  // separate async effect that lags the embed model on an element switch, so this lets
  // selector-defaulting wait until nativeModel matches the current element (otherwise
  // the previous element's native selectors briefly leak into the styled list and get
  // auto-picked). See the smart-default effect.
  const nativeIdentityRef = useRef('')
  // Nothing native is known for the selection (yet).
  const clearNativeModel = useCallback(() => {
    setNativeModel(null)
    nativeModelRef.current = null
    nativeIdentityRef.current = ''
  }, [])
  return { nativeModel, setNativeModel, nativeModelRef, nativeIdentityRef, clearNativeModel }
}

export type NativeModelState = ReturnType<typeof useNativeModelState>

export function useNativeStyles({ reader, save, scan, target, native, choice }: {
  reader: HostReader
  save: SaveState
  scan: EmbedScanState
  target: Pick<EditTarget, 'activeSelectorRef'>
  native: NativeModelState
  choice: Pick<SelectorChoice, 'activeSelector' | 'elementIdentity'>
}) {
  const { busyRef, setBusyBoth, setStatus } = save
  const { selectedRef, phase, refresh } = scan
  const { setNativeModel, nativeModelRef, nativeIdentityRef } = native
  const { activeSelectorRef } = target
  const { activeSelector, elementIdentity } = choice
  // Read the selected element's native class styles across every Webflow breakpoint
  // AND every interaction state — the selector-chip picker lists stateful selectors
  // (`.test:hover`) regardless of the current view, so all states must be read.
  // Re-reads only on element / class change (not on state, which is now derived).
  useEffect(() => {
    const el = selectedRef.current
    if (!el) { setNativeModel(null); nativeModelRef.current = null; nativeIdentityRef.current = ''; return }
    // Instant: serve the cached model for this class-signature while re-reading in
    // the background, so re-selecting an element doesn't re-lag its native chips.
    const cached = nativeModelCache.get(elementIdentity)
    if (!cached && nativeModelRef.current) {
      // A class change on the same element: the model in hand describes the old
      // class list, so it can't stand in while the new one loads.
      nativeModelRef.current = null
      nativeIdentityRef.current = ''
      setNativeModel(null)
    }
    if (cached) {
      // Show the cached chips immediately, but do NOT advance nativeIdentityRef here:
      // setNativeModel is async, so the ref would outrun the model the smart-default
      // effect still sees this render and let it default off a stale nativeModel. The
      // ref only advances in the async read below, where it moves with the model.
      nativeModelRef.current = cached
      setNativeModel(cached)
    }
    let cancelled = false
    // On a cold read (no cache), stream each scan phase into the UI so the selected
    // element's class styles + selectors appear as they're found, not after the whole
    // scan. On a cache hit the shown model is already complete, so skip partials (they
    // would flash a less-complete model) and just swap in the fresh final model.
    const onPartial = cached ? undefined : (partial: NativeModel) => {
      if (cancelled) return
      // Update the ref too, so a write mid-scan targets what's shown. Leave
      // nativeIdentityRef to the final model, so the smart-default selection is picked
      // off the COMPLETE model rather than an early partial.
      nativeModelRef.current = partial
      setNativeModel(partial)
    }
    // Read native styles from the RESOLVED identity element (a component instance's
    // root), not the raw selection — the instance wrapper carries no classes of its
    // own, so reading it directly yields nothing outside the component.
    // eslint-disable-next-line local/no-unvalidated-assertion
    void resolveIdentityElement(el as never)
      .then((identity) => readNativeStyles(identity, STATES, onPartial))
      .then((model) => {
        if (cancelled) return
        nativeModelCache.set(elementIdentity, model)
        nativeModelRef.current = model
        nativeIdentityRef.current = elementIdentity
        setNativeModel(model)
      })
    return () => { cancelled = true }
  }, [elementIdentity])
  // With no canvas selection, a typed standalone class is still a complete native
  // target: look it up directly in the project's Style API so its values and state
  // styles can be shown and edited just like an applied class.
  const standaloneClass = phase === 'no-selection' ? standaloneNativeClass(activeSelector) : null
  useEffect(() => {
    if (phase !== 'no-selection') return
    if (!standaloneClass) {
      nativeModelRef.current = null
      nativeIdentityRef.current = ''
      setNativeModel(null)
      return
    }
    let cancelled = false
    void readNativeStyleByName(standaloneClass, STATES).then((next) => {
      if (cancelled) return
      nativeModelRef.current = next
      nativeIdentityRef.current = `standalone:${standaloneClass}`
      setNativeModel(next)
    })
    return () => { cancelled = true }
  }, [phase, standaloneClass])
  // ── Native (Webflow class style) writes ──
  const refreshNative = useCallback(async () => {
    const el = selectedRef.current
    if (!el) {
      const className = standaloneNativeClass(activeSelectorRef.current)
      if (!className) return
      const next = await readNativeStyleByName(className, STATES)
      nativeModelRef.current = next
      nativeIdentityRef.current = `standalone:${className}`
      setNativeModel(next)
      return
    }
    nativeModelCache.clear() // a class edit can change any element that uses it
    // eslint-disable-next-line local/no-unvalidated-assertion
    const identity = await resolveIdentityElement(el as never)
    const model = await readNativeStyles(identity, STATES)
    nativeModelRef.current = model
    setNativeModel(model)
  }, [])
  // Sync back edits made in the Designer itself — adding/removing a class, changing
  // a value in Webflow's native style panel, or editing another embed. Webflow fires
  // no event for these, so re-read the current selection whenever the panel regains
  // focus (the user returns to it after acting on the canvas / native panel). refresh
  // re-reads the element's classes + embeds (class changes flow through to the native
  // read via elementIdentity); refreshNative catches native value edits that leave the
  // class set unchanged.
  useEffect(() => {
    const api = webflowApi(reader)
    if (!api?.getSelectedElement) return
    let timer: number | null = null
    const resync = () => {
      // Don't fight an in-progress write or an active edit inside the panel.
      if (busyRef.current) return
      // eslint-disable-next-line local/no-unvalidated-assertion
      const active = document.activeElement as HTMLElement | null
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return
      if (timer != null) return
      timer = window.setTimeout(() => {
        timer = null
        void api.getSelectedElement?.().then((el) => {
          if (!el || busyRef.current) return
          void refresh(el)
          void refreshNative()
        })
      }, 150)
    }
    const onVisible = () => { if (!document.hidden) resync() }
    window.addEventListener('focus', resync)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      if (timer != null) window.clearTimeout(timer)
      window.removeEventListener('focus', resync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh, refreshNative])
  // Serialize native writes. Each write does read-handle → setProperties → commit →
  // refresh; `busy` clears before the refresh finishes, so a rapid second edit (e.g.
  // overflow-x then overflow-y) could overlap the first and clobber it via racing
  // setStyles commits. Chaining every op guarantees strict ordering.
  const nativeOpChain = useRef<Promise<unknown>>(Promise.resolve())
  const runNativeOp = useCallback(<T,>(op: () => Promise<T>): Promise<T> => {
    const next = nativeOpChain.current.then(op, op)
    nativeOpChain.current = next.catch(() => {})
    return next
  }, [])
  // Build the write target for the native style at `index`: applied combos write
  // by their getStyles position; standalone (attribute-only) classes have no such
  // position, so they resolve by name via getStyleByName.
  const nativeWriteTargetAt = useCallback((index: number): NativeWriteTarget => {
    const style = nativeModelRef.current?.styles[index]
    return { namePath: style?.namePath ?? [], index: style && style.applied ? index : null }
  }, [])
  const nativeClearAt = useCallback((index: number, props: string[], options?: NativeStyleOptions) =>
    runNativeOp(async () => {
      let ok = true
      try {
        setBusyBoth(true)
        setStatus('Saving…')
        const res = await removeNativePropertyAt(selectedRef.current, nativeWriteTargetAt(index), props, options)
        ok = res.ok
      } finally {
        setBusyBoth(false)
      }
      await refreshNative()
      setStatus(ok ? 'Removed from the Webflow class style.' : 'Couldn’t remove from the Webflow class style.')
    }), [refreshNative, setBusyBoth, nativeWriteTargetAt, runNativeOp])
  // Live scrub: Webflow updates the canvas itself; skip the model refresh (blur commits).
  const nativeLiveSet = useCallback((handle: unknown, prop: string, value: string, options?: NativeStyleOptions) => {
    // Serialize live writes through the native op chain (like commits do). Firing
    // several setProperty calls on one style in a single tick — the four linked
    // border-radius corners, or linked gap's row/column longhands — races inside
    // Webflow's API and only the last sticks; chaining applies each in order.
    void runNativeOp(async () => { await liveSetNativeProperty(handle, prop, value, options) })
  }, [runNativeOp])
  return { refreshNative, runNativeOp, nativeWriteTargetAt, nativeClearAt, nativeLiveSet }
}

export type NativeStyles = ReturnType<typeof useNativeStyles>
