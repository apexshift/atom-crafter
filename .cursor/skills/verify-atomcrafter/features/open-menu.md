# Open a project

Open a project lets a person see the other ways to open a site from the welcome screen. The menu contains Open from GitHub, which opens an in-app dialog.

## Sub-features

- `open-menu` opens the menu from the chevron beside Open Project….
- `open-github` shows the Open from GitHub menuitem.
- `open-github-dialog` opens the in-app dialog named Open from GitHub.

## How to get to it (user POV)

- On the welcome screen, choose the chevron beside Open Project…. Its accessible name is Other ways to open.
- Choose Open from GitHub in that menu.

## Driving it with control-atomcrafter

Preconditions:

- `doctor` reports `ok: true` and `welcomeButton: true`.
- The open menu is closed.

- **Open the menu.** Choose the chevron. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Other ways to open"`. A menu named `Open a project` appears.
- **GitHub item.** Read the menu. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser snapshot --aria --path artifacts/open-menu/menu.aria.txt`. The tree contains a `menuitem` named `Open from GitHub`.
- **Checking.** Choose that item. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role menuitem --name "Open from GitHub"`, then snapshot at once to `artifacts/open-menu/checking.aria.txt`. The dialog is named `Open from GitHub` and the body says `Checking GitHub CLI…`. There is no textbox yet. The dialog asks the GitHub CLI for the repo list as soon as it opens.
- **Fields.** Snapshot `artifacts/open-menu/dialog.aria.txt` and screenshot `artifacts/open-menu/dialog.png` once `Checking GitHub CLI…` is gone. When the list succeeds, the tree contains `combobox "Repository"` and a textbox named `owner/repo or GitHub URL`. The textbox is not named `Repository`. `button "Clone"` is disabled until a repository is chosen or the textbox has text. If the CLI is missing or signed out, the body is the error text and there is no textbox and no Clone button. Either result is the dialog working. Do not choose a repository.
- **Dismiss.** Choose Cancel. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Cancel"`. The dialog is gone and the `Open Project…` button is back. Confirm with a second snapshot at `artifacts/open-menu/closed.aria.txt`.

## Gotchas

- Choosing the face button `Open Project…` opens a native folder dialog. Use the chevron.
- This dialog does not handle Escape. Cancel closes it, and so does a mouse press on the overlay outside it. A snapshot that still contains a dialog named `Open from GitHub` means Cancel did not run.
- The dialog calls the GitHub CLI as soon as it opens. Do not type a repository and do not choose Clone. Clone asks for a folder and then clones.
