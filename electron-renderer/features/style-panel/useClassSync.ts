// consumer: style-panel class sync — keeps the panel in step with the selected
// element's classes: hides classes the page model just lost, re-resolves the moment
// the authored or rendered classes change, and puts a typed lone class on the element.
import { useRef, useState } from 'react'
import { useSubscription } from '../../framework'
import { canonicalCompound } from './lib/selectors'
import { findNode, propText } from './lib/host'
import type { HostSnapshot } from './lib/host-reader'
import type { ElementSnapshot } from './lib/types'
import { useHostReader } from './styleStoreReader'
import type { HostReader } from './lib/host-reader'

// The selected node's authored classes, straight from the page model. A `class` set by
// an expression has no literal text to read, and reports none.
function authoredClasses(host: HostSnapshot): string[] {
  const node = host.selectedId ? findNode(host.nodes, host.selectedId) : null
  return propText(node, 'class').trim().split(/\s+/).filter(Boolean)
}

/**
 * Classes the page model has just lost.
 *
 * The panel's snapshot unions the authored classes with the ones the PREVIEW last
 * reported (so classes added at runtime still show), and the preview goes on
 * reporting a removed class until the dev server re-renders the page. Left alone, a
 * class you just deleted sits in the selector well for that whole round trip — and
 * a re-scan in between puts it back. Anything that drops out of the authored list is
 * hidden from that moment; it returns if the class does, and is forgotten once the
 * preview stops reporting it too.
 */
export function useRemovedClasses(): ReadonlySet<string> {
  const reader = useHostReader()
  const [removed, setRemoved] = useState<ReadonlySet<string>>(EMPTY_CLASSES)
  const prevRef = useRef<string[]>(authoredClasses(reader.getState()))
  const nodeRef = useRef<string | null>(reader.getState().selectedId)
  useSubscription(() => {
    const sync = () => {
      const host = reader.getState()
      const now = authoredClasses(host)
      const prev = prevRef.current
      prevRef.current = now
      // A different element: nothing carries over.
      if (host.selectedId !== nodeRef.current) {
        nodeRef.current = host.selectedId
        setRemoved((old) => (old.size ? EMPTY_CLASSES : old))
        return
      }
      setRemoved((old) => {
        const next = new Set(old)
        for (const cls of prev) if (!now.includes(cls)) next.add(cls)
        for (const cls of now) next.delete(cls)
        // Once the preview has caught up there is nothing left to hide.
        const rendered = host.renderedClasses || []
        for (const cls of [...next]) if (!rendered.includes(cls)) next.delete(cls)
        if (next.size === old.size && [...next].every((c) => old.has(c))) return old
        return next
      })
    }
    sync()
    return reader.subscribe(sync)
  }, [reader])
  return removed
}

const EMPTY_CLASSES: ReadonlySet<string> = new Set()

// The same snapshot without the classes that have just been removed — what the
// element is now, rather than what the preview last saw.
export function withoutClasses(snapshot: ElementSnapshot | undefined, hidden: ReadonlySet<string>): ElementSnapshot | undefined {
  if (!snapshot || !hidden.size) return snapshot
  const classes = snapshot.classes.filter((c) => !hidden.has(c))
  const classList = snapshot.classList.filter((c) => !hidden.has(c))
  if (classes.length === snapshot.classes.length && classList.length === snapshot.classList.length) return snapshot
  return { ...snapshot, classes, classList, attributes: { ...snapshot.attributes, class: classList.join(' ') } }
}

export function useClassChangeNudge(reader: HostReader, syncFromDesigner: () => Promise<void>) {
  // A class added to (or taken off) the selected element changes which selectors
  // target it — and nothing tells the panel. It used to find out on its next poll,
  // up to 1.5s later, which is the whole of that wait: the stylesheets are already
  // parsed in memory, so re-resolving is one canvas round trip and a re-match, no
  // disk. Nudge it the moment the model changes. The background rebuild that re-reads
  // the files still runs on its own throttle, for edits made outside the app.
  const classSigRef = useRef('')
  useSubscription(() => {
    const onClasses = () => {
      const host = reader.getState()
      const sig = `${authoredClasses(host).join(' ')}|${(host.renderedClasses || []).join(' ')}`
      if (sig === classSigRef.current) return
      const first = classSigRef.current === ''
      classSigRef.current = sig
      if (!first) void syncFromDesigner()
    }
    onClasses()
    return reader.subscribe(onClasses)
  }, [reader, syncFromDesigner])
}

// A class name typed without a leading dot (`card`, `card:hover`, `card::before`)
// is still that class. A selector that already has selector punctuation is left as typed.
const BARE_CLASS = /^[A-Za-z_][\w-]*(?:::[A-Za-z_][\w-]*|:[A-Za-z_][\w()-]*)*$/

export function typedClassSelector(input: string): string {
  const trimmed = input.trim()
  if (!trimmed || trimmed.startsWith('.') || trimmed.startsWith('#') || trimmed.startsWith(':') || trimmed.startsWith('[') || trimmed.startsWith('*')) {
    return trimmed
  }
  if (/[\s>+~]/.test(trimmed) || trimmed.includes('{') || trimmed.includes('.')) return trimmed
  if (!BARE_CLASS.test(trimmed)) return trimmed
  return `.${trimmed}`
}

// A lone class typed into the selector field should also land on the element, the
// way a class field would. Anything more — a combinator, :is(), a state, a second
// token — is a selector being authored deliberately, so the element is left alone.
// canonicalCompound already draws that line. True when the class was added.
export function addLoneClass(reader: HostReader, selector: string): boolean {
  const canon = canonicalCompound(selector)
  if (
    canon.simple &&
    canon.oneCompound &&
    !canon.pseudoElement &&
    canon.pseudoClasses.length === 0 &&
    canon.tokens.length === 1 &&
    canon.tokens[0].startsWith('class:')
  ) {
    reader.getState().addClass?.(canon.tokens[0].slice('class:'.length))
    return true
  }
  return false
}
