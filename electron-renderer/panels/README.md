# electron-renderer/panels

The editor's dockable panels: the left rail (Pages, Palette, Layouts, Structure,
Assets, CMS, Variables, Framework), the canvas/preview area, the bottom dock
(Terminal, code editor), the right-hand instance-props panel, and the
top-of-window git chip — plus the modals a few of those open. Almost every
top-level piece of chrome App.tsx arranges on screen lives here as one
component per file.

What's deliberately *not* here:
- `electron-renderer/primitives/ui` holds generic, reusable controls (dropdowns, popovers, code editor
  wrappers) with no editor-domain knowledge. Panels are built out of those.
- `electron-renderer/features/style-panel` is the dedicated CSS/design-token editing UI.
  `StylePanel.tsx` and the style inspector body `style.tsx` live there.
  `VariablesView.tsx` stays in this folder and wires app state into that feature
  through `electron-renderer/features/style-panel/lib/host.ts`.
- `electron-renderer/features/pages` holds `PagesPanel.tsx`, the page tree from a `project:scan`, plus folders, injected routes, and page CRUD. The Pages manager body is `pages.tsx` in that folder.
- `electron-renderer/features/structure` holds `StructurePanel.tsx` and the Structure manager body `structure.tsx`. The panel draws the open page's node tree, including expand, collapse, drag-reparent, visibility, lock, and the context menu. It reads `EditorPageState` and `Node` from `electron-renderer/page`.
- `electron-renderer/features/assets` holds `AssetsPanel.tsx` and the Assets manager body `assets.tsx`. The panel browses the project's asset roots, with upload, thumbnailing, and asset-pick mode.
- `electron-renderer/features/tours` holds `ToursPanel.tsx` and the Tours manager body `tours.tsx`. The panel lists the tour catalog, starts a tour, and resets completion from the panel footer.
- `electron-renderer/features/props` holds the instance-props panel and the prop-schema editor. The props inspector body is `props.tsx` and the Prop Schema manager body is `prop-schema.tsx`. The Components manager body stays in `manager-bodies/components.tsx`.
- `electron-renderer/code-dock` holds the accordion/pane-routing logic `CodeDock.tsx` is a
  view over — the state machine lives there, not in the panel component.

State ownership: panels are almost entirely presentational/controlled. App.tsx
owns compositor-local session and a handful of actions, provided through
`editorPanelContext`. Bodies read stores or that context. Panels hold only their
own UI-local state (open/closed sections, drafts, popup position). `ipc` (from
`../platform`) is called directly from many panels for read-mostly or panel-scoped
data (git status, CSS variable scans, asset listings) rather than being proxied
through App — so not all data flow goes through the top-level state tree.

## Body registry (#700)

Manager rail registration stays in `electron-renderer/primitives/ui/manager-views/` (id, group, priority,
command, icon, visibility). Body registration lives in `electron-renderer/app`, keyed by the same id:

- [PanelBodyRegistry.ts](../app/PanelBodyRegistry.ts) — register by view id; listing
  follows rail order and skips unknown ids.
- [manager-bodies/](./manager-bodies) — one file per Manager tab; each registers
  `{ id, render }`. The Pages body is `electron-renderer/features/pages/pages.tsx`. The Structure body is `electron-renderer/features/structure/structure.tsx`. The Assets body is `electron-renderer/features/assets/assets.tsx`. The Tours body is `electron-renderer/features/tours/tours.tsx`. The Prop Schema body is `electron-renderer/features/props/prop-schema.tsx`. The Components body stays in this folder.
- [inspector-bodies/](./inspector-bodies) — settings. The style body is `electron-renderer/features/style-panel/style.tsx`. The props body is `electron-renderer/features/props/props.tsx`. Settings stays here and renders `InstancePropsBody` from the props feature.
- [PanelBodyHost.tsx](../app/PanelBodyHost.tsx) — maps rail order to `Panel.View`
  bodies (`hidden` when inactive so scroll survives). App does not list views.

