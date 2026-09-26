# src/ Folder Audit

_Issue: #356 · Date: 2026-09-26_

## Purpose

Map every subfolder in `src/`, record file counts, identify which components already have
`*.examples.tsx` siblings, flag files carrying `// consumer:` markers (non-catalogue
candidates), and call out the subfolders with heavy IPC coupling that would be hard to
render in isolation.

---

## 1. Subfolder inventory

Depth is measured from `src/` (depth 1 = direct child, depth 2 = grandchild, etc.).
File counts cover `.ts` + `.tsx`, excluding `*.test.*` and `*.spec.*`.

| Folder | Depth | Files |
|---|---|---|
| `src/` (root loose files) | 0 | 34 |
| `src/asset` | 1 | 3 |
| `src/catalogue` | 1 | 6 |
| `src/class` | 1 | 3 |
| `src/code-dock` | 1 | 4 |
| `src/git` | 1 | 5 |
| `src/icons` | 1 | 3 (+icon-set subdirs, no TS) |
| `src/icons/brand` | 2 | — (SVG only) |
| `src/icons/elements` | 2 | — (SVG only) |
| `src/icons/style-panel` | 2 | — (SVG only, 14 sub-categories) |
| `src/icons/ui` | 2 | — (SVG only) |
| `src/page` | 1 | 5 |
| `src/panels` | 1 | 50 |
| `src/prototypes` | 1 | 3 |
| `src/prototypes/animations` | 2 | 1 |
| `src/prototypes/component-props` | 2 | — |
| `src/prototypes/merge-conflict` | 2 | — |
| `src/prototypes/token-stack` | 2 | — |
| `src/schema` | 1 | 3 |
| `src/shortcuts` | 1 | 10 |
| `src/style-panel` | 1 | 86 total |
| `src/style-panel/clip-path` | 2 | 2 |
| `src/style-panel/components` | 2 | 11 |
| `src/style-panel/lib` | 2 | 38 |
| `src/style-panel/shared` | 2 | 5 |
| `src/tokens` | 1 | 5 |
| `src/tokens/components` | 2 | 1 |
| `src/ui` | 1 | 57 |

**Total tracked files (excl. test/spec):** ~278

---

## 2. Files with `*.examples.tsx` siblings

20 example files exist today. One lives in `src/style-panel/components/`; the rest
are in `src/ui/`.

### src/ui — has examples (20 components with sibling)

| Component | Examples file |
|---|---|
| `AutoTextarea.tsx` | `AutoTextarea.examples.tsx` |
| `Button.tsx` | `Button.examples.tsx` |
| `ClassInput.tsx` | `ClassInput.examples.tsx` |
| `Code.tsx` | `Code.examples.tsx` |
| `CodeEditor.tsx` | `CodeEditor.examples.tsx` |
| `CodeWindow.tsx` | `CodeWindow.examples.tsx` |
| `ConfirmDialog.tsx` | `ConfirmDialog.examples.tsx` |
| `CustomValueEditor.tsx` | `CustomValueEditor.examples.tsx` |
| `ExprInput.tsx` | `ExprInput.examples.tsx` |
| `FileBrowser.tsx` | `FileBrowser.examples.tsx` |
| `FluidBadge.tsx` | `FluidBadge.examples.tsx` |
| `InsertSearch.tsx` | `InsertSearch.examples.tsx` |
| `MoreMenu.tsx` | `MoreMenu.examples.tsx` |
| `PopupSurface.tsx` | `PopupSurface.examples.tsx` |
| `PropDocHint.tsx` | `PropDocHint.examples.tsx` |
| `SectionBlock.tsx` | `SectionBlock.examples.tsx` |
| `Select.tsx` | `Select.examples.tsx` |
| `StyleEditor.tsx` | `StyleEditor.examples.tsx` |
| `Tooltip.tsx` | `Tooltip.examples.tsx` |

### src/style-panel/components — has examples (1 component with sibling)

| Component | Examples file |
|---|---|
| `SegmentedControl.tsx` | `SegmentedControl.examples.tsx` |

### src/ui — no examples yet (notable gaps)

Components in `src/ui/` that do **not** have `*.examples.tsx` siblings:
`AssetField.tsx`, `AssetThumb.tsx`, `BindInput.tsx`, `BranchActions.tsx`,
`DataPicker.tsx`, `DynamicPicker.tsx`, `FileStatus.tsx`, `LinkField.tsx`,
`PageSwitcher.tsx`, `PanelRail.tsx`, `RichContent.tsx`, `soundScope.tsx`,
`WelcomeBackground.tsx`.

