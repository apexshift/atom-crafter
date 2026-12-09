# Directory context

The editor window becomes `electron-renderer/`. The Electron main process becomes `electron-main/`. `frame/`, `shared/`, `engine/`, and `test/` stay. Inside the window, a file lives in `app`, `features`, `client`, `primitives`, `platform`, or `framework`. `framework` is the only directory where `useEffect` is allowed. It is not the design-system panel.

Each pull request merges to `main` before the next blocked request starts. The pull request body contains `Closes #<issue>` after these plan items are filed. That keyword is an exception to `docs/agents/issue-tracker.md` for this program only.

Every request checks these boxes before the pull request opens.

- [ ] `pnpm check` is green
- [ ] `/deslop` on the diff against `main`
- [ ] `/no-comments` on the diff against `main`
- [ ] `/unslop` on the pull request text and every `README.md` this request adds
- [ ] `/maintain-verification-skill` when a feature file or a path that skill names changes. Otherwise write N/A on the issue
- [ ] A `README.md` in each directory this request creates. It says what the directory owns and what it must not import
- [ ] Count checks whose paths still say `src/` or `electron/` are updated in the same pull request
- [ ] A source file leaves its old path only by `git mv`. `git diff -M --diff-filter=D` against `main` lists no `.ts` or `.tsx` file, except a file this issue named before the pull request opened
- [ ] A named deletion shows the same exports imported from the destination. `engine/` or another kept path. The old path has zero imports. Measured with a repo search, not by the directory looking empty
- [ ] `D16`, `D26`, and `D27` paste that search into the issue before the pull request opens

A request that changes a journey waits for the operator's review before merge. The perf box on every request is the same. The `useEffect` file count and the timer file count do not rise. Measure with `scripts/use-effect-ratchet.mjs` and `scripts/timer-ratchet.mjs` on trunk first.

## Landing order

| ID | Change | Waits for | Review before merge |
| --- | --- | --- | --- |
| D1 | Rename roots. Update `AGENTS.md` | trunk | yes, launch journeys |
| D2 | Legal-path check, allow `framework/` | D1 | no |
| D3 | Git panels, commands, `useGitStore`, `PublishModal.tsx` | D2 | yes, history |
| D4 | Feature scaffold | D3 | no |
| D5 | Four client stores | D3 | yes, editor still opens |
| D6 | App, platform, panel host | D5 | yes, editor chrome |
| D7 | Primitives, including `ListField.tsx` | D2 | yes, a primitive still renders |
| D8 | `electron-renderer/asset` into `features/assets` | D4 | yes, assets |
| D9 | Tours commands and `useTourStore` | D4, D5 | yes, tours |
| D10 | Code dock panel and `electron-renderer/code-dock` | D4 | yes, code dock |
| D11 | CMS, WordPress, data sources, `electron-renderer/schema` CMS files, `ContentView.tsx` | D4 | yes, cms and data sources |
| D12 | Variables panel and `manager-bodies/variables.tsx` | D4 | yes, variables |
| D13 | Design-system panel into `features/design-system` | D4 | yes, framework panel if the map has one, else the panel opens |
| D14 | `electron-renderer/class`, `electron-renderer/breakpoints`, breakpoint popover, `ColumnGuidesModal.tsx` into `features/style-panel` | D4 | yes, style |
| D15 | `electron-renderer/component-model`, `electron-renderer/property-editor`, `useInstanceProps.ts`, props CSS into `features/props` | D4, D5 | yes, settings |
| D16 | Page model cluster and the pure helpers it imports move to `engine/` | D5 | yes, edit a page |
| D17 | Canvas modules and `CanvasView.tsx`, `PreviewPane.tsx` into `app` | D5, D6 | yes, canvas still hits |
| D18 | `electron-renderer/repos` into `platform` | D6 | no |
| D19 | Shortcuts and `ShortcutsPanel.tsx` into `app` | D6 | yes, shortcuts |
| D20 | `electron-renderer/ide` into `features/ide` | D4 | yes, ide mode |
| D21 | Welcome and wizards into `app` | D6 | yes, welcome, start menu, open menu |
| D22 | Terminal into `features/terminal` | D4 | yes, terminal |
| D23 | `LayoutsPanel.tsx` and `manager-bodies/layouts.tsx` into `features/layouts` | D4 | yes, layouts |
| D24 | `PalettePanel.tsx` and `manager-bodies/components.tsx` into `features/components` | D4 | yes, components |
| D25 | Workspace files other than the store into `app` | D5, D6 | yes, editor chrome |
| D26 | Main capabilities and root files | D2 | yes, app still launches |
| D27 | Delete `electron-renderer/panels` | D3, D6, D10, D11, D12, D13, D14, D21, D22, D23, D24 | yes, manager rail |
| D28 | Exit. Allowlist empty | D7, D8, D9, D15, D16, D17, D18, D19, D20, D25, D26, D27 | yes, full skill |

