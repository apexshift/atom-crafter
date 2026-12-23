// The shortcut registry (#147): the one place an accelerator string is written.
//
// Both processes read this file directly — `require(esm)` from the CommonJS main
// process, a plain import from the Vite renderer — so there is no IPC round trip
// and no second copy to drift. That is why it lives in a top-level `shared/`
// tree rather than in `src/`: `src/` is not in `build.files`, so a registry
// there resolves in dev and throws on launch in a packaged build.
//
// It holds data and nothing else. Anything needing a `KeyboardEvent`, platform
// detection, or the checks over this data lives renderer-side in
// `src/shortcuts/`, which is not packaged — `validateRegistry` is a development
// check and has no business shipping to a user.
//
// Entries are **commands, not combinations**. Redo is one command with two
// bindings; the four breakpoint keys are four commands, because their bindings
// are not interchangeable (CONTEXT.md, **Command**).

/**
 * A single user-facing command that has one or more key bindings.
 */
export interface Shortcut {
  /** camelCase, aligned with `MenuChannel` where they overlap. */
  id: string;
  /** Menu-ready text, verbatim — title case, ellipsis included. */
  label: string;
  /** One sentence, for the shortcuts panel. */
  description: string;
  /** Electron accelerator strings. `keys[0]` is the primary binding. */
  keys: readonly string[];
  /** An id from `CATEGORIES`. */
  category: string;
  /** Polarity-tagged terms from the closed vocabulary. Absent means unscoped. */
  scope?: string[];
  /** Present only on commands that exist in dev builds. */
  devOnly?: boolean;
}

/**
 * A group of commands, for display. Ordered; the shortcuts panel renders them in
 * this order and regroups the flat array at render time.
 *
 * `help` is listed with no commands under it yet. Its only member is
 * `showShortcuts` (`⌘/`), which opens the shortcuts panel — and the registry and
 * the code implementing it ship as one unit, so the entry lands with the panel
 * (#123) rather than sitting here describing a key that does nothing.
 */
export const CATEGORIES: { id: string; label: string }[] = [
  { id: 'project', label: 'Project' },
  { id: 'editing', label: 'Editing' },
  { id: 'structure', label: 'Structure' },
  { id: 'docks', label: 'Docks' },
  { id: 'rightPanel', label: 'Right Panel' },
  { id: 'leftRail', label: 'Left Rail' },
  { id: 'canvas', label: 'Canvas' },
  { id: 'preview', label: 'Preview' },
  { id: 'developer', label: 'Developer' },
  { id: 'help', label: 'Help' },
];

/**
 * Every command in the app, flat and in `CATEGORIES` order.
 *
 * On `scope`: it says what could let two commands **hear** the same key, never
 * what either would do with it. A node being selected, the page being editable,
 * the clipboard holding something — that is **applicability**, it lives in the
 * handler, and it can never excuse a collision.
 *
 * Modifier order is transcribed as each source wrote it, inconsistencies and
 * all (`Shift+CmdOrCtrl+W` beside `CmdOrCtrl+Shift+A`). Electron treats the
 * order as insignificant and so does the check over this data; normalising by
 * hand here would only hide that the comparison has to.
 */
