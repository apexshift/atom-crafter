# Atom Crafter — Exhaustive UI/UX Audit

> Live interaction notes. Each section is written as controls are touched, in sequence.
> Project under test: `claude.astro` (fresh Astro project, one-page landing site).
> App version: 0.1.27

---

## Table of Contents

1. [Top Bar](#1-top-bar)
2. [Canvas](#2-canvas)
3. [Left Panel — Style Tab](#3-left-panel--style-tab)
4. [Left Panel — Settings Tab](#4-left-panel--settings-tab)
5. [Right Panel — Navigator Tab Strip](#5-right-panel--navigator-tab-strip)
   - 5.1 Pages
   - 5.2 Site Map
   - 5.3 Navigator
   - 5.4 Layouts
   - 5.5 Components
   - 5.6 Framework
   - 5.7 Integrations
   - 5.8 Variables
   - 5.9 Assets
   - 5.10 CMS
   - 5.11 History
6. [Toolbar — Breakpoints & Canvas Controls](#6-toolbar--breakpoints--canvas-controls)
7. [Toolbar — Show Code Dock](#7-toolbar--show-code-dock)
8. [Toolbar — Show Terminal](#8-toolbar--show-terminal)
9. [Toolbar — Animations Panel](#9-toolbar--animations-panel)
10. [Toolbar — Preview & Browser](#10-toolbar--preview--browser)
11. [Toolbar — Git Panel](#11-toolbar--git-panel)
12. [Insert Element Palette (⌘E)](#12-insert-element-palette-e)
13. [Right Panel Icon Strip](#13-right-panel-icon-strip)
14. [Keyboard Shortcuts](#14-keyboard-shortcuts)

---

## 1. Top Bar

The top bar runs full-width and is divided into three regions: left identity, centre navigation/URL, right toolbar.

### 1.1 Project Name Label — `claude.astro`
- Static text at far left. Non-interactive. Shows the folder name of the open project.

### 1.2 Page Tab — `index`
- Clicking opens a **page-switcher dropdown**: search field + checklist of all pages in the project.
- Only `index` exists here; the checkmark marks the active page.
- Keyboard: Escape closes the dropdown without switching.
- Purpose: navigate between `.astro` files in `src/pages/`.

### 1.3 Dev Server Status Indicator
- A small coloured dot. Green = dev server on, accessible at the URL shown in the URL bar.
- Tooltip: "Dev server: on".
- No click action — purely informational.

### 1.4 Reload Button (unnamed)
- Sits immediately right of the dev server dot.
- Click: briefly animates an icon, then reloads the canvas preview iframe.
- Does not restart Astro — it just refreshes the embedded `<iframe>` to the dev server URL.

### 1.5 URL Bar — `http://127.0.0.1:4321/`
- Shows the live Astro dev server URL.
- Editable textbox labeled "Preview offline" — typing a different port or path would redirect the canvas iframe.
- No observed validation; if the server is not running on that address, the canvas would show an error page.

### 1.6 `?` Tours Button
- Opens a **floating dropdown overlay** to the right of the button (not a panel, not a modal).
- Lists 6 guided tours:
  1. ✓ Getting Started — completed, re-runnable
  2. Styling & Design Tokens — disabled until Getting Started is done (or maybe sequential unlock)
  3. Code & Customisation — disabled
  4. Content & CMS — disabled
  5. Assets & Media — disabled
  6. Git & Version Control — disabled
- "Reset all tours" button at the bottom (re-runs all from scratch).
- Dismissed by clicking the button again; Escape did not reliably dismiss it.

---

## 6. Toolbar — Breakpoints & Canvas Controls

*Documented here first because it runs below the top bar across the canvas area.*

The toolbar spans the width above the canvas and contains two groups: breakpoints (left) and canvas dimensions/zoom (right).

### 6.1 Breakpoint Buttons

Five preset buttons, left to right:

| Button | Label | Icon |
|---|---|---|
| Desktop | Desktop | wide monitor |
| Tablet portrait | Tablet portrait | portrait rectangle |
| Mobile landscape | Mobile landscape | landscape rectangle |
| Mobile portrait | Mobile portrait | narrow portrait |
| All Breakpoints | All Breakpoints | multi-device |

Clicking a breakpoint snaps the canvas width to that preset. The Width textbox updates accordingly.

### 6.2 Manage Breakpoints

A cog/settings icon button right of the five preset buttons. Opens a **popover dialog** labelled "Breakpoints".

**Breakpoint rows** — each row contains (left to right):
- A **drag handle** (drag to reorder breakpoints in the toolbar)
- An **icon button** ("Change icon") — customize the icon shown on the toolbar button
- An editable **name textbox**
- An editable **width textbox** (px value); Desktop shows "Fills" (fills available space, no fixed width)
- **BASE badge** on the current base breakpoint
- **Set as base** button (non-base rows only)
- **Pause** button — hides the breakpoint from the toolbar without deleting it; disabled on the base with tooltip "Base cannot be paused"
- **Delete** button — disabled on the base with tooltip "Set another base before deleting"

**Default breakpoints**: Desktop (Fills, BASE), Tablet portrait (991px), Mobile landscape (767px), Mobile portrait (479px).

**Add breakpoint**: appends a new inline row with name "New breakpoint" and default width 320px. The name field is auto-selected for immediate editing. **Notable behaviour**: pressing Escape after clicking "Add breakpoint" closes the popover but **commits** the default "New breakpoint" at 320px rather than cancelling — the breakpoint is created. This appears to be a bug; a subsequent Delete + confirmation dialog is needed to clean up.

**Delete confirmation dialog**: when deleting a breakpoint, an `alertdialog` appears with the message: _"No compiled styles reference this breakpoint. This cannot be merged into another breakpoint — one Undo restores every touched file."_ Buttons: Cancel / Delete (red).

### 6.3 Lock Width Button
- Locks the canvas width so dragging the resize handle doesn't change it.

### 6.4 Width Textbox
- Editable; current value `2022` (the screen width in design mode).
- Typing a number and pressing Enter resizes the canvas to that pixel width.

### 6.5 Height Textbox
- Companion to Width. Empty by default (auto height).

### 6.6 Zoom Textbox
- Read-only in the a11y tree; value `100` (percent).
- Zoom is likely controlled via pinch gesture or keyboard shortcuts rather than direct text entry.

---

## 7. Toolbar — Show Code Dock

- **Button label**: "Show Code" / "Hide Code" (toggles).
- **Effect**: opens a resizable code dock at the bottom of the window. The canvas shrinks to share vertical space.
- **Contents**: a CodeMirror editor displaying the full `.astro` source file for the active page in read mode. Syntax-highlighted.
- **Resize**: drag handle between canvas and code dock adjusts split.
- **Known bug**: typing in the code dock may route keystrokes to other inputs (left panel style fields). Direct file-system writes are a reliable workaround.
- **Expand button**: top-right corner of the dock (⤢ icon) maximises the code view to full height.

---

## 8. Toolbar — Show Terminal

- **Button label**: "Show Terminal" / "Hide Terminal" (toggles).
- **Effect**: opens a terminal dock at the bottom, similar layout to the code dock.
- **Contents**: a real interactive shell (`zsh`). Opens automatically in the project directory with git branch shown in the prompt.
- **SSH keys**: Bitbucket and GitHub SSH keys are added on open.
- **Tab bar**: one tab per terminal session. Tab shows `claude.astro` + tooltip with full path. A "+" button adds a new terminal tab.
- **Terminal mode dropdown** — "Shell only" button on the right:
  - **Shell only** (default) — plain zsh shell
  - **Claude Code** — launches Anthropic's Claude Code CLI
  - **Codex** — launches OpenAI's Codex coding agent
  - **Custom…** — define your own startup command
- This is an exceptionally powerful feature: AI coding agents (both Anthropic and OpenAI) can be run inline without leaving the editor.

---

## 9. Toolbar — Animations Panel

- **Button label**: "Animations" (toggle).
- **Effect**: opens an animations dock at the bottom. Canvas shrinks. Left panel switches to "Interaction" view showing the selected animation's name and actions summary.

### 9.1 Animation Tabs
Three pre-existing animations in the demo project:

**Hero reveal**
- Trigger: Page load
- Target: `h1`
- Actions: `opacity 0→1` (0.6s, power2.out, stagger 0.08), `y 40→0` (0.9s, power3.out, stagger 0.08)

**Cards on scroll**
- Trigger: Scroll into view
- Target: `.card`
- ScrollTrigger start: `top 80%`
- Actions: `y 60→0` (0.8s, power3.out, stagger 0.12), `scale 0.94→1` (0.8s, expo.out, stagger 0.12)

**Parallax**
- Trigger: Scroll scrub
- Target: `.parallax`
- ScrollTrigger start: `top 80%`, scrub: on
- Actions: `y 0→-120` (1s, ease: none)

### 9.2 Interaction Type Options (dropdown)
- Page load
- Scroll into view
- Scroll scrub
- Hover
- Click

### 9.3 Animatable Properties (per-action dropdown)
`opacity`, `x`, `y`, `scale`, `rotate`, `blur`, `clipPath`, `backgroundColor`

### 9.4 New Interaction Button (`+`)
- Creates a new tab named "New interaction" immediately with sensible defaults (opacity 0→1, y 40→0, Scroll into view, target `h2`).

### 9.5 Lenis Smooth Scroll Checkbox
- Checked by default. Includes Lenis smooth scroll setup code in the generated output.

### 9.6 Live Code Preview
- Bottom strip of the panel shows the exact GSAP/ScrollTrigger JavaScript that will be injected — updates in real time as settings change.

### 9.7 Close (✕)
- Dismisses the animations dock; left panel reverts to Style view.

---

## 10. Toolbar — Preview & Browser

### 10.1 Preview the Site
- **Behaviour**: hides all editor panels (left style, right navigator, toolbar). Canvas expands to fill the entire window showing the live site full-screen.
- **Return**: clicking the Preview button again (still visible in the minimal top bar) restores the editor.

### 10.2 Open in Browser
- Not deeply tested yet — expected to open `http://127.0.0.1:4321/` in the system default browser.

---

## 11. Toolbar — Git Panel

- **Button label**: branch name `main` with git branch icon.
- **Effect**: opens a Git panel in the right side of the window (overlaying / replacing the Navigator rail).

### 11.1 Branches Section
- Lists current branch (`main`) with a checkmark.
- Two buttons alongside the branch (disabled when on `main`): merge and delete — tooltips confirm "You're on main — a branch can't be merged into itself" and "switch to another branch first".
- **new-branch-name** textbox: type a name and press Enter (or click a confirm button) to create and switch to a new branch.

### 11.2 Commit Section
- **Commit message** textbox: freeform text.
- **Choose what to commit…**: expands an inline file picker with:
  - Search files input
  - Checkbox tree of all modified/new files, grouped by directory
  - "Clear all" link
  - File count: "2 of 2" (or N of M)
  - "Commit everything instead" button (collapses back to all-files mode)
  - "Commit N files" button (blue primary)
- Changed files observed: `src/pages/index.astro` (Changed), `atomcrafter.breakpoints.json` (New)
- **Commit all changes** button: commits everything without choosing.

### 11.3 GitHub Section
- "This project isn't on GitHub yet."
- **Publish to GitHub…** button: would authenticate and push. Not tested (destructive/external).

---

## 2. Canvas

The canvas is a full-width `<iframe>` pointing at the Astro dev server (`http://127.0.0.1:4321/`).

- **Element selection**: clicking any element in the canvas selects it. A blue label appears above the element showing its CSS class. The left Style panel and right Navigator both update to reflect the selection.
- **Breadcrumb**: above the canvas a DOM path shows the current selection ancestry, e.g. `index > html > body > hero`. Each segment is clickable to select that ancestor.
- **Deselect**: clicking the active class chip in the left panel ("click to deselect") or clicking an empty area clears selection.
- **Hover highlight**: hovering over elements shows a faint blue outline (not tested deeply).
- **Canvas resize**: the canvas width can be dragged from the right edge, or set via the Width textbox in the toolbar.

---

## 3. Left Panel — Style Tab

The Style tab is the primary editing surface. It is divided into collapsible sections, each covering a CSS domain. All controls are live: changes write to the `.astro` file on disk immediately and hot-reload via the dev server.

### 3.1 Top Context Strip
- **Style context** button: dropdown — switches between editing the element's tag styles, class styles, or inline styles.
- **Element signature**: shows the full CSS selector, e.g. `h2[data-astro-cid-lcdefpme]`.
- **All changes saved** badge: appears once a write completes; disappears after a moment.
- **Class chip(s)**: shows active class(es), e.g. `.hero`. Clicking a chip deselects it.
- **Show global selectors (N)** checkbox: disabled when N=0; would show globally-scoped selectors if present.
- **Add custom styles in**: "Style source" dropdown — selects whether manual edits go to a Webflow class or an embed.

### 3.2 Flex/Grid Child
- Collapsible section. Controls how this element behaves as a child inside a flex or grid container.
- Not expanded by default when the selected element has no flex/grid parent.

### 3.3 Layout
Expanded by default. Contains:
- **Display**: radio group — Block, Flex, Grid, Inline, + "More options" menu (for inline-block, none, etc.)
- **Flex settings** / **Grid settings** / **Inline settings**: expandable sub-sections (only relevant sub-section shows controls when the matching display is selected)

### 3.4 Spacing
- **MARGIN**: four directional values (top, right, bottom, left) as clickable number buttons. Click to edit inline.
- **PADDING**: same four-directional layout.
- **Center horizontally**: dedicated button (sets margin-left/right auto). Requires fixed width.

### 3.5 Size
- Width, Height, Min W, Min H, Max W, Max H — each with a textbox and a "Connect to variable" button (opens a variable-picker dialog).
- **Max W** button has an additional dropdown for common presets (e.g. `900px`).
- **Overflow**: radio — Visible, Hidden, Clip, Scroll, Auto + "More options" for per-axis.
- **Show overflow X and Y** toggle: reveals separate X/Y dropdowns.
- **Ratio**: aspect ratio selector (dropdown).
- **Box size**: radio — Border box, Content box + "More options".
- **Image fit / Object fit**: dropdown + object position settings dialog button.

### 3.6 Position
- **Position**: dropdown — Static, Relative, Absolute, Fixed, Sticky.
- **Edge offsets**: top/right/bottom/left (four `Auto` buttons, editable).
- **z-index**: textbox + variable connector.
- **Float**: radio — None, Float left, Float right + More.
- **Clear**: radio — None, Clear left, Right, Both + More.

### 3.7 Typography
- **Font**: family dropdown (system fonts + project fonts).
- **Weight**: button with dropdown menu + separate listbox.
- **Size**: textbox with unit (rem/px/em/etc.) + unit dropdown + variable connector.
- **Height** (line-height): textbox + variable connector.
- **Color**: colour swatch button + hex/rgba textbox + variable connector.
- **Align**: radio — Left, Center, Right, Justify + More.
- **Decor**: radio — None, Strikethrough, Underline, Overline + More. Additional "Decoration & underline" dialog for decoration style details.
- **Letter spacing**: textbox with unit + variable connector.
- **Text indent**: textbox + variable connector.
- **Columns**: count textbox + column settings dialog.
- **Italicize**: radio — Regular, Italic + More.
- **Capitalize**: radio — None, ALL CAPS, Capitalize, lowercase + More.
- **Direction**: radio — LTR, RTL + More.
- **Breaking**: Word breaking dropdown + Line breaking dropdown.
- **Wrap**: Text wrap dropdown.
- **Truncate**: radio — Clip, Ellipsis.
- **Stroke**: Width textbox + Color swatch (text stroke/WebKit).
- **Text shadows**: "Add a text shadow" button — opens an inline shadow editor.

### 3.8 Backgrounds
- **Image & gradient**: "Add a background layer" button — opens a layer editor (gradient, image, etc.).
- **Color**: swatch + textbox + variable connector.
- **Clipping**: background-clip dropdown.

### 3.9 Borders
- **Radius**: single-value textbox + per-corner textboxes (Top left, Top right, Bottom left, Bottom right) each with variable connectors.
- **Border side selector**: five buttons — Top, Left, All (default), Right, Bottom. Pressing one scopes width/style/color controls to that side.
- **Style**: radio — None, Solid, Dashed, Dotted + "More border style options" menu.
- **Width**: textbox + variable connector.
- **Color**: swatch + textbox + variable connector.

### 3.10 Effects
- **Blending**: mix-blend-mode dropdown.
- **Opacity**: slider (0–100) + textbox (percentage) + variable connector.
- **Outline**: radio — None, Solid, Dashed, Dotted + More. Width, Offset, Color each with textboxes and variable connectors.
- **Box shadows**: "Add a box shadow" button. Each shadow gets its own row with full control.
- **2D & 3D transforms**: "Transform settings" (toggle for origin/perspective) + "Add a transform" button. Each transform (translate, rotate, scale, skew, perspective) appears as a row.
- **Transitions**: "Add transition" button. Each property gets duration, delay, easing.
- **Filters**: "Add a filter" button — blur, brightness, contrast, drop-shadow, grayscale, hue-rotate, invert, opacity, saturate, sepia.
- **Backdrop filters**: same filter set applied to the backdrop.
- **Clip**: "None" button → opens clip-path dialog (path editor).
- **Cursor**: cursor type dropdown.
- **Events** (pointer-events): radio — Auto, None + More.

### 3.11 Custom Properties
- Lists all raw CSS custom properties on the element's rule, as name/value textarea pairs.
- Each property has a "Connect to variable" button and a context menu (rename, delete, reorder).
- **Add property** button: appends a new blank property row.
- Example observed: `margin: 0 auto`, `padding: 7rem 2rem 6rem` — properties the element had in the `<style>` block.

---

## 4. Left Panel — Settings Tab

Activated by clicking the second tab in the left panel ("Show Settings Panel", shortcut `D`). Displays element-level metadata distinct from CSS styling.

### 4.1 Content
- A multiline textbox labelled "Text alongside the children below".
- Sets a text node that appears alongside the element's children (i.e., inline text content of the element).

### 4.2 Settings Section (collapsible, expanded by default)

**Tag**
- Single-line textbox showing the current HTML tag name (e.g., `html`, `body`, `button`).
- Editable — changing the value changes the tag in the source file.

**class**
- Two icon buttons: "Write an expression" and "Insert data — a component prop, a CMS field".
- A plain textbox for the class attribute value.
- **Write an expression**: toggles the field into JS expression mode — a blue dot indicator appears and the placeholder becomes "Type, or insert data". Used for dynamic class binding (e.g., `{condition ? 'class-a' : 'class-b'}`).
- **Insert data**: binds a component prop or CMS field value to the attribute.

**style**
- Same "Write an expression" and "Insert data" buttons.
- A multiline textbox showing any inline `style` attribute content (e.g., `color: red;`).
- Editing here modifies the element's inline `style` attribute directly.

**Attributes**
- Lists all extra HTML attributes as `key = value` rows. Each row has a "Delete attribute" button.
- Example on `<html>`: `lang = en`.
- **Add attribute** button: reveals an inline two-field form — Name (pre-filled `data-attribute`) and Value (with "Type, or insert data" hint and a data-insert button). Pressing Escape after opening the form cancels without committing.

**Comment**
- Multiline textbox, placeholder "Note above this element…".
- Writes an HTML comment directly above the element in the source file.

### 4.3 Context-sensitive semantic fields

For semantically-typed elements, the Settings tab shows additional fields above the generic Settings section:

- **`<button>`**: exposes `type` (dropdown: submit/button/reset) and `disabled` (True/False toggle). Both support "Write an expression" and "Insert data".
- **`<a>`**: exposes `href` and `target`.
- Other elements with HTML semantic attributes (e.g., `<img>` would expose `src`, `alt`) follow the same pattern — the relevant attributes surface as editable controls rather than requiring the generic Attributes list.

---

## 5. Right Panel — Navigator Tab Strip

The right panel has a vertical tab strip of 11 tabs plus a Keyboard Shortcuts button.

### 5.1 Pages

The Pages tab manages all `.astro` files under `src/pages/`, reflecting Astro's file-system routing.

**Page list**: each page entry shows its route path (e.g., `index`, `blog/post-1`). Clicking a page switches the canvas to that page.

**Nested routes**: folder entries appear as collapsible groups. A folder containing a page named `index.astro` renders as the folder's index route.

**New page button** (`+`): creates a new page file. Opens an inline rename flow directly in the list.

**New folder button**: creates a new folder in the pages tree. An inline textbox appears with a default name. Pressing Enter commits the folder name. **Notable edge-case**: pressing Escape also commits the default name (e.g., `new-folder`) rather than cancelling — the folder is created and written to disk. This appears to be a bug; a subsequent "Delete folder" button + confirmation dialog is required to clean up.

**Layout assignment**: each page shows its assigned layout (if any) alongside the page name. Clicking allows selecting from available layouts.

**Delete folder / Delete page**: context buttons appear on hover. Deletion triggers a confirmation dialog before removing from disk.

### 5.2 Site Map

A canvas-based graph visualisation of the entire `src/pages/` route tree.

**Nodes**: each page route is a rectangular node labelled with its route path.

**Zoom controls**: `–` (zoom out), a percentage display (not editable), `+` (zoom in), and a **Fit** button that centres and scales the graph to fit all nodes within the panel viewport.

**Node interaction**: clicking a node navigates to that page and selects its root element, making it the active canvas target. The left panel and breadcrumb update accordingly.

**Read-only structure**: the graph is navigational only — nodes cannot be dragged or rearranged. The graph layout is auto-computed from the route tree.

### 5.3 Navigator

The Navigator tab is the default view. Shows the full DOM tree of the active page as a collapsible tree.

- **Tree items**: each DOM element appears as a row. The row shows the tag name and primary class.
- **Expand/collapse**: triangle button on each collapsible item.
- **Selection**: clicking a tree item selects that element (canvas scrolls to show it, Style panel updates).
- **Selected state**: the active item is highlighted in blue.
- **Tree structure observed** (for `index.astro`):
  ```
  Frontmatter  (0 imports)
  └ html
    ├ head
    └ body
      ├ nav
      ├ hero (section.hero)
      │ ├ h1
      │ ├ hero-sub (p.hero-sub)
      │ └ btn-primary (a.btn-primary)
      ├ features (section.features)
      ├ cta (section.cta)
      │ ├ h2
      │ ├ p
      │ └ btn-primary
      ├ footer
      └ style
  ```
- **Frontmatter node**: clicking opens the Frontmatter section (imports and frontmatter JS).
- **style node**: clicking selects the `<style>` block.

### 5.4 Layouts

Lists layout files from `src/layouts/`. Layouts are `.astro` files that wrap page content via Astro's `<slot />` mechanism.

**Layout list**: each layout appears as a named entry. Clicking opens/selects that layout in the canvas.

**New layout button**: creates a new layout `.astro` file with a scaffold (wrapping structure and a `<slot />`).

**Layout assignment**: layouts can be assigned to pages from the Pages tab. Assigned pages appear under each layout entry.

### 5.5 Components

Lists all `.astro` component files from `src/components/`.

**Two creation workflows**:
1. **New component** (`+` button): scaffolds a new `.astro` file containing a `<div>`, a `<style>` block, and a `<script>` block — the standard Astro component skeleton.
2. **Convert to component** (`⇧⌘A`): extracts the currently-selected canvas element into a new component file and replaces the original element with a component instance `<ComponentName />`.

**Unlink Component** (`⇧⌘U`): the inverse of Convert — replaces a component instance with the inline markup it represents.

**Component list**: clicking a component navigates the canvas to that component's definition file.

### 5.6 Framework

The Framework tab is Atom Crafter's built-in design-token system. It generates fluid CSS custom properties into `src/styles/framework.css`, which is auto-imported project-wide. Settings persist in `atomcrafter.framework.json` at the project root.

#### Global settings (Preferences category)
- **Root font size**: default 16px. Base for rem calculations.
- **Viewport range**: min 320px — max 1400px. The clamp() interpolation range for all fluid values.
- **Scale ratio**: Perfect Fourth (1.333) by default — controls the modular scale step multiplier.

#### Colors category

Six named groups: **Brand**, **Background**, **Text**, **Base**, **Neutral**, **Status**.

Each group contains one or more **base colors** (editable color swatches). Each base color auto-generates:
- Transparent variants
- N **shades** (progressively darker steps)
- N **tints** (progressively lighter steps)

All variants output as CSS custom properties, e.g., `--color-brand`, `--color-brand-shade-1`, `--color-brand-tint-2`.

"Add color" button appends a new base color to the active group.

#### Typography category

Controls the `--text-*` fluid type scale. Uses the same modular-scale engine.

- **Min base size** / **Max base size**: the `font-size` for the base step at min and max viewport widths.
- **Min scale ratio** / **Max scale ratio**: the multiplier per scale step at each viewport extreme.
- **Base step name**: the named index step designated as `m` (medium/base). Steps above and below are named by size (xs, s, m, l, xl, 2xl, etc.) and output as `--text-xs`, `--text-m`, `--text-2xl`, etc.
- All values are fluid `clamp()` expressions.

#### Spacing category

Controls the `--space-*` fluid spacing scale. Identical engine to Typography.

- Same Min/Max base size and scale ratio controls.
- Outputs `--space-xs`, `--space-m`, `--space-2xl`, etc.

#### Output

All generated tokens write to `src/styles/framework.css`. The file is regenerated on every change. Because it uses `clamp()`, no media queries are needed — values interpolate smoothly across the viewport range.

### 5.7 Integrations

Shortcut: `⌥I`.

Empty state message: **"Start the dev server to detect integrations."** The panel auto-detects installed Astro integrations (e.g., `@astrojs/tailwind`, `@astrojs/mdx`) by inspecting the running dev server. No manual configuration; detection is runtime-based.

### 5.8 Variables

Shortcut: `⌥V`.

Empty state message: **"No CSS custom properties found in this project's stylesheets."** The Variables panel scans all project stylesheets for CSS custom properties (`--var-name: value`) and surfaces them here as an editable list. When Framework tokens are in use, those properties would also appear here. On a project with no custom properties defined outside Framework, this panel is empty.

### 5.9 Assets

Shortcut: `J`.

A two-pane file browser for static assets, covering both `public/` (served as-is) and `src/` (processed by Vite).

**Per-folder actions**:
- **New folder** button: creates a subfolder inline.
- **Upload assets** button: opens the OS file picker; selected files are copied into the folder.

**Per-asset actions**:
- **Delete**: the only action on individual assets. Triggers a confirmation before removing from disk.

No rename, move, or preview actions observed. Assets are referenced in code by their path.

### 5.10 CMS

Shortcut: `⌥C`. Full label: "CMS Collections".

Manages Astro content collections — directories of Markdown/MDX/JSON entries in `src/content/`.

**Empty state**: "No content found in `src/`." with a blue **New collection** button.

**Create flow**: clicking "New collection" (either the header `+` button or the empty-state button) renders an inline text field labelled "Collection name" directly in the panel list — no modal dialog. Typing a name and pressing Enter creates the collection directory. Pressing Escape cancels the entry without creating anything.

**Collection list**: once created, collections appear as expandable entries. Each collection shows its entries; clicking an entry opens it.

### 5.11 History

Shortcut: `⌥H`. Shows the git history and working-tree status for the project. Four sub-tabs:

**Timeline**
- A chronological list of git commits.
- Each commit row shows the commit message, author, and relative timestamp.
- Two action buttons per commit:
  - **Preview this version** — checks out that commit to a temporary worktree and loads it in the canvas for read-only inspection.
  - **Take everything back to here** — destructive hard reset to that commit (requires confirmation).

**Files**
- A full project file-tree showing only files that have changed or been added since the last commit.
- Each file has a status tag: **Changed** or **New**.
- Observed on `claude.astro`: `src/pages/index.astro` (Changed), `atomcrafter.breakpoints.json` (New), `atomcrafter.framework.json` (New).

**Branches**
- Lists all local branches. Current branch has a checkmark.
- Each branch has **Merge** and **Delete** buttons (disabled on the active branch — tooltip: "You're on main — a branch can't be merged into itself").
- **New branch** textbox: type a name and press Enter to create and switch.

**Worktrees**
- Explains what git worktrees are and provides a UI to create one. Each worktree maps a branch to an isolated directory, allowing multiple branches to be open simultaneously.

---

## 12. Insert Element Palette (⌘E)

Triggered by `⌘E` or `⌘F`. Opens as a dark-themed centred modal dialog labelled "Insert element".

### 12.1 Search field
- Placeholder: "Search components, elements…". Typing filters all three lists simultaneously.

### 12.2 Filter tabs

**All results** — combined view: Astro components at top, then full HTML element list, then Other.

**Components** — only Astro framework components currently installed:
- `<Image>` — `astro:assets` (orange icon, optimised image component)
- `<Picture>` — `astro:assets` (orange icon, responsive picture component)
- User-created components from `src/components/` would appear here once created.

**Elements** — full alphabetical HTML element list: `<a>`, `<abbr>`, `<address>`, `<article>` … every standard HTML element. Selecting any element inserts it as a child of the currently-selected element immediately. Some elements (e.g., `<button>`) show a right-arrow (→) indicating sub-variants or presets.

**Other** — Astro/JSX special nodes:

| Name | Syntax hint | Purpose |
|---|---|---|
| Loop | `items.map` | `{items.map(item => …)}` — iterate a collection |
| Condition | `if / else` | Conditional rendering |
| Text | — | Bare text node |
| Comment | — | HTML comment |
| Code Expression | `{ }` | Inline JS expression `{…}` |
| Doctype | `<!doctype html>` | Document type declaration |
| Style Block | `<style>` | Scoped or global `<style>` element |
| Script Block | `<script>` | Client-side `<script>` element |

### 12.3 Insertion behaviour
- Clicking any item in the list **immediately closes the dialog and inserts the element** as a child of the currently-selected element.
- After insertion, the new element is selected in the canvas and its Settings panel opens showing semantic attributes for that element type.
- Pressing Escape closes the palette without inserting.

---

## 13. Right Panel Icon Strip

A narrow vertical strip of icon-only buttons on the far-right edge of the window (CSS class `ui-button is-icon`, role `tab`). This is an alternative navigation for the right panel — each icon opens the corresponding tab.

**Order (top to bottom)**:
1. Pages
2. Site Map
3. Navigator
4. Layouts
5. Components
6. Framework
7. Integrations
8. Variables
9. Assets
10. CMS
11. History
12. *(spacer / panel-specific action — e.g., "New collection" button when CMS is active)*
13. Keyboard Shortcuts *(at the very bottom, class `rail-btn-foot`)*

The active tab has the `is-active` CSS class applied. This strip is always visible regardless of which panel is open, providing one-click access to any panel without first clicking the tab row at the top of the panel.

The Keyboard Shortcuts button at the bottom (`rail-btn-foot`) is a permanent fixture — it is not a navigation tab but a help trigger (`⌘/`).

---

## 14. Keyboard Shortcuts

Opened via the bottom icon in the right rail, the `⌘/` shortcut, or the Tours button area. Also accessible via the **Command Palette** (`⌘K`), which shows the same commands in a searchable, executable list.

### PROJECT
| Action | Keys | Description |
|---|---|---|
| Open Project… | `⌘O` | Open a different project |
| Close Project | `⇧⌘W` | Return to the welcome screen |
| Commit | `⇧⌘G` | Commit all pending changes |

### EDITING
| Action | Keys | Description |
|---|---|---|
| Undo | `⌘Z` | Text field's own undo when focused, otherwise app history |
| Redo | `⇧⌘Z` / `⌘Y` | Redo last undone change |
| Copy | `⌘C` | Copy selected text or element |
| Paste | `⌘V` | Paste text or element onto canvas |
| **Copy Selection** | `⇧⌘C` | Copy the selection's file and line reference, **for pasting into an AI chat** |

### STRUCTURE
| Action | Keys | Description |
|---|---|---|
| Insert Element… | `⌘E` / `⌘F` | Open the insert palette |
| Convert to Component… | `⇧⌘A` | Extract element to component |
| Unlink Component | `⇧⌘U` | Replace component with inline markup |
| Edit Code | `Enter` | Open code dock on selection's frontmatter/style/script/markup |
| Delete Element | `Delete` / `Backspace` | Remove the selected element |
| Duplicate Element | `⌘D` | Duplicate in place |
| Back Out of Component | `Escape` | Step up one level after drilling into a component |

### DOCKS
| Action | Keys | Description |
|---|---|---|
| Toggle Terminal | `⌘J` / `Ctrl+\`` | Show/hide terminal dock |
| Toggle Code Dock | `⇧⌘J` | Show/hide code dock |
| Toggle Code Fullscreen | `⇧⌘Enter` | Expand/restore code dock to fill window |
| Exit Code Fullscreen | `Escape` | Restore from fullscreen |

### RIGHT PANEL
| Action | Keys | Description |
|---|---|---|
| Show Style Panel | `S` | Switch right panel to Style |
| Show Settings Panel | `D` | Switch right panel to Settings |
| Show Props Panel | `A` | Switch right panel to Props (component/layout nodes only) |
| Focus Selector Field | `⌘Enter` | Switch to Style and focus the selector add input |

### LEFT RAIL
| Action | Keys |
|---|---|
| Pages | `P` |
| Navigator | `Z` |
| Component Props | `K` |
| Layouts | `⇧L` |
| Components | `⇧A` |
| Assets | `J` |
| CMS | `⌥C` |
| Variables | `⌥V` |
| Framework | `⌥F` |
| Integrations | `⌥I` |
| Site Map | `⌥M` |
| History | `⌥H` |

### CANVAS
| Action | Keys | Description |
|---|---|---|
| Desktop | `1` | Snap to desktop width |
| Tablet portrait | `2` | 991px |
| Mobile landscape | `3` | 767px |
| Mobile portrait | `4` | 479px |
| All Breakpoints | `0` | Show all side by side |

### PREVIEW
| Action | Keys | Description |
|---|---|---|
| Preview Site | `⇧⌘V` | Enter interactive full-site preview |
| Open in Browser | `⇧⌘B` | Open in system browser |
| Reload Preview | `⌥R` | Reload the preview pane |
| Exit Preview | `Escape` | Return to editing |

### DEVELOPER *(internal dev tools)*
| Action | Keys | Description |
|---|---|---|
| Reload All Code | `⌘R` | Restart the whole app (main-process changes) |
| Reload Window Only | `⇧⌘R` | Reload just the renderer |
| Open Widget Catalogue | `⇧⌘K` | Dev-only widget catalogue in browser |
| Open Registry Browser | `⇧⌘B` | Browse registered style sections, panel views, and commands |
| Open Dependency Graph | `⇧⌘G` | Visualise module-import graph for `src/` and `electron/` with layer violations highlighted |

### HELP
| Action | Keys | Description |
|---|---|---|
| Keyboard Shortcuts | `⌘/` | Show/hide this panel |
| Open Tours Menu | `⇧⌘T` | Start or continue a guided tour |
| Command Palette | `⌘K` | Search and run any command |

---

**Notable design choices:**
- `⇧⌘C` ("Copy Selection") is explicitly described as "for pasting into an AI chat" — a deliberate AI-workflow integration point.
- The DEVELOPER section exposes internal architectural tooling (Registry Browser, Dependency Graph) that would normally be invisible to users — useful for understanding the app's own plugin/extension system.
- `⌘K` Command Palette renders the full command list in a searchable, interactive form — the same content as this panel but executable by selecting an item.