Several of those are flagged `// consumer:` (see §3) and are poor candidates for
example files. The remainder (`AssetThumb`, `BindInput`, `DataPicker`, `RichContent`)
are the actionable gaps.

---

## 3. Files with `// consumer:` markers

These files self-declare as app-specific chrome rather than general-purpose components.
They should **not** receive `*.examples.tsx` files and are relocation candidates (out of
`src/ui/` into `src/panels/` or a more specific folder).

| File | Marker text |
|---|---|
| `src/ui/LinkField.tsx` | composes Select and AssetField into an href editor; needs project context |
| `src/ui/BranchActions.tsx` | merge/delete buttons for a branch row; specific chrome, a relocation candidate |
| `src/ui/WelcomeBackground.tsx` | the welcome-screen shader backdrop; specific chrome, a relocation candidate |
| `src/ui/PanelRail.tsx` | the icon rail; specific chrome with one caller, a relocation candidate |
| `src/ui/soundScope.tsx` | React context plumbing for the sound setting, nothing visible to show |
| `src/ui/FileStatus.tsx` | git status wording; specific chrome, a relocation candidate |
| `src/ui/DynamicPicker.tsx` | thin wrapper over Select for dynamic-route previews |
| `src/ui/PageSwitcher.tsx` | the title-bar page switcher; specific chrome, a relocation candidate |

Note: `src/catalogue/coverage.ts` also references the `// consumer:` convention in a
comment describing the `PanelRail` category label — this is documentation, not a marker
on the file itself.

---

## 4. Subfolders with heavy IPC coupling

IPC coupling is measured by the count of files that import from a path containing `ipc`
(i.e. `from "…/ipc"` or `from "…/ipcFake"`).

| Subfolder | Files with IPC imports | Notes |
|---|---|---|
| `src/panels/` | 19 / 50 | Nearly every data-bearing panel. All are hard to render in isolation. |
| `src/` (root) | 4 | `App.tsx`, `ipc.ts` itself, `runBreakpointAction.ts`, `templateCodec.ts` |
| `src/git/` | 3 | `branchSwitch.ts`, `gitActions.ts`, `gitPublishWorkflow.ts` |
| `src/ui/` | 1 | `AssetField.tsx` — the only `src/ui` component that reaches IPC directly |
| `src/shortcuts/` | 1 | `ShortcutTooltip.tsx` |
| `src/style-panel/lib/` | 1 | `webflow.ts` |
| `src/catalogue/` | 1 | `main.tsx` (catalogue harness bootstrap only) |
| `src/asset/` | 1 | `assetPick.ts` |

### Verdict

- **`src/panels/`** is the most IPC-saturated folder (38 % of files). Every file here
  must be treated as app-wired; adding catalogue examples for panel components would
  require mock-IPC scaffolding.
- **`src/git/`** is entirely IPC-coupled at the logic layer; its TS files are not
  renderable in isolation.
- **`src/ui/`** is largely clean — only `AssetField.tsx` reaches IPC, making the rest
  of `src/ui/` the best target for catalogue expansion.
- **`src/style-panel/`** is mostly clean at the component level. `lib/webflow.ts` is
  the sole IPC consumer; the section components and `src/style-panel/components/` are
  good catalogue candidates.

---

## Summary of actionable findings

1. **Expand examples in `src/ui/`** — `AssetThumb`, `BindInput`, `DataPicker`, and
   `RichContent` have no examples and no `// consumer:` marker; they are the cleanest
   next targets.
2. **Expand examples in `src/style-panel/components/`** — only `SegmentedControl` has
   coverage; the remaining 10 files (`ClassPicker`, `ColorPicker`, `ColorSwatch`,
   `DragSlider`, `FieldLabel`, `LiveInput`, `PositionGrid`, `PropertyLabelTip`,
   `useScrub`) have no examples.
3. **Relocate `// consumer:` files out of `src/ui/`** — 8 files are flagged as
   app-specific chrome and belong in `src/panels/` or a dedicated `src/chrome/` folder.
4. **Do not add examples to `src/panels/`** without a mock-IPC layer — 19 of 50 files
   import IPC directly.