Adding a Manager tab: create `electron-renderer/primitives/ui/manager-views/foo.ts` plus
`electron-renderer/panels/manager-bodies/foo.tsx`. Do not edit the compositor.

## Left rail / Structure

- [PalettePanel.tsx](./PalettePanel.tsx) — draggable list of the project's components, with a hover preview rendered at a fixed viewport and scaled down.
- [LayoutsPanel.tsx](./LayoutsPanel.tsx) — same drag-to-insert idea as PalettePanel, scoped to `src/layouts`.
- [CmsPanel.tsx](./CmsPanel.tsx) / [CmsView.tsx](./CmsView.tsx) — content-collection browser and the generic-JSON-shaped item editor (schema inferred from the data itself). CmsPanel's grouping and WordPress-row logic is pure, in [cmsPanelModel.ts](./cmsPanelModel.ts); its two non-folder groups are [CmsContentSection.tsx](./CmsContentSection.tsx) and [CmsWordPressSection.tsx](./CmsWordPressSection.tsx).
- [WpCollectionView.tsx](./WpCollectionView.tsx) — center-frame view of one WordPress collection, Browse and Fields tabs. Browse detail is [WpEntryDetail.tsx](./WpEntryDetail.tsx); the Fields tab is [WpFieldsTab.tsx](./WpFieldsTab.tsx), with its state in [useWpFieldMappings.ts](./useWpFieldMappings.ts) (called by the view, so unsaved mappings survive tab switches); which entry fields show or can be mapped is [wpEntryFields.ts](./wpEntryFields.ts).
- [DataSourcesPanel.tsx](./DataSourcesPanel.tsx) — WordPress data sources: the source cards and URL editing. The add-source flow is [DataSourceSetup.tsx](./DataSourceSetup.tsx) and the per-source content-type manager is [DataSourceTypeManager.tsx](./DataSourceTypeManager.tsx); each exports a hook the panel calls so its state survives the Loading view every refresh swaps in. Shared error kinds and URL check: [dataSourcesModel.ts](./dataSourcesModel.ts).
- [ContentView.tsx](./ContentView.tsx) — the schema-driven collection entry editor; the difference from CmsView is that here the shape comes from the project's actual content config (`schema/contentSchema.js`), so required/bounded/typed fields are enforced before save. Only writes the fields that changed — see the file's own header comment for why that matters.
- [VariablesPanel.tsx](./VariablesPanel.tsx) — left-rail list of stylesheets and the CSS custom-property groups each declares.
- [VariablesView.tsx](./VariablesView.tsx) — the detail view for a selected group: the modes/matrix table of variable values. Largest file in the directory; pulls in style-panel color/easing components directly.
- [FrameworkPanel.tsx](./FrameworkPanel.tsx) — shell (tabs + load/save) for the project's design-token settings, one file per tab: [FrameworkColorsTab.tsx](./FrameworkColorsTab.tsx), [FrameworkTypographyTab.tsx](./FrameworkTypographyTab.tsx), [FrameworkSpacingTab.tsx](./FrameworkSpacingTab.tsx) (typography/spacing share [FrameworkScaleEditor.tsx](./FrameworkScaleEditor.tsx)), [FrameworkPreferencesTab.tsx](./FrameworkPreferencesTab.tsx).
- [ShortcutsPanel.tsx](./ShortcutsPanel.tsx) — searchable keyboard-shortcut reference, sourced from `shared/shortcuts/registry.ts`.
- [WelcomeScreen.tsx](./WelcomeScreen.tsx) — pre-project-open screen: recent projects, plus the two new-project flows below.

## Canvas / preview

- [PreviewPane.tsx](./PreviewPane.tsx) — hosts the live `astro dev` iframe(s), breakpoint switcher, spacing/hover overlays, zoom. Talks to the embedded preview via `canvasQuery.js` postMessage, not IPC. One of the two largest files.
- [CanvasView.tsx](./CanvasView.tsx) — the "all breakpoints side by side" freeform pan/zoom mode; frames are view-only, sized from the project's own breakpoint list.
- [BreakpointManagerPopover.tsx](./BreakpointManagerPopover.tsx) — add/rename/reorder/pause/delete breakpoints; opened from PreviewPane's breakpoint-manager button, independent of whether the Framework panel is in use.