export const SHORTCUTS: Shortcut[] = [
  // `project` — the first two are menu-delivered, so unscoped: the native menu
  // consumes the key before the DOM sees it, under every condition.
  // `gitCommit` is renderer-delivered; `!modal` stands it down when a dialog is open.
  {
    id: 'openProject',
    label: 'Open Project…',
    description: 'Open a different project.',
    keys: ['CmdOrCtrl+O'],
    category: 'project',
  },
  {
    id: 'closeProject',
    label: 'Close Project',
    description: 'Close the current project and return to the welcome screen.',
    keys: ['Shift+CmdOrCtrl+W'],
    category: 'project',
  },
  {
    id: 'gitCommit',
    label: 'Commit',
    description: 'Commit all pending changes with the current commit message (or a default).',
    keys: ['CmdOrCtrl+Shift+G'],
    category: 'project',
    scope: ['!modal'],
  },
  // Mode toggle (#590): renderer-delivered. No `not-in-code-editor` — must be
  // heard while Monaco / the code dock has focus. Applicability (project open)
  // lives in the Compositor handler.
  {
    id: 'toggleIdeMode',
    label: 'Toggle IDE Mode',
    description: 'Switch between Visual mode and IDE mode.',
    keys: ['CmdOrCtrl+\\'],
    category: 'project',
    scope: ['!modal'],
  },
  // IDE buffer save (#591): disk write for the active Monaco buffer. Heard in
  // IDE even when the editor has focus (no not-in-code-editor). Applicability
  // (IDE mode + active buffer) lives in the Compositor handler.
  {
    id: 'saveIdeBuffer',
    label: 'Save File',
    description: 'Save the active IDE file, or apply unapplied code-dock edits in Visual mode.',
    keys: ['CmdOrCtrl+S'],
    category: 'project',
    scope: ['!modal'],
  },
  // IDE Problems panel toggle (#604): matches VS Code's ⌘⇧M binding. Heard in
  // IDE even when Monaco has focus. Applicability (IDE mode) lives in the handler.
  {
    id: 'toggleProblemsPanel',
    label: 'Toggle Problems Panel',
    description: 'Show or hide the Problems panel in IDE mode.',
    keys: ['CmdOrCtrl+Shift+M'],
    category: 'docks',
    scope: ['!modal'],
  },

  // `editing` — the first four are unscoped because they are heard everywhere
  // and then *routed*: a focused field is handed back its own undo, copy and
  // paste. That routing is behaviour, not scope; the command hears the key
  // either way.
  {
    id: 'undo',
    label: 'Undo',
    description:
      "Undo the last change. A Style panel token value field or the raw CSS view uses the app history. Any other focused text field uses its own.",
    keys: ['CmdOrCtrl+Z'],
    category: 'editing',
  },
  {
    id: 'redo',
    label: 'Redo',
    description: 'Redo the last undone change.',
    keys: ['Shift+CmdOrCtrl+Z', 'CmdOrCtrl+Y'],
    category: 'editing',
  },
  {
    id: 'copy',
    label: 'Copy',
    description: 'Copy the selected text, or the selected element when no text is selected.',
    keys: ['CmdOrCtrl+C'],
    category: 'editing',
  },
  { id: 'cut', label: 'Cut', description: 'Cut the selected text, or the selected elements when no text is selected.', keys: ['CmdOrCtrl+X'], category: 'editing' },
  {
    id: 'paste',
    label: 'Paste',
    description: 'Paste text, or the copied element onto the canvas.',
    keys: ['CmdOrCtrl+V'],
    category: 'editing',
  },
  {
    id: 'copySelection',
    label: 'Copy Selection',
    description: "Copy the selection's file and line reference, for pasting into an AI chat.",
    keys: ['Shift+CmdOrCtrl+C'],
    category: 'editing',
  },

  // `structure`
  {
    id: 'insert',
    label: 'Insert Element…',
    description: 'Open the insert palette.',
    keys: ['CmdOrCtrl+E'],
    category: 'structure',
    scope: ['!cms', 'not-in-code-editor', '!preview'],
  },
  { id: 'focusStructureSearch', label: 'Search Structure', description: 'Focus the Structure search field.', keys: ['CmdOrCtrl+F'], category: 'structure', scope: ['!cms', 'not-in-code-editor', '!preview'] },
  {
    id: 'makeComponent',
    label: 'Convert to Component…',
    description: 'Turn the selected element into a reusable component.',
    keys: ['CmdOrCtrl+Shift+A'],
    category: 'structure',
    scope: ['!cms', 'not-in-code-editor'],
  },
  {
    id: 'unlinkComponent',
    label: 'Unlink Component',
    description: 'Replace the selected component with the markup it stands for.',
    keys: ['CmdOrCtrl+Shift+U'],
    category: 'structure',
    scope: ['!cms', 'not-in-code-editor'],
  },
  {
    id: 'editCodeForSelection',
    label: 'Edit Code',
    description: "Open the code dock on the selection's frontmatter, style, script, or markup.",
    keys: ['Enter'],
    category: 'structure',
    scope: ['!cms', 'not-in-text-field', 'not-in-code-editor', 'not-on-activatable'],
  },
  {
    id: 'deleteElement',
    label: 'Delete Element',
    description: 'Remove the selected element.',
    keys: ['Delete', 'Backspace'],
    category: 'structure',
    scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'duplicateElement',
    label: 'Duplicate Element',
    description: 'Duplicate the selected element in place.',
    keys: ['CmdOrCtrl+D'],
    category: 'structure',
    scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'],
  },
  { id: 'renameLabel', label: 'Rename Label', description: 'Rename the selected Structure row label in place.', keys: ['F2'], category: 'structure', scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'] },
  { id: 'hideElement', label: 'Hide Element', description: 'Toggle hide on the selected Structure element.', keys: ['CmdOrCtrl+Shift+H'], category: 'structure', scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'] },
  { id: 'moveStructureUp', label: 'Move Up', description: 'Move the selected Structure row before its previous sibling.', keys: ['CmdOrCtrl+Shift+Up'], category: 'structure', scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'] },
  { id: 'moveStructureDown', label: 'Move Down', description: 'Move the selected Structure row after its next sibling.', keys: ['CmdOrCtrl+Shift+Down'], category: 'structure', scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'] },
  { id: 'moveStructureOut', label: 'Move Out', description: 'Lift the selected Structure row out of its parent.', keys: ['CmdOrCtrl+Shift+Left'], category: 'structure', scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'] },
  { id: 'moveStructureIn', label: 'Move In', description: 'Drop the selected Structure row into the previous sibling.', keys: ['CmdOrCtrl+Shift+Right'], category: 'structure', scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'] },
  { id: 'wrapInDiv', label: 'Wrap in Div', description: 'Wrap the selected Structure elements in a Div.', keys: ['CmdOrCtrl+Alt+G'], category: 'structure', scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'] },
  {
    id: 'backOutOfComponent',
    label: 'Back Out of Component',
    description: 'Step back up one level after drilling into a component.',
    keys: ['Escape'],
    category: 'structure',
    scope: ['drilled-in', '!preview', '!modal', '!code-fullscreen', 'not-in-text-field'],
  },
  {
    id: 'clearSelection',
    label: 'Deselect',
    description: 'Clear the selected elements.',
    keys: ['Escape'],
    category: 'structure',
    scope: ['!preview', '!modal', '!code-fullscreen', '!drilled-in', 'not-in-text-field'],
  },

  // `docks` — the two toggles are deliberately unscoped. Their modifiers mean
  // they are meant to work with a text field or the dock itself focused, which
  // is what the listener they replace says it intends.
  {
    id: 'toggleTerminal',
    label: 'Toggle Terminal',
    description: 'Show or hide the terminal dock.',
    keys: ['CmdOrCtrl+J', 'Ctrl+`'],
    category: 'docks',
  },
  {
    id: 'toggleCodeDock',
    label: 'Toggle Code Dock',
    description: 'Show or hide the code dock.',
    keys: ['CmdOrCtrl+Shift+J'],
    category: 'docks',
  },
  {
    id: 'toggleCodeFullscreen',
    label: 'Toggle Code Fullscreen',
    description: 'Expand the open code dock to fill the window, or restore it.',
    keys: ['CmdOrCtrl+Shift+Enter'],
    category: 'docks',
    scope: ['code-dock'],
  },
  {
    id: 'exitCodeFullscreen',
    label: 'Exit Code Fullscreen',
    description: 'Restore the code dock from fullscreen.',
    keys: ['Escape'],
    category: 'docks',
    scope: ['code-fullscreen', '!preview', '!modal'],
  },

  // `rightPanel`
  {
    id: 'showStylePanel',
    label: 'Show Style Panel',
    description: 'Switch the right panel to Style.',
    keys: ['S'],
    category: 'rightPanel',
    scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'showSettingsPanel',
    label: 'Show Settings Panel',
    description: 'Switch the right panel to Settings.',
    keys: ['D'],
    category: 'rightPanel',
    scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'showPropsPanel',
    label: 'Show Props Panel',
    description: 'Switch the right panel to Props (component/layout nodes only).',
    keys: ['A'],
    category: 'rightPanel',
    scope: ['!cms', 'not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'focusSelectorField',
    label: 'Focus Selector Field',
    description: 'Switch to the Style panel and focus the selector add input (add a class or selector).',
    keys: ['CmdOrCtrl+Enter'],
    category: 'rightPanel',
    scope: ['!cms', 'not-in-code-editor'],
  },

  // `leftRail` — bare letters, so every one of them stands down while typing.
  // CodeMirror is `contentEditable` and `not-in-text-field` already catches it;
  // `not-in-code-editor` is declared as well because the stand-down is meant
  // rather than incidental, and the matcher should enforce the intent even if
  // the other predicate is rewritten.
  {
    id: 'togglePagesPanel',
    label: 'Pages',
    description: 'Show or hide the Pages panel.',
    keys: ['P'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleStructurePanel',
    label: 'Structure',
    description: 'Show or hide the Structure panel.',
    keys: ['Z'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'togglePropSchemaPanel',
    label: 'Component Props',
    description: 'Show or hide the Component Props panel while a component or layout definition is open.',
    keys: ['K'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleLayoutsPanel',
    label: 'Layouts',
    description: 'Show or hide the Layouts panel.',
    keys: ['Shift+L'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleComponentsPanel',
    label: 'Components',
    description: 'Show or hide the Components panel.',
    keys: ['Shift+A'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleAssetsPanel',
    label: 'Assets',
    description: 'Show or hide the Assets panel.',
    keys: ['J'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleCmsPanel',
    label: 'CMS',
    description: 'Show or hide the CMS panel.',
    keys: ['Alt+C'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleVariablesPanel',
    label: 'Variables',
    description: 'Show or hide the Variables panel.',
    keys: ['Alt+V'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleDesignSystemPanel',
    label: 'Design System',
    description: 'Show or hide the Design System panel.',
    keys: ['Alt+D'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor', 'design-system'],
  },
  {
    id: 'toggleDataSourcesPanel',
    label: 'Data Sources',
    description: 'Show or hide the Data Sources panel.',
    keys: ['Alt+S'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },
  {
    id: 'toggleHistoryPanel',
    label: 'History',
    description: 'Show or hide the History panel.',
    keys: ['Alt+H'],
    category: 'leftRail',
    scope: ['not-in-text-field', 'not-in-code-editor'],
  },

  // `canvas` — `!preview` is declared rather than relied upon: these keys are
  // dead during preview only because the preview iframe swallows the keypress,
  // which is a fact about focus and one iframe change away from being false.
  {
    id: 'showDesktopBreakpoint',
    label: 'Desktop',
    description: 'Show the canvas at desktop width.',
    keys: ['1'],
    category: 'canvas',
    scope: ['not-in-text-field', 'not-in-code-editor', '!preview'],
  },
  {
    id: 'showTabletBreakpoint',
    label: 'Tablet portrait',
    description: 'Show the canvas at tablet portrait width (991px).',
    keys: ['2'],
    category: 'canvas',
    scope: ['not-in-text-field', 'not-in-code-editor', '!preview'],
  },
  {
    id: 'showMobileLandscapeBreakpoint',
    label: 'Mobile landscape',
    description: 'Show the canvas at mobile landscape width (767px).',
    keys: ['3'],
    category: 'canvas',
    scope: ['not-in-text-field', 'not-in-code-editor', '!preview'],
  },
  {
    id: 'showMobilePortraitBreakpoint',
    label: 'Mobile portrait',
    description: 'Show the canvas at mobile portrait width (479px).',
    keys: ['4'],
    category: 'canvas',
    scope: ['not-in-text-field', 'not-in-code-editor', '!preview'],
  },
  {
    id: 'showAllBreakpoints',
    label: 'All Breakpoints',
    description: 'Show every breakpoint at once, side by side.',
    keys: ['0'],
    category: 'canvas',
    scope: ['not-in-text-field', 'not-in-code-editor', '!preview'],
  },
  {
    id: 'toggleInteraction',
    label: 'Interaction',
    description: 'Let the previewed page receive the pointer.',
    keys: ['I'],
    category: 'canvas',
    scope: ['not-in-text-field', 'not-in-code-editor', '!preview'],
  },

  // `preview`
  {
    id: 'enterPreview',
    label: 'Preview Site',
    description: 'Enter interactive full-site preview.',
    keys: ['CmdOrCtrl+Shift+V'],
    category: 'preview',
    scope: ['!preview', '!modal'],
  },
  {
    id: 'openInBrowser',
    label: 'Open in Browser',
    description: 'Open the current page in the default browser.',
    keys: ['CmdOrCtrl+Shift+B'],
    category: 'preview',
    scope: ['!modal'],
  },
  {
    id: 'reloadPreview',
    label: 'Reload Preview',
    description: 'Reload the preview pane.',
    keys: ['Alt+R'],
    category: 'preview',
    scope: ['!modal'],
  },
  {
    id: 'exitPreview',
    label: 'Exit Preview',
    description: 'Leave interactive preview and return to editing.',
    keys: ['Escape'],
    category: 'preview',
    scope: ['preview', '!modal'],
  },

  // `help`
  {
    id: 'showShortcuts',
    label: 'Keyboard Shortcuts',
    description: 'Show or hide the keyboard shortcuts panel.',
    keys: ['CmdOrCtrl+/'],
    category: 'help',
    // No scope terms, deliberately: this command must be hearable while a modal
    // dialog is open because it toggles one. Refusing to open on top of another
    // dialog is an applicability condition in the handler, not a scope term.
  },
  {
    id: 'showTours',
    label: 'Tours',
    description: 'Show or hide the Tours panel.',
    keys: ['Shift+CmdOrCtrl+T'],
    category: 'help',
    // No scope terms — same reasoning as showShortcuts: must be reachable
    // everywhere, including while a modal is open.
  },
  {
    id: 'commandPalette',
    label: 'Command Palette',
    description: 'Open the command palette to search and run any command.',
    keys: ['CmdOrCtrl+K'],
    category: 'help',
    // No scope terms — same reasoning as showShortcuts: must be reachable
    // everywhere, including while a modal is open.
  },

  // `developer` — menu-delivered, and installed only in dev builds. `devOnly`
  // is a visibility flag and never a scope one: these accelerators are reserved
  // in production too, so nothing else may claim ⌘R or ⇧⌘R.
  {
    id: 'reloadAllCode',
    label: 'Reload All Code',
    description: 'Restart the whole app so main-process changes take effect.',
    keys: ['CmdOrCtrl+R'],
    category: 'developer',
    devOnly: true,
  },
  {
    id: 'reloadWindow',
    label: 'Reload Window Only',
    description: 'Reload just the renderer.',
    keys: ['Shift+CmdOrCtrl+R'],
    category: 'developer',
    devOnly: true,
  },
];

/**
 * Every command by id.
 */
export const BY_ID: Record<string, Shortcut> = Object.fromEntries(
  SHORTCUTS.map((command) => [command.id, command])
);

export const MANAGER_MENU_IDS = [
  'togglePropSchemaPanel',
  'togglePagesPanel',
  'toggleStructurePanel',
  'toggleLayoutsPanel',
  'toggleComponentsPanel',
  'toggleVariablesPanel',
  'toggleDesignSystemPanel',
  'toggleAssetsPanel',
  'toggleCmsPanel',
  'toggleDataSourcesPanel',
  'toggleHistoryPanel',
  'showTours',
] as const;

export type ManagerMenuId = (typeof MANAGER_MENU_IDS)[number];

export const INSPECTOR_MENU_IDS = [
  'showPropsPanel',
  'showStylePanel',
  'showSettingsPanel',
] as const;

export type InspectorMenuId = (typeof INSPECTOR_MENU_IDS)[number];

/**
 * A command's primary binding — `keys[0]`, the one the native menu and the
 * shortcut tooltip show.
 *
 * Throws on an unknown id rather than returning undefined: every caller is
 * building a menu item or a tooltip out of the answer, so a typo should fail
 * where it is written and not render a menu item with no accelerator on it.
 */
export function acceleratorFor(id: string): string {
  const command = BY_ID[id];
  if (!command) {
    throw new Error(`acceleratorFor("${id}"): no such command in the shortcut registry. Ids are the registry's own, listed in shared/shortcuts/registry.ts — check the spelling, or add the command before asking for its accelerator.`);
  }
  const primary = command.keys[0];
  if (primary === undefined) {
    throw new Error(`acceleratorFor("${id}"): registry entry has no bindings in "keys".`);
  }
  return primary;
}
