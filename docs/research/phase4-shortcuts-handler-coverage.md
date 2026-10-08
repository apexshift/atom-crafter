# Phase 4: SHORTCUTS handler coverage for CommandRegistry invoke wiring

Research for [#508](https://github.com/apexshift/atom-crafter/issues/508), part of map [#504](https://github.com/apexshift/atom-crafter/issues/504). Findings only; no decisions. Repo claims cite files at commit `7409752` (`origin/main` tip when this branch was cut).

## Question

Which entries in `SHORTCUTS` (`shared/shortcuts/registry.ts`) already have a clear invokable handler path the CommandRegistry can call, and which are menu-only, missing, or entangled in App.tsx?

## Glossary (map #504)

- **Command** = shortcut-registry unit (`CONTEXT.md`).
- **CommandRegistry** = thin id → invoke wiring over `SHORTCUTS` for the palette — not a registry of UndoCommands.

## Method

For each of the 47 `SHORTCUTS` ids: locate keydown (`matchEvent`) and/or `ipc.menu.on` / Electron menu click paths; classify palette readiness.

**Readiness classes**

| Class | Meaning |
| --- | --- |
| **ready-to-wire** | Invoke is a stable one-liner against an existing store/API (no App.tsx closure required). |
| **needs-extraction** | Handler exists but is closed over App/PreviewPane/hook local state or refs; extract before CommandRegistry can own it. |
| **menu-relay** | Accelerator is consumed by the native menu; renderer hears `ipc.menu.on` only (may also need extraction). |
| **main-only** | Click runs in Electron main (relaunch / reload / open URL); no renderer invoke today. |
| **not-palette** | Reserved; none of the 47 are purely non-actions. Escape-scoped and “open another palette” commands remain named, invokable actions. |

No SHORTCUTS id is **missing** a handler path entirely.

## Primary sources

- `shared/shortcuts/registry.ts` — command list, keys, categories, scopes
- `electron/menuTemplate.ts` — menu accelerators + `send('menu:<id>')` / main handlers
- `shared/ipcContracts.ts` — `MenuChannel` union
- `src/App.tsx` — dock, shortcuts, preview, project menu, insert/canvas relay listeners
- `src/page/useUndoShortcuts.ts` — editing/structure keydown + menu undo/copy/paste/copySelection
- `src/ui/Panel.tsx` (`Panel.Rail`) — left/right rail tab toggles via `matchEvent` → `toggleView`
- `src/ui/manager-views/*`, `src/ui/inspectorGroups.ts` — `commandId` ↔ view id
- `src/panels/PreviewPane.tsx` — breakpoint keydown → `selectDevice`
- `src/tours/useTourSync.ts` — `showTours` keydown + menu
- `src/ui/InsertSearch.tsx`, `src/drag/insertRank.ts` — fuzzy UI / ranking API
- `src/panels/ShortcutsPanel.tsx`, `src/shortcuts/shortcutRows.ts` — filter (not rank) UI
- `test/registry-validation.test.ts` — fixture id `commandPalette` + `CmdOrCtrl+K`

---

## 1. Command id → handler location → palette readiness

| id | Keys (primary) | Handler location | Delivery | Readiness |
| --- | --- | --- | --- | --- |
| `openProject` | `CmdOrCtrl+O` | `App.tsx` `ipc.menu.on('openProject')` → `ipc.project.openDialog` + `loadProject` / `leaveProject` | menu-relay | needs-extraction (logic is already thin; lift beside page store) |
| `closeProject` | `Shift+CmdOrCtrl+W` | `App.tsx` `ipc.menu.on('closeProject')` → `leaveProject(null)` | menu-relay | **ready-to-wire** via `usePageStore.getState().leaveProject(null)` once project-open guard is decided |
| `gitCommit` | `CmdOrCtrl+Shift+G` | `App.tsx` matchEvent → `bumpCommitRequest()` | keydown | **ready-to-wire** via `useGitStore.getState().bumpCommitRequest()` |
| `undo` | `CmdOrCtrl+Z` | `useUndoShortcuts` `ipc.menu.on('undo')` → text-field? `ipc.native.undo` : `undo()` | menu-relay | needs-extraction (focus routing) |
| `redo` | `Shift+CmdOrCtrl+Z` (+ `CmdOrCtrl+Y`) | Menu path in `useUndoShortcuts`; **⌘Y only** also matchEvent keydown | menu-relay + keydown (Y) | needs-extraction (focus routing) |
| `copy` | `CmdOrCtrl+C` | `useUndoShortcuts` `ipc.menu.on('copy')` → native vs `copyNode` | menu-relay | needs-extraction |
| `paste` | `CmdOrCtrl+V` | `useUndoShortcuts` `ipc.menu.on('paste')` → native vs `pasteNode` | menu-relay | needs-extraction |
| `copySelection` | `Shift+CmdOrCtrl+C` | `useUndoShortcuts` `ipc.menu.on('copySelection')` → `flushSave` + `ipc.src.copySelection` | menu-relay | needs-extraction |
| `insert` | `CmdOrCtrl+E` (+ `CmdOrCtrl+F`) | `useUndoShortcuts` matchEvent → `setInsertOpen(true)`; also menu + canvas `avb:keydown` relay in `App.tsx` | keydown + menu-relay | needs-extraction (`setInsertOpen` is App local state) |
| `makeComponent` | `CmdOrCtrl+Shift+A` | `useUndoShortcuts` → `requestConvertRef.current()` | keydown | needs-extraction (ref callback) |
| `unlinkComponent` | `CmdOrCtrl+Shift+U` | `useUndoShortcuts` → `unlinkNodeRef` | keydown | needs-extraction |
| `editCodeForSelection` | `Enter` | `useUndoShortcuts` → `openCodeDockRef.current?.()` | keydown | needs-extraction |
| `deleteElement` | `Delete` / `Backspace` | `useUndoShortcuts` → `removeNode` | keydown | needs-extraction (applicability on selection/editable) |
| `duplicateElement` | `CmdOrCtrl+D` | `useUndoShortcuts` → `duplicateNode` | keydown | needs-extraction |
| `backOutOfComponent` | `Escape` | `App.tsx` matchEvent → `closeComponent()` | keydown | needs-extraction |
| `toggleTerminal` | `CmdOrCtrl+J` (+ `Ctrl+\``) | `App.tsx` matchEvent → `setTermOpen` / closes code dock | keydown | needs-extraction (App `useState`, not workspace store) |
| `toggleCodeDock` | `CmdOrCtrl+Shift+J` | `App.tsx` matchEvent → `setCodeOpen` / closes terminal | keydown | needs-extraction |
| `toggleCodeFullscreen` | `CmdOrCtrl+Shift+Enter` | `App.tsx` matchEvent → `setCodeFullscreen` | keydown | needs-extraction |
| `exitCodeFullscreen` | `Escape` | `App.tsx` capture listener → `setCodeFullscreen(false)` | keydown | needs-extraction |
| `showStylePanel` | `S` | `Panel.Rail` matchEvent → `toggleView('inspector', 'style')` | keydown | **ready-to-wire** |
| `showSettingsPanel` | `D` | `Panel.Rail` → `toggleView('inspector', 'settings')` | keydown | **ready-to-wire** |
| `showPropsPanel` | `A` | `Panel.Rail` → `toggleView('inspector', 'props')` | keydown | **ready-to-wire** (applicability: props tab may be absent) |
| `focusClassField` | `CmdOrCtrl+Enter` | `useUndoShortcuts` → `setView('inspector','settings')` + `setClassFocus` | keydown | needs-extraction (class-focus bump is App-local) |
| `togglePagesPanel` | `P` | `Panel.Rail` → `toggleView('manager', 'pages')` | keydown | **ready-to-wire** |
| `toggleNavigatorPanel` | `Z` | `Panel.Rail` → `toggleView('manager', 'navigator')` | keydown | **ready-to-wire** |
| `togglePropSchemaPanel` | `K` | `Panel.Rail` → `toggleView('manager', 'prop-schema')` | keydown | **ready-to-wire** |
| `toggleLayoutsPanel` | `Shift+L` | `Panel.Rail` → `toggleView('manager', 'layouts')` | keydown | **ready-to-wire** |
| `toggleComponentsPanel` | `Shift+A` | `Panel.Rail` → `toggleView('manager', 'components')` | keydown | **ready-to-wire** |
| `toggleAssetsPanel` | `J` | `Panel.Rail` → `toggleView('manager', 'assets')` | keydown | **ready-to-wire** |
| `toggleCmsPanel` | `Alt+C` | `Panel.Rail` → `toggleView('manager', 'cms')` | keydown | **ready-to-wire** |
| `toggleVariablesPanel` | `Alt+V` | `Panel.Rail` → `toggleView('manager', 'variables')` | keydown | **ready-to-wire** |
| `toggleFrameworkPanel` | `Alt+F` | `Panel.Rail` → `toggleView('manager', 'framework')` | keydown | **ready-to-wire** |
| `toggleHistoryPanel` | `Alt+H` | `Panel.Rail` → `toggleView('manager', 'history')` | keydown | **ready-to-wire** |
| `showDesktopBreakpoint` | `1` | `PreviewPane` matchEvent → `selectDevice('desktop')` | keydown | needs-extraction (device state owned by PreviewPane / parent props) |
| `showTabletBreakpoint` | `2` | `PreviewPane` → `selectDevice('tablet')` | keydown | needs-extraction |
| `showMobileLandscapeBreakpoint` | `3` | `PreviewPane` → `selectDevice('mobile-landscape')` | keydown | needs-extraction |
| `showMobilePortraitBreakpoint` | `4` | `PreviewPane` → `selectDevice('mobile-portrait')` | keydown | needs-extraction |
| `showAllBreakpoints` | `0` | `PreviewPane` → `selectDevice('canvas')` | keydown | needs-extraction |
| `enterPreview` | `CmdOrCtrl+Shift+V` | `App.tsx` matchEvent → `enterPreview()` | keydown | needs-extraction |
| `openInBrowser` | `CmdOrCtrl+Shift+B` | `App.tsx` → `ipc.shell.openExternal(liveUrlRef.current)` | keydown | needs-extraction (needs live URL) |
| `reloadPreview` | `Alt+R` | `App.tsx` → `setRefreshKey` | keydown | needs-extraction |
| `exitPreview` | `Escape` | `App.tsx` → `exitPreview` / `exitCommitPreview` | keydown | needs-extraction |
| `showShortcuts` | `CmdOrCtrl+/` | `App.tsx` matchEvent + `ipc.menu.on('showShortcuts')` → `setShortcutsOpen` | keydown + menu-relay | needs-extraction (App local state; modal applicability) |
| `showTours` | `Shift+CmdOrCtrl+T` | `useTourSync` matchEvent + menu → `openTours` / `closeTours` | keydown + menu-relay | **ready-to-wire** via `useTourStore` (keep modal applicability) |
| `reloadAllCode` | `CmdOrCtrl+R` | `menuTemplate` → `handlers.onRelaunch` (main) | main-only / menu | main-only (`devOnly`) |
| `reloadWindow` | `Shift+CmdOrCtrl+R` | `menuTemplate` → `handlers.onReload` (main) | main-only / menu | main-only (`devOnly`) |
| `openCatalogue` | `Shift+CmdOrCtrl+K` | `menuTemplate` → `handlers.onOpenCatalogue` (main) | main-only / menu | main-only (`devOnly`) |

### Menu channel coverage

`MenuChannel` (`shared/ipcContracts.ts`): `sound` | `openProject` | `closeProject` | `undo` | `redo` | `copy` | `paste` | `copySelection` | `insert` | `showShortcuts` | `showTours`.

Menu template also wires `reloadAllCode` / `reloadWindow` / `openCatalogue` without going through `MenuChannel` (direct main `handlers`).

### Delivery summary

| Delivery | Count (approx.) | Notes |
| --- | ---: | --- |
| Renderer keydown via `matchEvent` | majority | Split across App, `useUndoShortcuts`, `Panel.Rail`, `PreviewPane`, `useTourSync` |
| Menu-relay only (no matchEvent case for that id) | `openProject`, `closeProject`, `undo`, `copy`, `paste`, `copySelection` | Accelerators eaten by native menu before DOM |
| Both keydown + menu | `insert`, `redo` (Y vs menu), `showShortcuts`, `showTours` | |
| Main-only | 3 `devOnly` | No renderer invoke |

---

## 2. Recommended first-wave ids for CommandRegistry invoke map

Ship a thin `id → () => void` map first for commands whose invoke already exists as a store call (or trivial page-store call). This avoids recreating App.tsx god-registration for the palette beachhead.

### Wave 1 — ready now (~15)

| id | Suggested invoke |
| --- | --- |
| `togglePagesPanel` | `useWorkspaceStore.getState().toggleView('manager', 'pages')` |
| `toggleNavigatorPanel` | `…('manager', 'navigator')` |
| `togglePropSchemaPanel` | `…('manager', 'prop-schema')` (`PROP_SCHEMA_TAB`) |
| `toggleLayoutsPanel` | `…('manager', 'layouts')` |
| `toggleComponentsPanel` | `…('manager', 'components')` |
| `toggleAssetsPanel` | `…('manager', 'assets')` |
| `toggleCmsPanel` | `…('manager', 'cms')` |
| `toggleVariablesPanel` | `…('manager', 'variables')` |
| `toggleFrameworkPanel` | `…('manager', 'framework')` |
| `toggleHistoryPanel` | `…('manager', 'history')` |
| `showStylePanel` | `toggleView('inspector', 'style')` |
| `showSettingsPanel` | `toggleView('inspector', 'settings')` |
| `showPropsPanel` | `toggleView('inspector', 'props')` |
| `showTours` | toggle via `useTourStore` open/close (+ modal applicability) |
| `gitCommit` | `useGitStore.getState().bumpCommitRequest()` |

Optional same-wave adds if desired: `closeProject` → `leaveProject(null)`.

### Wave 2 — small lifts, then wire

- **Docks / shortcuts panel / insert open**: move `termOpen`, `codeOpen`, `codeFullscreen`, `shortcutsOpen`, `insertOpen` onto `useWorkspaceStore` (or a dedicated dock store); then register toggles.
- **Preview suite**: extract `enterPreview` / `exitPreview` / reload / open-in-browser beside workspace preview fields (`inPreview` already on the store).
- **`openProject`**: share the menu handler body as a named function used by menu + palette.

### Wave 3 — editing / structure / breakpoints

- Factor invoke bodies out of `useUndoShortcuts` (undo/redo/copy/paste/copySelection/insert/make/unlink/delete/duplicate/editCode/focusClass) so keydown, menu, and CommandRegistry share one function per id.
- Lift breakpoint device selection out of `PreviewPane` (or expose a canvas/device store action) for the five `show*Breakpoint` / `showAllBreakpoints` ids.
- `backOutOfComponent`, `focusClassField`: need `closeComponent` / class-focus seams.

### Defer / DEV-only

- `reloadAllCode`, `reloadWindow`, `openCatalogue`: main-process; palette can call them later via a dedicated IPC “run menu command” if DEV palette is wanted — not required for the ⌘K beachhead.

**Palette list source:** read labels/descriptions/categories from `SHORTCUTS` / `BY_ID`; invoke map is intentionally thinner than the full registry (map #504).

---

## 3. Binding collision note for `CmdOrCtrl+K`

**Fact:** no live `SHORTCUTS` entry uses `CmdOrCtrl+K` today.

| Existing K-related binding | id | Collision with `CmdOrCtrl+K`? |
| --- | --- | --- |
| bare `K` | `togglePropSchemaPanel` | **No** — different accelerator (no modifiers) |
| `Shift+CmdOrCtrl+K` | `openCatalogue` (`devOnly`) | **No** — Shift required |
| `CmdOrCtrl+K` | *(none)* | Free for a future `commandPalette` (or equivalent) entry |

**Validation foreshadowing:** `test/registry-validation.test.ts` already uses fixture id `commandPalette` with `keys: ['CmdOrCtrl+K']` in collision cases (expanding against `Ctrl+K` / `Cmd+K` platform pairs). That is test-only; it is not registered in `SHORTCUTS`.

**Implication for Phase 4:** adding `commandPalette` → `['CmdOrCtrl+K']` does **not** collide with bare `K` (Component Props) or with `Shift+CmdOrCtrl+K` (catalogue). It **would** collide with any future unscoped/`intersecting-scope` claim on `CmdOrCtrl+K`, `Cmd+K`, or `Ctrl+K` (e.g. a terminal clear binding) — the validation suite already encodes that rule.

`ShortcutsPanel` / matcher treat commands by accelerator identity, not by letter alone; bare `K` and `CmdOrCtrl+K` are distinct combinations.

---

## 4. InsertSearch API notes (reuse for CommandPalette)

### What to reuse

| Piece | Path | Reuse for palette? |
| --- | --- | --- |
| **`rankInsertItems`** | `src/drag/insertRank.ts` | **Yes** — generic over `RankableItem`; word tokens; trailing space = finished word; multi-word AND; category bias via `cat` |
| **`RankableItem`** | same | Map commands as `{ label, search: description (+ id/keys), cat: category, … }` |
| **InsertSearch UI** | `src/ui/InsertSearch.tsx` | **Pattern only** — overlay, autofocus input, highlight, ArrowUp/Down, Enter, Escape, click-outside; tabs are insert-domain-specific |
| **`filterShortcuts`** | `src/shortcuts/shortcutRows.ts` | Weaker fit — substring filter, **no ranking**, preserves registry order; fine for ShortcutsPanel, not for ⌘K fuzzy |

### InsertSearch surface (not a library)

Exported API today:

- Props: `components?`, `allowSlot?`, `onInsert(item)`, `onClose()`
- Types: `InsertSearchComponent`, `InsertSearchItem` (`type`, `label`, `cat`, `icon`, …)
- Behaviour: builds insert-domain list (project components, Astro assets, HTML tags, Loop/Condition/…); ranks with `rankInsertItems(...).slice(0, 60)`; hard-coded `TABS` (`all` / `components` / `elements` / `other`)

There is **no** exported hook or headless fuzzy controller. CommandPalette should either:

1. Call `rankInsertItems` directly with command-shaped items and a new palette shell, or  
2. Extract a shared headless “fuzzy list + keyboard nav” later — out of scope for this research.

### Ranking behaviour worth preserving

From `insertRank.ts` comments and implementation:

- Query is **not** trimmed on the way in; trailing space finishes the last token.
- Every token must land (AND), not OR.
- Prefer name/label/`search` over folder/`sub` (higher `base` penalty for folder hits).
- Optional `cat` ordering (`components` < `elements` < `other`); for commands, map `Shortcut.category` → `cat` or supply a palette-specific order (e.g. flat / by `CATEGORIES`).

### ShortcutsPanel contrast

`ShortcutsPanel` filters `SHORTCUTS` with `filterShortcuts` (label, description, accelerator tokens) and groups by `CATEGORIES`. Useful as a **display** precedent for grouping; not as the ⌘K matcher.

---

## 5. Entanglement map (where invoke lives today)

```
SHORTCUTS (shared/shortcuts/registry.ts)
    │
    ├─ Electron menuTemplate ──send menu:<id>──► App / useUndoShortcuts / useTourSync
    │                         ──main handlers──► relaunch / reload / catalogue (devOnly)
    │
    ├─ matchEvent listeners
    │     ├─ App.tsx          docks, shortcuts, preview, gitCommit, Escape exits, insert menu+relay
    │     ├─ useUndoShortcuts editing/structure (+ menu undo/copy/paste/copySelection)
    │     ├─ Panel.Rail       manager + inspector tab toggles  ← store-ready
    │     ├─ PreviewPane      breakpoint devices
    │     └─ useTourSync      showTours                         ← store-ready
    │
    └─ (future) CommandRegistry id→invoke  +  CommandPalette (⌘K) using rankInsertItems
```

Map #504 open fog: *“How CommandRegistry invoke handlers are wired without recreating App.tsx god-registration”* — Wave 1 above answers with store-backed ids; Waves 2–3 are the extraction plan for the rest.

---

## Not verified

- No CommandRegistry or CommandPalette module exists on this commit; wiring recommendations are structural, not implemented.
- Applicability rules inside handlers (editable page, selection, CMS open, modal) were read from code paths but not runtime-exercised.
- Whether `toggleView` vs `setView` is the right palette semantics (toggle collapse vs force-open) is a product decision — current keyboard path uses `toggleView` for rails.
