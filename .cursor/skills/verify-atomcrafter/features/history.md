# History

History lists git commits for the repository that contains the open project. The tab is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `history-open` shows the History panel from its rail tab.
- `history-list` shows commit rows for the project's own repository.
- `history-no-repo` shows the not-tracking state, and the title bar offers `Initialize Git`, when the project folder is not the top of its own repository.
- `history-show-older` appends the next page of 30 commits.
- `git-commit-shortcut` commits once per ⌘⇧G from the branch chip in the title bar.

## How to get to it (user POV)

- Run `open`, then choose the History tab on the manager rail. That rail is on the left. The tab’s accessible name is `History`.

## Driving it with control-atomcrafter

Preconditions:

- `open` has finished and `doctor` reports `editorButton: true`.
- The page has finished loading. Snapshot until `tree "Page structure"` is present.

- **Open.** Choose the History tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "History"`. Snapshot `artifacts/history/open.aria.txt` and screenshot `artifacts/history/open.png`. `tab "History"` has `selected=true`. The heading is `History`. `.run/site` has no repository of its own yet, so the panel holds one paragraph that starts `This project isn’t tracking its history yet`, and the title bar has `button "Initialize Git"`. It never lists the Atom Crafter checkout's commits or names its branch.

- **Own repository.** The next steps commit. They must commit to a throwaway repository, never to this checkout. In `.run/site`, run `git init -b main`, set `user.name` and `user.email` with `git config`, write a `.gitignore` with `node_modules`, `.astro`, and `dist`, then add and commit everything. Add 39 more commits, such as one per write to `log.txt`, so the site has 40.
- **Commit shortcut.** Change a file in `.run/site` and wait 16 seconds. The chip polls `git:info` every 15 seconds. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser press --key "Meta+Shift+G"`. `git log` in `.run/site` gains one `Update from AtomCrafter` commit. Change the file again and wait 35 seconds without a keypress. `git log` gains nothing and `git status --short` still lists the file.
- **Commit picker.** Click `button "main"`, then `button "Choose what to commit…"`. Snapshot `artifacts/git-chip/picker.aria.txt`. The changed file is a checked checkbox and the button reads `Commit 1 file`. Press Escape to close.
- **Show older.** The commit reloads the timeline, which now lists the site's commits. The panel contains `button "Timeline"` with `expanded=true`, commit buttons grouped by day, and the collapsed sections `Files`, `Branches`, and `Worktrees`. Each commit button name is the subject, the author, the changed files, and the age. Snapshot until it shows 30 rows and `button "Show older"`. Click `Show older`. Snapshot `artifacts/history/show-older.aria.txt`. The timeline holds every commit down to the first, and `Show older` is gone.

## Gotchas

- The timeline reloads when the branch or `head` in the git store changes. Switching tabs does not remount it. A repository created under an open project is not read until a commit from the chip refreshes the store.

- `.run/site` sits inside the Atom Crafter checkout, in a folder its `.gitignore` excludes. Git runs with `GIT_CEILING_DIRECTORIES` set to the folder above the project (`electron-main/git/git.ts`), so it never finds that checkout's `.git`. Until `.run/site` has its own repository, every git feature reports none.
- Clicking a commit only expands its row. The row then shows `Preview this version` and `Take everything back to here`. Those two change what the canvas shows. Do not click either.
