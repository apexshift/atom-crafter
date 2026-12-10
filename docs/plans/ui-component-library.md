# Extract a component library inside the app

The editor keeps one package. Portable controls move into `src/kit`, and an import test keeps editor modules out of that folder. Call sites that draw a second copy of an existing control switch to the shared one. Publishing to another repo waits until you reverse the single-package rule in `pnpm-workspace.yaml`.

Nothing in this file is implemented. Start a PR only when you say so.

## Landing order

1. `kit-boundary`
2. `popup-box` and `tooltip-in-kit`, in either order
3. `select-split`
4. `segmented-split`
5. `button-shell` and `button-panels`, in either order, any time after `kit-boundary`
6. `button-style`, after `segmented-split`
7. `publish`, only after you lift the single-package rule

## Dependency graph

`kit-boundary` branches from trunk.

`popup-box`, `tooltip-in-kit`, `button-shell`, and `button-panels` branch from `kit-boundary`. They do not wait on each other.

`select-split` waits on `popup-box`.

`segmented-split` waits on `select-split` and `tooltip-in-kit`.

`button-style` waits on `segmented-split`, because both edit the style panel.

`publish` waits on `kit-boundary`, `popup-box`, `tooltip-in-kit`, `select-split`, and `segmented-split`. It also waits on a written reversal of the single-package line. Button adoption is not a dependency of `publish`.

## What stays in `electron-renderer/primitives/ui`

These modules import the page model, the canvas, a store, IPC, the style panel, or shortcuts. They are editor widgets. This plan does not move them.

`Panel`, `Rail`, `PageSwitcher`, `WelcomeBackground`, `BranchActions`, `FileStatus`, `CoachMark`, `ClassInput`, `ExprInput`, `StyleEditor`, `BindInput`, `RichContent`, `Code`, `CodeEditor`, `CodeWindow`, `codeTheme`, `AssetField`, `AssetThumb`, `LinkField`, `DataPicker`, `DynamicPicker`, `InsertSearch`, `FileBrowser`, `FluidBadge`, `PropDocHint`, `CustomValueEditor`, `useDismiss`, `iframeDismissBridge`, `sound`, `soundScope`, `chipKeys`, `useListReorder`, `usePopupOpen`, and the manager-view modules.

`MoreMenu` stays too. It calls `useDismiss`, and `useDismiss` imports `shared/canvasProtocol.ts`.

## Review before merge

Wait for your review on `select-split`, `segmented-split`, `button-shell`, `button-panels`, and `button-style`. Each one changes which control handles a click or a hover.

`kit-boundary`, `popup-box`, and `tooltip-in-kit` are path moves. Merge them when the unit, live, and perf boxes are checked.

## `kit-boundary`

- [ ] Depends on trunk.
- [ ] Edits `src/kit/**`, the importers of the moved modules, `electron-renderer/primitives/ui/README.md`, and a new `test/kit-boundary.test.ts`.
- [ ] One change. Move `Button`, `PopupSurface`, `AutoTextarea`, `ConfirmDialog`, `FolderTree`, and `SectionBlock`, with their CSS and `*.examples.tsx` files, from `electron-renderer/primitives/ui` to `src/kit`. Delete the old files in the same change. Add a test that every file in `src/kit` imports only from `react`, `react-dom`, `src/kit`, `electron-renderer/primitives/tokens`, and `electron-renderer/primitives/icons`.
- [ ] Result you see. A button in the style panel looks the same.
- [ ] Unit. `pnpm exec vitest run test/kit-boundary.test.ts test/ui/button.test.tsx test/ui/popup-surface.test.tsx test/ui/folder-tree.test.tsx` passes.
- [ ] Live. Run the editor with the recipe in `.cursor/skills/verify-atomcrafter/SKILL.md`. Open a page, open the style panel, and click a control that uses `Button`. Pass means the control still toggles and the panel does not show an unstyled native button where that control was.
- [ ] Perf. On trunk, run `pnpm exec vitest run test/ui/button.test.tsx` three times and record the wall times. The decision that would fail the PR is a PR time higher than the trunk maximum by more than the trunk spread. The number mostly measures Vitest startup. Rule that out by comparing the three trunk times before you compare the PR. Record the three trunk times, the spread, and the PR time in the PR.

## `popup-box`

