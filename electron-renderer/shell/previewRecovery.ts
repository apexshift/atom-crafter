// consumer: preview recovery — probe the dev server after a compile error, reload when it is serving again (#699)
//
// Getting the preview back after a compile error.
//
// A compile error replaces the site with the dev server's error screen. That
// screen is a plain page with no HMR client in it, so when the mistake is fixed
// nothing tells it — the preview goes on showing the error until someone presses
// refresh, which is the one moment you least expect to have to. Reloading the
// frame is the only way back, and something has to decide when.
//
// So: after anything that could have changed the site, ask the dev server
// whether it is serving a page again, and keep asking while the answer is no —
// a fix takes a moment to compile, and the first ask almost always lands too
// early. While the preview is healthy nothing is scheduled at all; the retry is
// only ever armed by a failed probe.

export interface PreviewProbeResult {
  ok: boolean;
}

export interface PreviewTimers {
  setTimeout?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout?: (id: ReturnType<typeof setTimeout> | null) => void;
  now?: () => number;
}

export interface CreatePreviewWatchOptions {
  /** ask the dev server. */
  probe: () => Promise<PreviewProbeResult>;
  /** reload the preview. */
  onRecover: () => void;
  /** how soon to ask again while it is still broken. */
  retryMs?: number;
  /** how long to let a change land before asking at all. */
  settleMs?: number;
  /** how rarely to ask while the preview is healthy. */
  quietMs?: number;
  timers?: PreviewTimers | null;
}

export interface PreviewWatch {
  /** Something may have changed the site — worth asking, once it settles. */
  poke(): void;
  stop(): void;
  /** For tests and for anything that wants to show the state. */
  isServing(): boolean;
}

export function createPreviewWatch({
  probe,
  onRecover,
  retryMs = 700,
  settleMs = 250,
  quietMs = 3000,
  timers = null,
}: CreatePreviewWatchOptions): PreviewWatch {
  const setT = timers?.setTimeout ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const clearT = timers?.clearTimeout ?? ((id: ReturnType<typeof setTimeout> | null) => clearTimeout(id ?? undefined))
  const now = timers?.now ?? (() => Date.now())

  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  // Assumed healthy: the alternative is reloading once on the first probe of
  // every session, whether or not anything was ever wrong.
  let serving = true
  let inFlight = false
  // When the question was last put to the server, so a healthy preview is not
  // asked about over and over — see `poke`.
  let askedAt = -Infinity

  const ask = async () => {
    if (stopped || inFlight) return
    inFlight = true
    askedAt = now()
    let answer: PreviewProbeResult | null = null
    try {
      answer = await probe()
    } catch {
      // An unreachable server is not a page either — same verdict, and it keeps
      // asking, which is what a server still starting up needs.
      answer = { ok: false }
    } finally {
      inFlight = false
    }
    if (stopped) return
    if (!answer?.ok) {
      serving = false
      clearT(timer)
      timer = setT(ask, retryMs)
      return
    }
    // The edge is the whole point. An ordinary edit never leaves the serving
    // state, and reloading on those would throw away the live patching the app
    // does instead of a reload.
    if (!serving) {
      serving = true
      onRecover()
    }
  }

  return {
    /** Something may have changed the site — worth asking, once it settles. */
    poke() {
      if (stopped) return
      // Asking is not free. The question is "is the dev server serving a page",
      // and the only way to ask it is to request the page — which makes the
      // server render the whole thing, for a status code. On a big page that is
      // a third of a second of the server's attention, and it was being spent
      // on EVERY write the app makes: a keystroke, a colour scrub, a variant
      // hovered in a dropdown. The canvas was then waiting behind a render it
      // had no use for, to be shown the one it did.
      //
      // While the preview is healthy there is nothing to recover from, so the
      // question can be put rarely; the moment it is not, it is asked as often
      // as it takes (see the retry above). What this costs is noticing a
      // breakage up to `quietMs` late — and nothing is waiting on that notice:
      // the canvas shows the error screen on its own, and the recovery that
      // matters is the one after the fix, which the retry loop is already
      // watching for by then.
      if (serving && now() - askedAt < quietMs) return
      clearT(timer)
      timer = setT(ask, settleMs)
    },
    stop() {
      stopped = true
      clearT(timer)
    },
    /** For tests and for anything that wants to show the state. */
    isServing: () => serving,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object'
}

export type ProbePageResult =
  | { ok: true; value: unknown }
  | { ok: false; error?: { message: string } }

export type AttachPreviewRecoveryOptions = {
  devUrl: string | null
  getLivePath: () => string | null | undefined
  canProbe: () => boolean
  probePage: (url: string) => Promise<ProbePageResult>
  onRecover: () => void
  onMaybeChanged: (cb: (d: unknown) => void) => () => void
  onExternalWrite?: () => void
  onStylesWrite?: () => void
}

/** Wire createPreviewWatch to disk-change pokes. Existing recovery path. */
export function attachPreviewRecovery({
  devUrl,
  getLivePath,
  canProbe,
  probePage,
  onRecover,
  onMaybeChanged,
  onExternalWrite,
  onStylesWrite,
}: AttachPreviewRecoveryOptions): () => void {
  if (!devUrl || !canProbe()) return () => {}
  const watch = createPreviewWatch({
    probe: async (): Promise<PreviewProbeResult> => {
      const r = await probePage(devUrl + (getLivePath() || '/'))
      if (r.ok && isRecord(r.value) && typeof r.value.ok === 'boolean') {
        return { ok: r.value.ok }
      }
      return { ok: false }
    },
    onRecover,
  })
  const offWrite = onMaybeChanged((d: unknown) => {
    watch.poke()
    // A change from outside the app — an editor, a script, a checkout. The
    // canvas normally hears about it over the dev server's HMR socket, and
    // when that socket has gone quiet nothing says so. The app's own watcher
    // saw this change, so it says it directly too.
    if (isRecord(d) && d.external) onExternalWrite?.()
    // `<style>` text changed in a persisted .astro file. Morph does not
    // re-fetch already-loaded style modules, so ask the canvas to patch them.
    if (isRecord(d) && d.styles) onStylesWrite?.()
  })
  return () => {
    offWrite()
    watch.stop()
  }
}
