# CMS

CMS lists JSON and JavaScript data under `src/`, Astro content collections, and WordPress sources. The disposable site has none of those. The tab is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `cms-open` shows the CMS panel from its rail tab.
- `cms-empty` shows the empty state when JSON data, content collections, and WordPress sources are all absent.

## How to get to it (user POV)

- Run `open`, then choose the CMS tab on the manager rail. That rail is on the left. The tab’s accessible name is `CMS`.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until `tree "Page structure"` is present.

- **Open.** Choose the CMS tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "CMS"`. Snapshot `artifacts/cms/open.aria.txt` and screenshot `artifacts/cms/open.png`. `tab "CMS"` has `selected=true`. The heading is `CMS Collections`. The panel contains `No content found in` and a button named `New collection`. Do not click New collection.

## Gotchas

- The CMS control is a `tab`. The heading is `CMS Collections`, not `CMS`.
- New collection creates project content. This journey stops at the empty list.
- The empty panel has two buttons named `New collection`: the icon button in the panel head and the button in the empty state. A click by that name needs `--index`.
- JSON group and collection rows are `div`s with no role, so `click --role` cannot reach them (#1275). A journey past the empty state has to seed `src/data/*.json` after the page settles, because a file written during `open` does not show until the next `.json` change (#1274).
- The generated site uses Astro 5, so a content collection with a `schema` reads as unreadable (#1277). Entry create, rename, and delete still work on a glob collection.