D7 and D26 can branch from `main` once D2 has merged. Every other row waits for the rows in its waits column to be on `main`.

`test/`, `shared/`, `engine/` as it exists today, and `frame/` are not reorganized. D16 only adds the page-model cluster to `engine/`.

## D1. Rename the roots

- [ ] Depends on trunk
- [ ] Files: every path under `src/` and `electron/`, `AGENTS.md`, tsconfig, dependency rules, `exemptions.json`, verify skill paths, scanner scripts that hardcode `src/` or `electron/`
- [ ] Change: `src/` becomes `electron-renderer/`. `electron/` becomes `electron-main/`. Add a README to each new root
- [ ] Result: the path names the runtime
- [ ] Unit: `pnpm check`
- [ ] Live: `control-atomcrafter` launch, doctor, open, history journey. Pass means the History tab is selected and the heading is History
- [ ] Perf: useEffect file count and timer file count do not rise

## D2. Legal-path check

- [ ] Depends on D1
- [ ] Files: a new check wired into `pnpm lint`, `electron-renderer/framework/README.md`
- [ ] Change: a new file fails unless it is under `electron-renderer/{app,features,client,primitives,platform,framework}`, `electron-main/<capability>`, `frame/`, `shared/`, or `engine/`. The error names the folder. Existing extra directories are an allowlist that can only shrink
- [ ] Result: a file dropped in the old panels path fails
- [ ] Unit: a fixture path outside the list fails, and `electron-renderer/framework` passes
- [ ] Live: N/A. No user-facing surface
- [ ] Perf: the two counts do not rise

## D3. Git

- [ ] Depends on D2
- [ ] Files: `GitChip.tsx`, `GithubOpenDialog.tsx`, `HistoryPanel.tsx`, `MergeConflictModal.tsx`, `SwitchBranchModal.tsx`, `gitConflictModel.ts`, `history.tsx`, `PublishModal.tsx`, `gitActions.ts`, `branchSwitch.ts`, `branchName.ts`, `gitPublishWorkflow.ts`, `useGitSync.ts`, `useHistoryActions.ts`, `useGitStore.ts`, `branches.ts`
- [ ] Change: panels and commands to `electron-renderer/features/git`. `useGitStore` to `electron-renderer/client/git`. `branches.ts` to `electron-renderer/features/structure`. Delete the old git directory
- [ ] Result: one feature directory and one client slice
- [ ] Unit: `test/panels/history-panel.test.ts` and `test/panels/switch-branch-modal.test.tsx`
- [ ] Live: history journey. Pass means History is selected, Timeline is expanded, and Files, Branches, and Worktrees are collapsed
- [ ] Perf: the two counts do not rise

## D4. Feature scaffold

- [ ] Depends on D3
- [ ] Files: `scripts/new-feature.mjs` and a test
- [ ] Change: the command writes a legal feature directory and registers it from `app`
- [ ] Result: a hand-made panel outside `features/` fails D2
- [ ] Unit: the script's test
- [ ] Live: N/A
- [ ] Perf: the two counts do not rise

## D5. Client stores

- [ ] Depends on D3
- [ ] Files: `usePageStore.ts`, `useSelectionStore.ts`, `useWorkspaceStore.ts`, `useCanvasStore.ts`
- [ ] Change: one owner module each under `electron-renderer/client/`. Slice files do not import each other. The rest of those directories stay for later rows
- [ ] Result: session state has one owner directory
- [ ] Unit: `pnpm check` and the zustand owner rule
- [ ] Live: open the editor. Pass means the page tree and the canvas are present
- [ ] Perf: the two counts do not rise

## D6. App, platform, and the panel host