- [ ] Depends on `kit-boundary`.
- [ ] Edits `electron-renderer/primitives/ui/Select.tsx`, `electron-renderer/primitives/ui/MoreMenu.tsx`, `electron-renderer/primitives/ui/SegmentedControl.tsx`, and a new `src/kit/popupBox.ts`.
- [ ] One change. Move the pure `popupBox` function, and the gap constants it uses, out of `Select.tsx` into `src/kit/popupBox.ts`. Point the three importers at the new file. Leave `Select` in `electron-renderer/primitives/ui`.
- [ ] Result you see. A `Select` menu still flips above the field when there is no room below.
- [ ] Unit. `pnpm exec vitest run test/kit-boundary.test.ts` passes, and any existing select test you find with `rg -l "popupBox|Select" test` passes.
- [ ] Live. Open a `Select` near the bottom of the style panel. Pass means the menu opens upward and stays on screen. Open a `Select` near the top. Pass means the menu opens downward.
- [ ] Perf. Same probe and fail rule as `kit-boundary`. A move of a pure function should sit inside the trunk spread. If it does not, the number is measuring something else. Stop and say so.

## `tooltip-in-kit`

- [ ] Depends on `kit-boundary`.
- [ ] Edits `electron-renderer/primitives/ui/Tooltip.tsx`, `electron-renderer/primitives/ui/Tooltip.css`, `electron-renderer/primitives/ui/Tooltip.examples.tsx`, `electron-renderer/primitives/ui/tooltipTimings.ts`, and every importer of `Tooltip`.
- [ ] One change. Move the tooltip delay constants next to `Tooltip`, then move `Tooltip` into `src/kit`. Delete `electron-renderer/primitives/ui/Tooltip.tsx`. Callers import the delays from `src/kit` if they imported them from `electron-renderer/primitives/ui/tooltipTimings.ts`.
- [ ] Result you see. Hovering a control that had a tooltip still shows the same tooltip, after the same delay.
- [ ] Unit. `pnpm exec vitest run test/kit-boundary.test.ts` passes.
- [ ] Live. Hover a style-panel control that shows a tooltip, then focus it with the keyboard. Pass means one tooltip appears for each, and it uses the existing tooltip skin.
- [ ] Perf. Same probe and fail rule as `kit-boundary`.

## `select-split`

- [ ] Depends on `popup-box`.
- [ ] Edits `electron-renderer/primitives/ui/Select.tsx`, `electron-renderer/primitives/ui/Select.css`, `electron-renderer/primitives/ui/Select.examples.tsx`, a new home for `selectPreviewHandlers` under `electron-renderer/page` or `electron-renderer/primitives/ui`, and every importer of `Select`.
- [ ] One change. `Select` stops importing `electron-renderer/page/previewEdit.ts`, `src/style-panel/lib/panel-box.ts`, `src/style-panel/utilities.css`, and `electron-renderer/primitives/ui/sound`. `selectPreviewHandlers` moves to the editor side and keeps calling `asPreview`. Panel bounds and sound become props with the current behavior as the default at the app call sites. Then move `Select` into `src/kit` and delete `electron-renderer/primitives/ui/Select.tsx`.
- [ ] Result you see. Choosing an option still updates the control. Hovering an option in a live-preview select still previews on the canvas, and dismissing the menu still reverts that preview. The hovered preview is still not an undo step.
- [ ] Unit. `pnpm exec vitest run test/kit-boundary.test.ts` passes, plus the select tests named by `rg -l "from '../electron-renderer/primitives/ui/Select" test`.
- [ ] Live. Open a select that previews on the canvas. Arrow through two options, then press Escape. Pass means the canvas shows each option and then returns to the value from before the menu opened. Open the menu again and click the second option. Pass means that click stays on the canvas and creates one undo step.
- [ ] Perf. Same probe and fail rule as `kit-boundary`. This PR is review-gated even when the time sits inside the spread, because the check that matters is the preview behavior above.

## `segmented-split`

- [ ] Depends on `select-split` and `tooltip-in-kit`.
- [ ] Edits `electron-renderer/primitives/ui/SegmentedControl.tsx`, `electron-renderer/primitives/ui/SegmentedControl.css`, `electron-renderer/primitives/ui/SegmentedControl.examples.tsx`, and a new field wrapper under `src/style-panel`.
- [ ] One change. The bar in `src/kit` has no import from `src/style-panel`. The `variant="field"` behavior, including `VariableConnect`, `useHighlight`, and `panelBounds`, lives in a style-panel wrapper that renders the kit bar. Delete `electron-renderer/primitives/ui/SegmentedControl.tsx`.
- [ ] Result you see. A style-panel field segment still shows the chevron, the custom value, and the variable picker. The IDE Design/Code toggle still switches mode.
- [ ] Unit. `pnpm exec vitest run test/kit-boundary.test.ts` passes, plus the segmented-control tests named by `rg -l "SegmentedControl" test`.
- [ ] Live. In the style panel, pick a segment, open the custom value, and insert a variable. Pass means the value commits and the bar indicator sits under the active segment. Toggle Design/Code in the IDE. Pass means the mode changes and the indicator sits under the active side.
- [ ] Perf. Same probe and fail rule as `kit-boundary`. Review-gated for the same reason as `select-split`.

