# C3 host handler audit

**Ticket:** [C3 host handler audit](https://github.com/apexshift/atom-crafter/issues/73) (map [Reach ≥95% on architecture-review candidates](https://github.com/apexshift/atom-crafter/issues/69))  
**Audited commit:** `b12180b0cc850e25e6c8155bf50a11132389b433` (`main` at branch creation)  
**Primary sources:** `electron/main.js`; capability `register*` modules under `electron/`; host/capability locks from [Spec for the main-process split](https://github.com/apexshift/atom-crafter/issues/22) and [Host interface](https://github.com/apexshift/atom-crafter/issues/26).

## Question

Does every `ipcMain.handle` still registered in `electron/main.js` qualify as a host concern under the locked C3 verify-only bar (window/menu, native edit, settings, recents/thumbs, project dialogs/close/pending/identity, asset protocol, auto-update, `selection:copy`, `shell:openExternal`)?

## Answer

**Yes.** Every `ipcMain.handle` still bound in `electron/main.js` is a host concern under that bar. **No true capability straggler** was found; no target capability module is named for a move.

Capability IPC lives in the `register*` modules (`registerTerminal`, `registerWatch`, `registerGit`, `registerPages`, `registerAssets`, `registerStyles`, `registerContent`, `registerProject`, `registerDev`), which `main.js` only invokes at app-ready — it does not re-bind those channels.

## Bar (locked)

From map #69 standing preference for C3: verify-only host audit; move only true capability stragglers if found; do not invent new extractions. Recents/thumbs/dialogs stay host unless the audit proves otherwise.

From [Host interface](https://github.com/apexshift/atom-crafter/issues/26): host owns window/menu, native edit, auto-update, settings, recents, identity/pending/relaunch, folder-picker dialogs, asset protocol (`atomcrafter-asset`), and `selection:copy`. Capabilities must not bind menu, auto-update, settings, recents, or the asset scheme.

C3 bar additionally names `shell:openExternal` as host (also asserted off Git in `test/git.test.ts`).

## Every `ipcMain.handle` in `electron/main.js`

| Channel | Lines | Verdict | Host bar bucket |
| --- | ---: | --- | --- |
| `project:pending` | 315–340 | **host** | project pending / identity |
| `native:copy` | 344–347 | **host** | native edit |
| `native:paste` | 348–351 | **host** | native edit |
| `native:undo` | 355–358 | **host** | native edit |
| `native:redo` | 359–362 | **host** | native edit |
| `project:close` | 393–406 | **host** | project close / identity (`cleanupAll` then clear `openProjectRoot`, reload) |
| `settings:get` | 763 | **host** | settings |
| `recents:list` | 788–813 | **host** | recents / thumbs |
| `recents:add` | 822–834 | **host** | recents + identity write (`setProjectRoot`) |
| `recents:remove` | 836–841 | **host** | recents / thumbs |
| `recents:refreshThumb` | 961–971 | **host** | recents / thumbs |
| `project:openDialog` | 977–988 | **host** | project dialogs |
| `project:newDialog` | 990–1002 | **host** | project dialogs |
| `project:parentDialog` | 1006–1013 | **host** | project dialogs |
| `selection:copy` | 1050–1055 | **host** | `selection:copy` (clipboard + `astroParser.locateSelection`; must not go through Pages — #26) |
| `shell:openExternal` | 1057–1060 | **host** | `shell:openExternal` |

**Count:** 16 handles. **Stragglers:** 0.

## Non-handle host surfaces named by the bar

These are host concerns on the C3 bar but are **not** `ipcMain.handle` registrations (out of the handle table above; listed so the bar is fully checked):

| Surface | Location | Notes |
| --- | --- | --- |
| Asset protocol (`atomcrafter-asset`) | `protocol.registerSchemesAsPrivileged` 88–93; `registerAssetProtocol` 95–113; called at ready 368 | Host-owned; [Assets capability interface](https://github.com/apexshift/atom-crafter/issues/32) rejects folding it into Assets |
| Auto-update | `registerAutoUpdaterEvents` / checks ~540–668; started at ready 371 | Host session concern; no capability owns updater |
| Window / menu | `createWindow`, `buildMenu`, and related helpers elsewhere in `main.js` | Host session; no `ipcMain.handle` for the surfaces themselves |

## Capability registration (contrast)

At app-ready (`electron/main.js` 374–382) the host only calls:

- `registerTerminal` → `electron/terminal.js`
- `registerWatch` → `electron/watch.js`
- `registerGit` → `electron/git.js`
- `registerPages` → `electron/pages.js`
- `registerAssets` → `electron/assets.js`
- `registerStyles` → `electron/styles.js`
- `registerContent` → `electron/content.js`
- `registerProject` → `electron/project.js`
- `registerDev` → `electron/dev.js`

Those modules bind their own `ipcMain.handle` channels. None of the 16 host handles above belong in those modules under the locked cut.

## Implication for C3

No handler move is required to reach the C3 verify-only bar. Map fog item “Any C3 straggler moves (depends on host audit research)” resolves to **none**.
