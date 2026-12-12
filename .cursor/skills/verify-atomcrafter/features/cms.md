# CMS

CMS lists JSON and JavaScript data under `src/`, Astro content collections, and WordPress sources. The disposable site has none of those. The tab is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `cms-open` shows the CMS panel from its rail tab.
- `cms-empty` shows the empty state when JSON data, content collections, and WordPress sources are all absent.
- `cms-keyboard` opens a JSON collection, picks an item, and opens the new-field dialog by keyboard alone.
- `cms-schema` reads an Astro 5 collection schema and shows its fields.
- `cms-external` refreshes an open content collection when its entry files change outside the app, and keeps the selected entry.

## How to get to it (user POV)

- Run `open`, then choose the CMS tab on the manager rail. That rail is on the left. The tab’s accessible name is `CMS`.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until `tree "Page structure"` is present.

- **Open.** Choose the CMS tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "CMS"`. Snapshot `artifacts/cms/open.aria.txt` and screenshot `artifacts/cms/open.png`. `tab "CMS"` has `selected=true`. The heading is `CMS Collections`. The panel contains `No content found in` and a button named `New collection`. Do not click New collection.
- **Keyboard.** Straight after `open` returns, write `.run/site/src/data/team.json` as `[{ "name": "Ada Lovelace", "role": "Engineer" }, { "name": "Grace Hopper", "role": "Admiral" }]`. Choose the CMS tab, which focuses it. Press `Tab` until the snapshot shows `button "data 1 collection" focused=true`, then press `Enter`. The heading is `data`. Press `Tab` to `button "Team 2 items"` and press `Enter`. The items are `button "Ada Lovelace"` and `button "Grace Hopper"`. Tab to `Grace Hopper` and press `Enter`. The fields are `textbox "Name"` with `Grace Hopper` and `textbox "Role"` with `Admiral`. Press `Shift+Tab` back to `button "Collection settings"` and press `Enter`, then Tab to `button "Add field"` and press `Enter`. The snapshot has `dialog "Choose a field type" modal=true`. Tab to `button "Text A short line"` and press `Enter`. The snapshot has `dialog "New Text field" modal=true` with a focused `textbox "Name"`. `Escape` closes it. Proof is under `artifacts/cms-a11y/`.
- **External.** After `open`, write `.run/site/src/content.config.ts` with a `notes` collection on `glob({ pattern: '**/*.md', base: './src/content/notes' })`, and write `first-note.md`, `untitled-1.md`, and `untitled-2.md` there with a `title` in the frontmatter. Run `open` again. Choose the CMS tab, then `button "Content collections 1 collection"`, then `button "Notes 3 entries"`, then `option "Untitled 2"`. Write `from-disk.md` from the shell. Within 3 seconds the listbox `Notes entries` holds `option "From disk"`, and `option "Untitled 2"` still has `selected=true`. Rewrite the title in `untitled-2.md`. The option and `textbox "Title"` show the new title, still selected. Proof is under `artifacts/issue-1276/`.

- **Schema.** After `open`, write `.run/site/src/content.config.ts` with a `posts` collection on `glob({ pattern: '**/*.md', base: './src/content/posts' })` whose `schema` has `title: z.string().min(3).max(120)`, `pubDate: z.coerce.date()`, `author: reference('authors')`, and `category: z.enum(['news', 'engineering'])`. Write `hello-astro-5.md` there with those keys. Run `open` again once `node_modules/astro` exists. Choose the CMS tab, then `button "Content collections 1 collection"`. The collection is `button "Posts 1 entry"`. Choose it, then `option "Hello Astro 5"`. The form has `textbox "Title *"` with `Hello Astro 5`, and the hint `3–120 characters`. Proof is under `artifacts/issue-1277/`.

## Gotchas

- The CMS control is a `tab`. The heading is `CMS Collections`, not `CMS`.
- New collection creates project content. This journey stops at the empty list.
- The empty panel has two buttons named `New collection`: the icon button in the panel head and the button in the empty state. A click by that name needs `--index`.
- A journey past the empty state can seed `src/data/*.json` straight after `open` returns.
- The snapshot root always reads `focused=true`. Look for the second focused node.
- Choosing the CMS tab while it is selected closes the panel.
- The generated site uses Astro 5, which ships Zod 3. A collection with a `schema` lists its entry count, not `unreadable`. Proof is under `artifacts/issue-1277/`.
- A content config written after the first `open` lists no collection until `open` runs again.