## `button-shell`

- [ ] Depends on `kit-boundary`.
- [ ] Edits files under `electron-renderer/app` that contain a raw `<button`, and only those buttons.
- [ ] One change. Replace a raw button with `Button` only when it is the same control. That means an icon, a text label, or both, with optional active and danger states. Leave a button that is a window control, a drag handle, or a custom drawing.
- [ ] Result you see. Title-bar actions that were already the shared pill still look like that pill. A control you left alone looks as it did on trunk.
- [ ] Unit. `pnpm exec vitest run test/kit-boundary.test.ts` passes. The shell tests named by `rg -l "EditorTitlebar|Titlebar|UndoRedo" test` pass.
- [ ] Live. Open the editor. Click undo, redo, and one title-bar menu button. Pass means each click does what it did on trunk, and focus rings remain visible.
- [ ] Perf. Same probe and fail rule as `kit-boundary`. Review-gated because the click target changed for every button you replaced.

## `button-panels`

- [ ] Depends on `kit-boundary`.
- [ ] Edits files under `electron-renderer/panels` and `electron-renderer/features/ide` that contain a raw `<button>`.
- [ ] One change. Same replacement rule as `button-shell`.
- [ ] Result you see. Panel actions that match `Button` use it. Wizard steps and list rows that are not that control stay as they are.
- [ ] Unit. The panel tests you touched, named by `rg -l "<button" electron-renderer/panels electron-renderer/features/ide`, have a matching test file that still passes. Run those files, not the full suite.
- [ ] Live. Open Pages, Assets, and the IDE file tree. Click one primary action and one destructive action in each. Pass means the action runs and the destructive control still looks dangerous.
- [ ] Perf. Same probe and fail rule as `kit-boundary`. Review-gated.

## `button-style`

- [ ] Depends on `segmented-split`.
- [ ] Edits files under `src/style-panel` that contain a raw `<button>`.
- [ ] One change. Same replacement rule as `button-shell`. Leave clip-path points, spacing drag handles, and color swatches alone.
- [ ] Result you see. Ordinary style-panel actions use `Button`. The clip-path editor still draws its own points.
- [ ] Unit. `pnpm exec vitest run` for the style-panel test files that import a changed module.
- [ ] Live. Edit spacing, open the gradient editor, and open the clip-path editor. Pass means spacing buttons click, gradient stops still drag, and clip-path points still drag.
- [ ] Perf. Same probe and fail rule as `kit-boundary`. Review-gated.

## `publish`

Do not start this PR until `pnpm-workspace.yaml` no longer says the repo is a single package. That line is a product decision. A folder move does not need it. A second package does.

- [ ] Depends on the five kit PRs above, and on the reversed single-package line.
- [ ] Edits `pnpm-workspace.yaml`, a new workspace package, and the app's imports of `src/kit`.
- [ ] One change. Move `src/kit` and the token CSS those widgets require into a workspace package that depends only on React. The app depends on that package. Icons that the widgets import today move with them, or the widgets take those icons as props. Editor widgets stay in the app.
- [ ] Result you see. The editor still renders the moved controls. A second package can import `Button` without importing `electron-renderer/page`.
- [ ] Unit. `pnpm exec vitest run test/kit-boundary.test.ts test/ui/button.test.tsx` passes from the app. The package's own typecheck fails if it imports `electron-renderer/page`, `electron-renderer/canvas`, `electron-renderer/workspace`, `electron-renderer/platform`, `electron-renderer/panels`, `src/style-panel`, `electron-renderer/app/shortcuts`, `electron-renderer/asset`, or `electron-renderer/features/code`.
- [ ] Live. Same click as `kit-boundary`, plus one `Select` and one segmented control, after the package switch.
- [ ] Perf. Same probe and fail rule as `kit-boundary`. Also record whether the editor's dev startup command got slower. Three trunk runs, then three PR runs. Fail only when the PR sits above the trunk spread.

## What this plan does not prove

The Electron window was not opened while writing this plan. Each PR records that baseline on trunk before the change.

Raw `<button>` elements were not classified one by one. `button-shell`, `button-panels`, and `button-style` do that classification for their own directories, and they leave non-matching controls alone.

No second project has imported the widgets. `publish` is the PR that proves that, and it does not start until you lift the single-package rule.