- [ ] Depends on D5
- [ ] Files: `App.tsx`, `main.tsx`, `base.css`, `styles.css`, `global.d.ts`, `electron-renderer/shell/**`, `electron-renderer/ipc/**`, `editorPanelContext.tsx`, `PanelBodyRegistry.ts`, `PanelBodyHost.tsx`, `loadManagerBodies.ts`, `loadInspectorBodies.ts`, `panelAdapters.ts`, `Panel.css`, `manager-views.css`
- [ ] Change: composer and host to `electron-renderer/app`. IPC client to `electron-renderer/platform`. Only `app` imports many features
- [ ] Result: the registry is not inside a panel directory
- [ ] Unit: `pnpm check`
- [ ] Live: open the editor. Pass means the manager rail and the style tab are present
- [ ] Perf: the two counts do not rise

## D7. Primitives

- [ ] Depends on D2. Independent of D3
- [ ] Files: `electron-renderer/ui/**`, `electron-renderer/icons/**`, `electron-renderer/tokens/**`, `ListField.tsx`
- [ ] Change: move to `electron-renderer/primitives`
- [ ] Result: visual pieces with no product knowledge share one directory
- [ ] Unit: `pnpm check`
- [ ] Live: open the editor. Pass means a button in the shell still renders
- [ ] Perf: the two counts do not rise

## D8. Assets

- [ ] Depends on D4
- [ ] Files: `electron-renderer/asset/**` except a file D16 takes because `pageModel.ts` imports it
- [ ] Change: join `electron-renderer/features/assets`
- [ ] Result: the old asset directory is gone or contains only a file named in D16
- [ ] Unit: asset tests that import the old path
- [ ] Live: assets journey
- [ ] Perf: the two counts do not rise

## D9. Tours

- [ ] Depends on D4 and D5
- [ ] Files: `electron-renderer/tours/**`
- [ ] Change: commands to `electron-renderer/features/tours`. `useTourStore` to `electron-renderer/client/tours`
- [ ] Result: the old tours directory is gone
- [ ] Unit: tours tests
- [ ] Live: tours journey
- [ ] Perf: the two counts do not rise

## D10. Code dock

- [ ] Depends on D4
- [ ] Files: `CodeDock.tsx`, `CodeDock.css`, `electron-renderer/code-dock/**`
- [ ] Change: join `electron-renderer/features/code`
- [ ] Result: the old code-dock directory is gone
- [ ] Unit: `pnpm check`
- [ ] Live: code-dock journey
- [ ] Perf: the two counts do not rise

## D11. CMS, WordPress, and data sources

- [ ] Depends on D4
- [ ] Files: CMS panels and sections, `ContentView.tsx`, `cmsPanelModel.ts`, `manager-bodies/cms.tsx`, `electron-renderer/schema/cmsSchema.ts`, `electron-renderer/schema/contentSchema.ts`, data-source panels, `dataSourcesModel.ts`, `manager-bodies/data-sources.tsx`, WordPress views, `wpEntryFields.ts`, `useWpFieldMappings.ts`, `manager-bodies` has no wordpress file
- [ ] Change: CMS files to `electron-renderer/features/cms`. WordPress files to `electron-renderer/features/wordpress`. Data sources to `electron-renderer/features/data-sources`
- [ ] Result: those panel files are gone from `panels/`
- [ ] Unit: `pnpm check`
- [ ] Live: cms journey and data-sources journey
- [ ] Perf: the two counts do not rise

## D12. Variables

- [ ] Depends on D4
- [ ] Files: `VariablesPanel.tsx`, `VariablesView.tsx`, `manager-bodies/variables.tsx`
- [ ] Change: join `electron-renderer/features/variables`
- [ ] Result: those files are gone from `panels/`
- [ ] Unit: `pnpm check`
- [ ] Live: variables journey
- [ ] Perf: the two counts do not rise

## D13. Design-system panel

- [ ] Depends on D4
- [ ] Files: `FrameworkPanel.tsx`, `FrameworkColorsTab.tsx`, `FrameworkPreferencesTab.tsx`, `FrameworkScaleEditor.tsx`, `FrameworkSpacingTab.tsx`, `FrameworkTypographyTab.tsx`, `manager-bodies/framework.tsx`
- [ ] Change: join `electron-renderer/features/design-system`. Do not put them in `electron-renderer/framework`
- [ ] Result: the hooks directory is unchanged
- [ ] Unit: `pnpm check`
- [ ] Live: open the design-system panel. Pass means its tabs render. The verify map has no framework feature file
- [ ] Perf: the two counts do not rise

