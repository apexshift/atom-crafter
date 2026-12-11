# Column guides: canvas overlay, token read, and project file

**Ticket:** [#846](https://github.com/apexshift/atom-crafter/issues/846) (map [#845](https://github.com/apexshift/atom-crafter/issues/845))  
**Audited commit:** `31d122b` (`feature/column-guides`)  
**Primary sources:** `electron-renderer/panels/PreviewPane.tsx`, `electron-renderer/panels/PreviewPane.css`, `electron-renderer/panels/CanvasView.tsx`, `electron-renderer/app/CanvasOverlays.tsx`, `frame/pageQuery.ts`, `frame/outlines.ts`, `frame/frameMode.ts`, `frame/pageModel.ts`, `electron-renderer/canvas/canvasQuery.ts`, `electron-main/style/cssVars.ts`, `electron-main/style/breakpoints.ts`, `electron-renderer/canvas/useCanvasStore.ts`, `electron-renderer/features/style-panel/BreakpointManagerPopover.tsx`, `shared/frameworkSettings.ts`, `electron-renderer/features/design-system/FrameworkPanel.tsx`.

## Question

How does the editing canvas draw overlays today, how can a project CSS custom property be read, and how does a `.atomcrafter/*.json` project file get read and written — so column guides can name the mechanism rather than invent one?

## Canvas overlay system

Overlays on the editing canvas are absolutely positioned host elements. They are not injected into the iframe DOM, and nothing draws them on a host `<canvas>`.

The single-frame canvas (`electron-renderer/panels/PreviewPane.tsx`) puts the preview `<iframe>` and the overlay divs in the same `.frame-clip`. That clip is `position: absolute; inset: 0; overflow: hidden` (`electron-renderer/panels/PreviewPane.css`). The iframe reports boxes; the host paints them. The comment at the rect state says outlines render as an absolute overlay in the frame, never inside the page. The iframe posts `atom:rects` (`MSG.rects` in `shared/canvasProtocol.ts`); `PreviewPane` stores `rects` and `spacing` and renders:

| Overlay | Host element | When it paints | Pointer |
| --- | --- | --- | --- |
| Component-edit dim | `.node-focus` | A focused instance that is not the whole page | `pointer-events: none`, `z-index: 3` |
| Spacing guides | `.spacing-band` (padding, margin, gap) | Style-panel spacing hover for the selection | `pointer-events: none`, `z-index: 3` |
| Hover ring | `.node-outline.hover` | Hover path, unless it is the same instance as the selection | `pointer-events: none`, `z-index: 4` |
| Selection ring | `.node-outline.sel` | Selected path | `pointer-events: none`, `z-index: 4`; 2px outline |
| Inline-edit ring | `.node-outline.editing` | The path in `editingPath` | Same host div; orange outline token |

Positions are iframe coordinates: `style={{ left: r.x, top: r.y, width: r.w, height: r.h }}`. The parent `.frame-sized` may carry `transform: scale(fitScale)`, so the overlays scale with the iframe. They do not need a second coordinate transform.

The iframe's job is measurement and hit-testing (`frame/outlines.ts`, `frame/pageReports.ts`). Design mode does inject one stylesheet, `ensureDesignStyle` (`frame/frameMode.ts`), for the editor cursor and inert links. That sheet is not the ring.

**Interaction** is a workspace flag (`useWorkspaceStore.interaction` in `electron-renderer/client/workspace/useWorkspaceStore.ts`), session only. `PreviewPane` posts `atom:interaction` into the frame (`sendInteraction`). The preload stores it (`setInteractionOn` in `frame/pageModel.ts`). While it is on:

- Iframe listeners in `frame/outlines.ts` and `frame/frameMode.ts` return before posting hover, click, or double-click, and before cancelling navigation. The page receives the pointer.
- The host drops late `hoverNode`, `clickNode`, `openNode`, `checkEditable`, and `textEditStart` messages (`PreviewPane.tsx`).
- The host does not render `.node-outline` (`!interaction && …`). Selection state stays. Spacing bands and `.node-focus` are not gated on the flag (`test/shared/interaction-canvas.test.tsx` expects `.spacing-band` to remain).

Entering All turns Interaction off (`isAllView` effect in `PreviewPane.tsx`). A route change while it is on turns it off. It is disabled on the All button.

**All** does not use this overlay layer. `CanvasView` (`electron-renderer/panels/CanvasView.tsx`) renders one design-hash iframe per breakpoint inside `.canvas-frame`, plus a `.canvas-frame-cover` (`position: absolute; inset: 0` in `PreviewPane.css`) so the surface can pan. There are no `.node-outline` or `.spacing-band` nodes on those frames. The world transform scales each frame.

The full-site `preview` app mode is a different iframe. `PreviewOverlays` in `electron-renderer/app/CanvasOverlays.tsx` mounts `.preview-mode` (`position: absolute; inset: 0; z-index: 90` in `electron-renderer/app/styles.css`) over `.main`, which is `position: relative`. That cover is not the editing canvas, and it has no outline layer. The editing overlays stay mounted underneath it.

## Canvas toolbar

`.preview-toolbar` is a three-column grid: `grid-template-columns: 1fr auto 1fr` (`electron-renderer/panels/PreviewPane.css`). Left is `.crumbs` (replaced visually by `.edit-mode-banner` while inline editing). Centre is `.breakpoint-btns`: breakpoint buttons, an All divider, the manage gear (`button.breakpoint-manage-btn`, "Manage breakpoints"), and the optional `.bp-view-edit` label. Right is `.preview-toolbar-end` (`grid-column-start: 3`, flex, end-aligned).

The first control in `.preview-toolbar-end` is the Interaction button (`aria-label="Interaction"`, class `interaction-toggle`). Width, height, and zoom (`.wh-fields`) follow it, and they are omitted while All is active. Interaction stays, disabled, on All.

The slot immediately before Interaction is the start of `.preview-toolbar-end`, before that button and before `.wh-fields`. It is not the gear in the centre track.

## CSS custom property reading

`--site-columns` does not appear in any `.ts`, `.tsx`, `.js`, `.jsx`, `.css`, `.json`, `.astro`, or `.html` file in this repo. The name exists in `CONTEXT.md` and in docs only.

Two readers exist. Neither is a column-count API.

**Computed style on the preview.** `queryCanvas` (`electron-renderer/canvas/canvasQuery.ts`) posts `atom:query` to the design iframe. `answerQuery` (`frame/pageQuery.ts`) does two different things:

- `compute`: a hidden span inherits custom properties and the value is assigned to `probe.style.color`. The reply is a computed **colour** (`getComputedStyle(probe).color`), or `null` when the engine rejects the assignment. With no matched element, the host is `document.documentElement`, so this half can ask the page root — but only for colours. A column count such as `12` assigned to `color` stays the sentinel `rgb(1, 2, 3)` and comes back `null`.
- `props`: `getComputedStyle(element).getPropertyValue(prop)` on the first element for that path. A custom property name is a legal argument, and custom properties inherit, so `--site-columns` on `:root` would come back from an element that inherits it. This half runs only when `elementsForPath` finds an element. The renderer then drops the whole reply when `found` is false (`receiveCanvasReply`), so a query with no node cannot return a root custom property today. Callers (`useComputedValue` in `src/style-panel/lib/computed-style.ts`, `computed-color.ts`) always pass the selected node's path.

**Source parse.** `ipc.css.variables` → `cssVars.readVariables` (`electron-main/style/styles.ts`, `electron-main/style/cssVars.ts`) walks `.css` files under `src`, `public`, and `styles` (not `.astro` `<style>` blocks). `values` is a flat map of declaration text. Later declarations overwrite earlier ones with no selector or `@media` cascade. `resolveValue` only substitutes `var()` for the variables panel's per-cell `resolved` field. `VariablesPanel` keeps that payload in component state and refreshes on `css:changed`. It is not a computed value from the preview.

The Design System document is a third store of tokens, and it is not this property. See below.

A computed `--site-columns` for the guides count has to be a `getPropertyValue('--site-columns')` on the preview document (root, or an element that inherits it). The query channel can carry that read once a reply is accepted without a selected node. The colour probe and the source map do not answer "what positive integer is the preview using."

## Design System store

There is no Design System Zustand slice. The stores under `electron-renderer/**/*Store.ts` are workspace, selection, style panel, canvas, page, git, and tours.

`useWorkspaceStore` holds `designSystemEntitled` only (whether the project may show the Design System UI).

`FrameworkPanel` (`electron-renderer/features/design-system/FrameworkPanel.tsx`) loads `.atomcrafter/design-system.json` through `ipc.designSystem.read` into local `useState`. The shape is `FrameworkSettings` (`shared/frameworkSettings.ts`): `colors`, `typography`, `spacing`, `preferences` (`rootFontSize`, `minScreenWidth`, `maxScreenWidth`, `isRem`). No column count, gutter, or grid token. An absent file reads as `null` (`electron-main/design-system/framework.ts`); the panel does not invent column fields.

`useStyleStore` holds the style-panel host (nodes, selection, breakpoints, spacing hover). It does not hold project custom properties.

Column guides cannot subscribe to a store for `--site-columns`. They read the preview.

## `.atomcrafter/breakpoints.json`

This is the sibling project-file pattern. Path constant: `BREAKPOINTS_JSON_REL` in `electron-main/design-system/designSystemMigrate.ts` (`path.join('.atomcrafter', 'breakpoints.json')`). Handlers live in `electron-main/style/breakpoints.ts`. The renderer wrappers are `ipc.breakpoints.read` / `write` / `remove` (`electron-renderer/platform/ipc.ts`), bridged as `breakpointsRead` / `breakpointsWrite` / `breakpointsRemove` (`shared/bridgeApi.ts`). `invoke` returns `{ ok: true, value }` unless the handler **throws**. A returned `{ error }` is still `ok: true`.

**Read** (`breakpoints:read`):

- No open project: `requireRoot()` throws → `ok: false`.
- File absent: `writeBreakpoints` creates `.atomcrafter/`, calls `markSelfWrite`, writes `DEFAULT_BREAKPOINTS` with a trailing newline, and returns that list. Opening a project creates the file. `useCanvasStoreEffects` (`electron-renderer/canvas/useCanvasStore.ts`) applies the list and sets the active breakpoint to the base id.
- JSON parse failure, or JSON that fails `isValidBreakpointList` (empty, no single base, reserved id, duplicate widths): returns `{ error: string }` and does not rewrite the file. The store's effect requires `Array.isArray(r.value)`, so it keeps the in-memory `DEFAULT_BREAKPOINTS` seeded at store creation. The bad file stays on disk.
- Valid file: returned as parsed. Not overwritten.

**Write** (`breakpoints:write`): payload must be `{ breakpoints }`. `isValidBreakpointList` or the handler throws (the renderer sees `ok: false` and does not change disk). `updateBreakpoints` also refuses an invalid list before IPC and toasts. A valid write goes through `writeBreakpoints`: `markSelfWrite(jsonPath)` then `writeFileSync` of pretty JSON plus `\n`. On a failed write after an optimistic `set`, the store restores the previous list.

**Remove** (`breakpoints:remove`): `markSelfWrite` then `unlink` if the file exists.

**Self-write.** `markSelfWrite` (`electron-main/project/watch.ts`) stamps the path for 1000ms and always calls `notePageMayHaveChanged()`, which sends `page:maybe-changed` with `external: false` after 200ms. The file watchers themselves cover `src` and `public`, not `.atomcrafter`, so a breakpoints write is not an `fs:changed` for that JSON. The stamp still emits the page nudge. Nothing re-reads `breakpoints.json` when the file changes on disk; the store loads it on project open.

This repo's `.gitignore` does not ignore `.atomcrafter/`.

Column guides should copy the channel shape (main-process read/write, `requireRoot`, mkdir, `markSelfWrite`, pretty JSON, validation before write, leave a bad file on disk, renderer `Result`). They should not copy seed-on-read. The settled rule is: absent means in-memory defaults and no file until the first edit; a bad file or a bad field stays on disk and only the bad part falls back, until the next successful edit writes a valid file. Breakpoints treat the whole document as valid or not, and they write defaults on the first read.

## Breakpoint gear popover

`BreakpointManagerPopover` (`electron-renderer/features/style-panel/BreakpointManagerPopover.tsx`) is the template.

**Anchor.** The gear is `manageBtnRef` in `PreviewPane`. The popover opens when `managerOpen` is set and receives `anchorEl={manageBtnRef.current}`. It portals to `document.body` (`createPortal`). `useLayoutEffect` measures the anchor, uses a 6px gap, prefers below the button, flips above when `a.bottom + gap + height` exceeds the window, and right-aligns with `left = anchor.right - 320` clamped to the viewport. `position: fixed` (`.bp-manager` in `BreakpointManagerPopover.css`). Hidden until `pos` is set.

**Dismiss.** `mousedown` on `document` calls `onClose` unless the target is inside the popover, inside the anchor, or `inOwnedPopup` (`src/style-panel/lib/popup-layer.ts`) — so a portalled child is not an outside press. `Escape` closes it. `installIframeDismissBridge` (`electron-renderer/ui/iframeDismissBridge.ts`), started from `useCanvasStoreEffects`, replays iframe `atom:click-node` / `atom:open-node` (and focus moving into an iframe) as a `mousedown` on the app `document.body`, so the same outside-press listener closes the popover when the press lands in the frame.

**Write.** The popover does not call IPC. List edits call `onChange`. `PreviewPane` passes `onBreakpointsChange`, and `EditorCanvas` wires that to `useCanvasStore.updateBreakpoints`, which validates and calls `ipc.breakpoints.write`. Engine actions (set base, pause, delete) are separate callbacks and are not the guides pattern. Breakpoint edits push an `UndoCommand`. Column guide edits do not; the popover-to-callback shape still applies, without `pushCommand`.

## Gap summary

**Already there**

- Host overlay layer inside `.frame-clip`: absolute divs, iframe coordinates, `pointer-events: none`, scaling with `.frame-sized`. Selection rings, hover rings, spacing bands, and the component-edit dim all use it.
- Interaction already suppresses selection and hover on that layer and lets the page take the pointer. A guide div with `pointer-events: none` stays visible and does not take the pointer, including while Interaction is on.
- Toolbar grid and the flex slot at the start of `.preview-toolbar-end`, immediately before the Interaction button.
- Gear popover: portal, anchor rect, flip, outside press, Escape, iframe dismiss bridge.
- Project JSON IPC: `requireRoot`, mkdir, `markSelfWrite`, pretty JSON, validate-before-write, leave a bad file untouched, renderer `Result`. `.atomcrafter/` is not gitignored. `markSelfWrite` also emits `page:maybe-changed`.

**Must be built**

- The guides overlay itself (columns and gutters from settings), in `.frame-clip` on the single frame and once per `.canvas-frame` in All. All has iframes and a pointer cover, and no overlay divs. Same settings on every frame. Do not paint them on the full-site `.preview-mode` iframe; that cover is a different document.
- The Guides button and settings popover in the slot before Interaction. No accelerator, no `UndoCommand`.
- `.atomcrafter/column-guides.json` read/write modelled on breakpoints, without seed-on-read. Absent file: hidden, 12 columns, gutter `24px`, colour `#22d3ee`, opacity `0.35`, follow `--site-columns` when that computed value is a positive integer. Write on the first change. A file that does not parse, or a field that is not valid, stays on disk; the canvas uses the default for the bad part until the next successful edit writes a valid file.
- A computed read of `--site-columns` from the preview (`getPropertyValue` on the document, accepted without a selected node). No store holds it. The colour probe and `css:variables` do not supply the count. Gutter, colour, and opacity stay manual.