## Instance props (Settings) vs. prop schema (left Prop Schema rail)

Two different things both live under "props," and it's easy to conflate them
(glossary: **instance props** vs **prop schema** in `CONTEXT.md`):

- **PropsPanel and friends edit *instance props*** — the values already set on
  the selected node in the current file. [PropsPanel.tsx](../features/props/PropsPanel.tsx) is the
  dispatcher (per node `kind`); [PropField.tsx](../features/props/PropField.tsx) renders one
  field per schema entry; [propAttributes.tsx](../features/props/propAttributes.tsx) handles
  free-form HTML attributes and object-shaped props;
  [propBindings.tsx](../features/props/propBindings.tsx) is the shared machinery for binding a
  field to page data (`BindField`, the data picker, expression editing);
  [propNodeEditors.tsx](../features/props/propNodeEditors.tsx) covers node-kind-specific
  editors (loop head, tag switcher); [ListField.tsx](../primitives/ListField.tsx) edits
  array-valued props as a reorderable list and stays in this folder. [SettingsPane.tsx](./SettingsPane.tsx)
  hosts that instance/Content surface only (#393). While drilled into a
  definition with a nested instance selected, it shows a `definition › instance`
  trail and an Open schema CTA.
- **ComponentPropertiesPanel and the `Property*` family edit the *prop schema*** —
  the `interface Props` / destructured props a `.astro` component or layout
  declares, i.e. what schema PropsPanel later reads. Mounted on the left-rail
  **Prop Schema** tab, which exists only while a definition is open (#393).
  [ComponentPropertiesPanel.tsx](../features/props/ComponentPropertiesPanel.tsx) wires
  [useComponentProperties.ts](../features/props/useComponentProperties.ts) (the load/edit/save
  hook — IO is injected so tests don't touch `window.bridge`) to
  [PropertyPanelContent.tsx](../features/props/PropertyPanelContent.tsx), which composes
  [PropertyList.tsx](../features/props/PropertyList.tsx) (rows, drag-reorder via
  `PropertyGrip.tsx`, `PropertyTypeIcon.tsx`) and
  [PropertyEditor.tsx](../features/props/PropertyEditor.tsx) (the add/edit form, using
  `PropertyType.tsx` and `PropertyDefault.tsx`).

Gotcha: `useComponentProperties`'s save/rename calls are optimistic-locked —
`editComponentProperties`/`renameComponentProperty` take the exact on-disk
source text and the main process rejects the write (`conflict` error) if it
doesn't match. The hook tracks that raw source separately from the parsed
prop list and refreshes it after every load and successful save; don't call
save without going through the hook.

## Bottom dock

- [CodeDock.tsx](./CodeDock.tsx) — Frontmatter/HTML/CSS/JS accordion, all four panes live CodeMirror. The actual pane-routing/accordion state machine is in `electron-renderer/code-dock`; this file is the view.
- [TerminalDock.tsx](./TerminalDock.tsx) — tab bar and resize handle for one or more terminal tabs; ported from another app ("Meno") with its zustand store swapped for local state.
- [TerminalPane.tsx](./TerminalPane.tsx) — one xterm.js instance bound to one pty (also ported from Meno). Dark-only fixed theme.

Terminal and code dock share the same bottom screen slot and height, owned by
App (`clampDockHeight`).

## Git

- [GitChip.tsx](./GitChip.tsx) — top-of-window branch/status chip; owns the modal flow for switching branches, merge conflicts, and publishing to GitHub (gh CLI only, no separate auth UI). Opens [SwitchBranchModal.tsx](./SwitchBranchModal.tsx), [MergeConflictModal.tsx](./MergeConflictModal.tsx), and [PublishModal.tsx](./PublishModal.tsx).
- [gitConflictModel.ts](./gitConflictModel.ts) — pure types/helpers for merge-conflict picks (ours/theirs/merged/both per hunk), shared by GitChip and MergeConflictModal.
- [HistoryPanel.tsx](./HistoryPanel.tsx) — commit timeline / branches / worktrees, written for someone with no git vocabulary ("You changed Home and 2 other pages") with the hash present but small.

## Project creation

- [NewProjectWizard.tsx](./NewProjectWizard.tsx) — runs `npm create astro@latest` with the answers collected in the form, streaming output.
- [StarterWizard.tsx](./StarterWizard.tsx) — same idea, scaffolding from the project's own "Lumos" starter instead.
- [CreateLog.tsx](./CreateLog.tsx) — shared scrolling log pane both wizards render their streamed output into (capped at 20k chars).

## Other

- `StylePanel.tsx` lives in `electron-renderer/features/style-panel` and feeds app state (selected node, breakpoints, project stylesheets) into the style feature through `lib/host.ts`.
- [SettingsPane.tsx](./SettingsPane.tsx) — see "Instance props (Settings) vs. prop schema" above.
- [propSchemaGate.ts](../features/props/propSchemaGate.ts) — pure enter/leave helpers for the Prop Schema rail tab (#393).
- [ComponentPropertiesPanel.css](./ComponentPropertiesPanel.css) — styles for the `Property*` cluster.

## Conventions / gotchas

- **`.jsx` imports of `.tsx` source.** App.tsx imports most panels as
  `./panels/Foo.jsx` even though the file on disk is `Foo.tsx` (e.g.
  `PagesPanel`, `StructurePanel`, `CmsPanel`). This is a build-config quirk,
  not a sign of a stray duplicate file — check the actual extension on disk
  before assuming one is missing.
- **Panels double as the source of truth for their own prop types.** App.tsx
  imports types like `ScanPage`/`ScanLayout`/`InjectedRoute` from
  `PagesPanel.tsx` and `PaletteComponent` from `PalettePanel.tsx` rather than
  defining them centrally — the panel component's file is also that data
  shape's home.
- **`noLabelActivation`** (`(e) => e.preventDefault()`) recurs verbatim across
  `PropsPanel.tsx`, `PropField.tsx`, `StructurePanel.tsx`: a `<label>` wrapping
  a bind-dot/`{}` toggle but not an actual control must not forward its click
  to "the first control inside," or clicking blank label space silently fires
  the wrong action. It's copy-pasted per file rather than shared.
- **Module-level (not component-level) state**: `PropsPanel.tsx` keeps whether
  the Settings group is open in a plain `let settingsGroupOpen` at module
  scope, deliberately surviving node selection changes rather than living in
  React state.
- **IPC is called directly from panels**, not only via App-provided callbacks
  — `VariablesPanel`, `AssetsPanel`, `GitChip`, `HistoryPanel`, `FrameworkPanel`,
  `CmsView`/`CmsPanel`, `PropsPanel`/`PropField`, `TerminalPane`, `PublishModal`
  all import `ipc` from `../platform` themselves for reads/writes scoped to that
  panel.
- **Optimistic locking on component-definition writes** (see above) — the
  pattern is `editProperties(projectPath, file, source, change)` where
  `source` must match on-disk text exactly, or the write is rejected as a
  conflict. Any new caller of `useComponentProperties`'s save must go through
  the hook rather than reimplementing the read-then-write.
- **CSS co-location**: Panel-specific CSS lives alongside its panel here in
  `electron-renderer/panels/`, not in `electron-renderer/app/styles.css`. `Panel.css` and
  `manager-views.css` live in `electron-renderer/app` and are imported from
  `electron-renderer/app/App.tsx`. `Panel.css` covers shared panel chrome (rail, shell,
  section-block). `manager-views.css` covers all Manager-panel views. New Manager CSS
  goes into `electron-renderer/app/manager-views.css`. Inspector CSS stays in
  `electron-renderer/app/styles.css` (or a future `inspector-views.css` when that beachhead
  is claimed). Do not add panel-scoped rules back to `electron-renderer/app/styles.css`.