## D14. Style leftovers

- [ ] Depends on D4
- [ ] Files: `electron-renderer/class/**` except a file D16 still imports, `electron-renderer/breakpoints/**`, `BreakpointManagerPopover.tsx`, `BreakpointManagerPopover.css`, `ColumnGuidesModal.tsx`
- [ ] Change: join `electron-renderer/features/style-panel`
- [ ] Result: the landed folder name stays `style-panel`
- [ ] Unit: `pnpm check`
- [ ] Live: style journey
- [ ] Perf: the two counts do not rise

## D15. Props leftovers

- [ ] Depends on D4 and D5
- [ ] Files: `electron-renderer/component-model/**` except a file D16 still imports, `electron-renderer/property-editor/**`, `selection/useInstanceProps.ts`, `PropsPanel.css`, `ComponentPropertiesPanel.css`, `inspector-bodies/settings.tsx`
- [ ] Change: join `electron-renderer/features/props`
- [ ] Result: settings still renders instance props
- [ ] Unit: props tests
- [ ] Live: settings journey
- [ ] Perf: the two counts do not rise

## D16. Page model cluster

This is the request that is not a rename. Measured on 9 Dec 2026, `pageModel.ts` imports drag, `component-model/slotAttr.ts`, `asset/astroAssets.ts`, `schema/elementSchemas.ts`, and `class/classAttr.ts`. `pageModelQueries.ts` imports `ui/RichContent.jsx`. `engine/` cannot import the renderer.

- [ ] Depends on D5
- [ ] Files: `pageModel.ts`, `node.ts`, `pageModelProduce.ts`, `pageModelQueries.ts`, `frontmatterMove.ts`, `jsCheck.ts`, `dataSuggest.ts`, `pageOrder.ts`, `history.ts`, `pageSave.ts`, `previewEdit.ts`, `unlinkComponent.ts`, plus the helper files those imports name. React hooks `usePageModel.ts`, `usePageFileActions.ts`, `usePageEditActions.ts`, `useUndoStack.ts`, `useUndoShortcuts.ts`, `useComponentDrilling.ts` go to `electron-renderer/features/pages`
- [ ] Change: cut the `ui/RichContent` import so the cluster does not import the renderer. Move the cluster and the pure helpers it still needs to `engine/`. Leave a helper in the renderer only when the file imports React, Electron, or Node, and name that file in the issue before the pull request
- [ ] Result: the old `page/` directory is gone. `usePageStore` is already in `client`
- [ ] Unit: page model tests
- [ ] Live: edit text on the canvas and save. Pass means the file on disk contains the edit
- [ ] Perf: the two counts do not rise

## D17. Canvas

- [ ] Depends on D5 and D6
- [ ] Files: `electron-renderer/canvas/**` except `useCanvasStore.ts`, `CanvasView.tsx`, `PreviewPane.tsx`, `PreviewPane.css`
- [ ] Change: join `electron-renderer/app`
- [ ] Result: the old canvas directory is gone
- [ ] Unit: canvas tests
- [ ] Live: click the canvas. Pass means the structure selection changes
- [ ] Perf: the two counts do not rise

## D18. Repos

- [ ] Depends on D6
- [ ] Files: `electron-renderer/repos/**`
- [ ] Change: join `electron-renderer/platform`
- [ ] Result: the old repos directory is gone
- [ ] Unit: `pnpm check`
- [ ] Live: N/A
- [ ] Perf: the two counts do not rise

## D19. Shortcuts

- [ ] Depends on D6
- [ ] Files: `electron-renderer/shortcuts/**`, `ShortcutsPanel.tsx`
- [ ] Change: join `electron-renderer/app`
- [ ] Result: the old shortcuts directory is gone
- [ ] Unit: shortcut tests
- [ ] Live: shortcuts journey
- [ ] Perf: the two counts do not rise

## D20. IDE

- [ ] Depends on D4
- [ ] Files: `electron-renderer/ide/**`
- [ ] Change: join `electron-renderer/features/ide`
- [ ] Result: the old ide directory is gone
- [ ] Unit: `pnpm check`
- [ ] Live: ide-mode journey
- [ ] Perf: the two counts do not rise

## D21. Welcome and wizards

