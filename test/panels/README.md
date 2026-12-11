# test/panels/

Tests for manager and inspector panels, the welcome screen, and the preview frame. Most components live in [electron-renderer/features](../../electron-renderer/features). The welcome screen and the preview frame live in [electron-renderer/app](../../electron-renderer/app). Responsive dots are computed in [electron-renderer/features/style-panel](../../electron-renderer/features/style-panel). This folder does not own page-tree mutations.

## What these tests lock

The suite checks the following behavior:

- Welcome lists project cards. Assets delete asks through the confirm host. History text covers relative time, the day group, and the summary line. Variables drop plans a move and a friendly error. Content view exposes its controls to the accessibility tree.
- Component properties load, edit, and rename. The design-system gate hides that view and its commands when the entitlement is off. The prop-schema gate opens on drill-in and restores the previous view on leave.
- Pages folder delete confirms before it removes a folder. List field renders rows. Chip edit opens a menu on one chip. An attribute name commit moves focus to the value field.
- Style panel host sync follows the selected node. It reloads Astro style files when CSS changes. Breakpoint buttons and the magenta differing-property marks come from authored values, not cascade inheritance. `breakpointForWidth` maps a width onto the default breakpoint list. The breakpoint popover edits that list.
- Preview fit zoom computes a scale for the frame. The edit-mode banner shows while inline edit is on. Branch switch asks when the tree is dirty.
- `panel-field.test.ts`, `panel-surface.test.ts`, and `vars-row-height.test.ts` call `test.skip`. They measure layout, cascade, or row height, so Vitest does not run them.

## How it relates to neighbors

Page create, rename, and reorder are locked in [test/page](../page), which also mounts `PagesPanel`. The workspace store that opens a panel view is locked in [test/workspace](../workspace).
