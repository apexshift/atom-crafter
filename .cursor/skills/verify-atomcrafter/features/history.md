# History

History lists git commits for the repository that contains the open project. The tab is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `history-open` shows the History panel from its rail tab.
- `history-list` shows commit rows for the git root that contains the project.

## How to get to it (user POV)

- Run `open`, then choose the History tab on the manager rail. That rail is on the left. The tab’s accessible name is `History`.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until `tree "Page structure"` is present.

- **Open.** Choose the History tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "History"`. Snapshot `artifacts/history/open.aria.txt` and screenshot `artifacts/history/open.png`. `tab "History"` has `selected=true`. The heading is `History`. The panel contains `button "Timeline"` with `expanded=true`, commit buttons grouped by day, `button "Show older"`, and the collapsed sections `Files`, `Branches`, and `Worktrees`. Each commit button name is the subject, the author, the changed files, and the age, such as `… · electron-main/parse/pages.ts and 4 other files · 23 minutes ago`.

## Gotchas

- `.run/site` is not its own git repository. It sits inside the Atom Crafter checkout, and this panel lists that checkout’s commits. Do not require a particular commit subject. Those subjects change.
- Clicking a commit only expands its row. The row then shows `Preview this version` and `Take everything back to here`. Those two change what the canvas shows. Do not click either.
