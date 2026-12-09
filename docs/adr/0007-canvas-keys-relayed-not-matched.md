# Canvas keys cross the frame boundary as a relay, not a match

**Status:** accepted — decided while resolving [#142](https://github.com/apexshift/atom-crafter/issues/142), to be implemented with the scope model and matcher seam.

Clicking the canvas puts keyboard focus inside the previewed site's iframe, so every key
after that is delivered to that frame and never reaches the app. `electron-main/preload.js`
bridges the gap, and in doing so had become a third consumer of accelerator matching —
after `electron-main/menu.js` and the renderer — comparing keys by hand:

```js
if (mod && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'e')) {
  window.parent.postMessage({ type: 'avb:shortcut', name: 'insert' }, '*');
```

Those literals are `insert`'s accelerators, written out a second time. They drift the
moment the registry's `keys` change, and the symptom is a shortcut that quietly stops
working inside the canvas with nothing failing to announce it — the class of defect
[ADR-0005](./0005-shortcut-enforcement-by-declaration-marker.md)'s lint exists to
prevent, in a file that lint never opened.

We decided the preload stops matching entirely. It becomes a **key relay**: it carries
keys out of the frame and the app replays them, so the app's own **app-wide listeners**
resolve them through the **matcher** exactly as they resolve a keypress that never
entered the canvas. The preload holds no command name, no accelerator, and no registry
import.

Two hardcoded lists went with the decision, and they were different defects:

- **The `insert` resolution** — `'f'`/`'e'` mapped to a command name. Deleted. ⌘F/⌘E are
  replayed like any other key and `openIfEditable()` is reached by the listener that
  always owned it.
- **The forwarding gate** — the enumerated set of keys worth relaying (four arrows,
  Delete/Backspace, ⌘D, ⌘Enter). This one never matched wrongly; it drifted by
  *omission*, so a command added to the registry simply did not work while the canvas
  held focus, and nothing said so. Replaced by a structural rule: relay every keydown
  that is not a keypress into a text field, and `preventDefault` only when no modifier
  is held, since bare keys are what scroll the page. Adding a command to the registry now
  needs no preload change at all.

The relay's message carries `key`, `code`, and all four modifier flags, replayed on the
app's `document`. `code` is not optional: [ADR-0004](./0004-accelerator-matching-key-vs-code.md)
settled that **Alt accelerators match `e.code`**, so a protocol carrying only `key` and a
single `meta` flag — which is what the old one carried — can express no Alt-bound command
at all. Under the enumerated gate that gap was invisible, because no Alt accelerator was
ever forwarded.

## Considered options

**Have the preload import the registry and the matcher seam.** The obvious fix, and the
one [#142](https://github.com/apexshift/atom-crafter/issues/142) expected: if the preload can
reach `shared/shortcuts/registry.ts` the literals go away. Rejected because it cannot,
for two independent reasons. `main.js` leaves `sandbox` unset with `nodeIntegration:
false`, so the renderer is **sandboxed** — a sandboxed preload's `require` is a polyfill
over `electron` and a handful of built-ins and cannot resolve a relative path at all,
ESM or CJS. And `build.files` ships `electron-main/**/*` as raw source with no bundle step, so
nothing can be inlined either. Note this is *not* the packaging question
[#124](https://github.com/apexshift/atom-crafter/issues/124) answered: `require(esm)` works
for the main process and does not carry to a sandboxed preload. Moving the module to
`shared/` would not help, because the sandbox is the wall, not the packaging.

**Push the accelerator set into the frame over the existing channel.** The preload's
subframe branch already listens for `avb:query` / `avb:track` / `avb:scroll-to` from the
app, so the registry's accelerators could be sent in at runtime without any import.
Rejected as circular: matching a pushed accelerator set means re-implementing the matcher
inside the preload, which is the thing being removed. It relocates the second
implementation rather than deleting it.

**Keep the enumerated gate and let the lint catch drift.** Rejected because the lint
cannot: it is a census, not an analysis, and never reads a handler body. It would confirm
the relay is declared while saying nothing about whether its key list still matches the
registry. A check that notices drift is in any case worth less than a design with nothing
to drift.

## Consequences

- **The preload's three message shapes collapse to one.** `avb:shortcut` with
  `name: 'insert' | 'arrow' | 'key'` and two replay targets becomes a single
  `{ type: 'avb:key', key, code, metaKey, ctrlKey, shiftKey, altKey }` replayed on
  `document`. A `document`-dispatched event bubbles to `window`, so the arrow consumer
  (`electron-renderer/panels/StructurePanel.jsx:121`, registered on `window`) still sees it.
- **The replayed event's target is `document`, not an Element.** The existing code leans
  on this already — `src/App.jsx:1580` notes the handler's own check "still sees a
  non-field target" — but it now has to be a contract rather than an accident:
  [ADR-0006](./0006-focus-context-shared-module.md)'s `isInTextField`, `isInCodeEditor`
  and `isOnActivatable` must each be **non-Element-safe**, not merely safe because
  `document.tagName` happens to be `undefined`.
- **Alt-bound commands start working from the canvas.** A behaviour change, and a gain:
  `⌥V` and anything like it were unreachable while the canvas held focus and will no
  longer be.
- **Bare keys now leave the canvas that previously did not.** The structural gate is
  wider than the enumerated one by design. It is bounded by the frame type — the relay
  lives inside the `#avb-design` branch, so it runs in the canvas and the editor preview,
  where links and submits are already inert, and never in the interactive preview.
- **The preload keeps its own spelling of the focus-context predicate**
  (`electron-main/preload.js:113`), a sixth copy that ADR-0006's module cannot reach across the
  sandbox boundary. Accepted deliberately, with a comment naming the module it mirrors:
  it is already the *correct* spelling, since it includes `SELECT` and so agrees with the
  four widget-local sites ADR-0006 followed rather than with `src/App.jsx:1832`.
  Enforcing a single copy would need machinery spanning a boundary that structurally
  forbids sharing one.