- [ ] Depends on D6
- [ ] Files: `WelcomeScreen.tsx`, `WelcomeSplit.tsx`, `NewProjectWizard.tsx`, `StarterWizard.tsx`, `AtomDesignSystemWizard.tsx`, `CreateLog.tsx`, `astroMeta.ts`, `atomDesignSystemBundle.ts`, `designSystemGate.ts`
- [ ] Change: join `electron-renderer/app`
- [ ] Result: those files are gone from `panels/`
- [ ] Unit: `pnpm check`
- [ ] Live: welcome, start-menu, and open-menu journeys
- [ ] Perf: the two counts do not rise

## D22. Terminal

- [ ] Depends on D4
- [ ] Files: `TerminalDock.tsx`, `TerminalDock.css`, `TerminalPane.tsx`
- [ ] Change: join `electron-renderer/features/terminal`
- [ ] Result: those files are gone from `panels/`
- [ ] Unit: `pnpm check`
- [ ] Live: terminal journey
- [ ] Perf: the two counts do not rise

## D23. Layouts

- [ ] Depends on D4
- [ ] Files: `LayoutsPanel.tsx`, `manager-bodies/layouts.tsx`
- [ ] Change: join `electron-renderer/features/layouts`
- [ ] Result: those files are gone from `panels/`
- [ ] Unit: `pnpm check`
- [ ] Live: layouts journey
- [ ] Perf: the two counts do not rise

## D24. Components

- [ ] Depends on D4
- [ ] Files: `PalettePanel.tsx`, `manager-bodies/components.tsx`
- [ ] Change: join `electron-renderer/features/components`
- [ ] Result: those files are gone from `panels/`
- [ ] Unit: `pnpm check`
- [ ] Live: components journey
- [ ] Perf: the two counts do not rise

## D25. Workspace chrome

- [ ] Depends on D5 and D6
- [ ] Files: `WorkspaceOverlays.tsx`, `useCodeWindow.ts`
- [ ] Change: join `electron-renderer/app`. The store is already in `client`
- [ ] Result: the old workspace directory is gone
- [ ] Unit: `pnpm check`
- [ ] Live: open the editor. Pass means the code window control still exists
- [ ] Perf: the two counts do not rise

## D26. Main capabilities

- [ ] Depends on D2. Independent of D3
- [ ] Files: `electron-main/app`, `assets`, `content`, `design-system`, `formats`, `fs`, `git`, `parse`, `preview`, `project`, `properties`, `style`, `wp`, plus root files `preload.ts`, `atomCrafter.ts`, `ipcHandle.ts`, `ipcParse.ts`, `ipcRequests.ts`, `mainRequests.ts`, `settings.ts`, `recents.ts`
- [ ] Change: `fs` plus the project writer become `electron-main/documents`, the only file writer. `settings.ts` and `recents.ts` stay single writers under `electron-main/settings` or `electron-main/app`, and the issue names which before the pull request. `preload.ts` stays the one file that may import `frame/`. IPC modules stay at the `electron-main` boundary. Each remaining directory gets a README or is deleted because `engine/` already owns the code. Name any deletion in the issue before the pull request
- [ ] Result: every main child is a capability or is gone on purpose
- [ ] Unit: `pnpm check` and the fs-write check
- [ ] Live: launch and open. Pass means the editor opens a project
- [ ] Perf: the two counts do not rise

## D27. Delete panels

- [ ] Depends on D3, D6, D10, D11, D12, D13, D14, D21, D22, D23, D24
- [ ] Files: `electron-renderer/panels`
- [ ] Change: the directory does not exist
- [ ] Result: no panel host and no panel view remain there
- [ ] Unit: the legal-path allowlist no longer contains `panels`
- [ ] Live: open the manager rail. Pass means Structure, Pages, and History are still tabs
- [ ] Perf: the two counts do not rise

## D28. Exit

- [ ] Depends on D7, D8, D9, D15, D16, D17, D18, D19, D20, D25, D26, D27
- [ ] Files: none, unless the allowlist is not empty
- [ ] Change: confirm the allowlist from D2 is empty and `src/` and `electron/` do not exist
- [ ] Result: a new file outside the legal paths fails
- [ ] Unit: `pnpm check`
- [ ] Live: `/maintain-verification-skill` reports clean
- [ ] Perf: the two counts do not rise against trunk from before D1

## Unproven

D16 is unproven until the `ui/RichContent` import is cut and the helper files are listed. The live predicate is a saved canvas edit. No other row depends on a destination that the import graph has not already constrained.
