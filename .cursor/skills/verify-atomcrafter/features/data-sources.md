# Data Sources

Data Sources lists WordPress sources for the open project. The disposable site has none. The tab is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `data-sources-open` shows the Data Sources panel from its rail tab.
- `data-sources-empty` shows the empty state for a site with no sources.

## How to get to it (user POV)

- Run `open`, then choose the Data Sources tab on the manager rail. That rail is on the left. The tab’s accessible name is `Data Sources`.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until `tree "Page structure"` is present.

- **Open.** Choose the Data Sources tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Data Sources"`. Snapshot `artifacts/data-sources/open.aria.txt` and screenshot `artifacts/data-sources/open.png`. `tab "Data Sources"` has `selected=true`. The heading is `Data Sources`. The panel contains `No data sources configured.`

## Gotchas

- The control is a `tab`. The heading matches the tab name.
- Adding a source needs a WordPress endpoint. This journey stops at the empty state.
- The empty panel has two buttons named `Add WordPress source`: the icon button in the panel head and the button in the empty state. A click by that name needs `--index`.
