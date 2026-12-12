# Tours

Tours lists guided walkthroughs in a manager footer panel above Keyboard Shortcuts. Getting Started starts after `open`, when a page is open, and a fresh profile shows a coach mark. Dismiss does not mark the tour complete. Done on the last step does. The Tours tab itself is closed when the editor first opens. Structure is the selected tab.

## Sub-features

- `tours-dismiss` closes a visible Getting Started coach mark when one is present.
- `tours-open` shows the Tours panel from its footer tab.
- `tours-list` lists Getting Started and the disabled stub tours.
- `tours-walk` walks Getting Started. Step 3 opens the Insert palette, and step 6 opens the code dock. Done closes the dock.

## How to get to it (user POV)

- Choose the Tours tab on the manager rail footer. That rail is on the left. The tab’s accessible name is `Tours`. It sits above the Keyboard Shortcuts button.
- With a project open, press `Shift+Cmd+T` on macOS or `Shift+Ctrl+T` on Windows and Linux. The registry binding is `Shift+CmdOrCtrl+T`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Tours tab is not selected. Structure is selected after `open`.
- The page has finished loading. Snapshot until the Structure tree is present, and until `Installing dependencies` is gone.

- **Dismiss.** On a fresh profile the coach mark is open. Snapshot once. When the tree contains `button "Dismiss tour"`, run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Dismiss tour"`. Dismiss does not write a checkmark.
- **Open.** Choose the Tours tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Tours"`. The tab is selected and a heading `Tours` appears.
- **List.** Confirm the catalog. Snapshot `artifacts/tours/open.aria.txt` and screenshot `artifacts/tours/open.png`. The snapshot contains `tab "Tours"` with `selected=true`, `heading "Tours"`, a button whose name includes `Getting Started`, a disabled button whose name includes `Styling & Design Tokens`, and the button `Reset all tours`. Prefer the Getting Started description text `A guided introduction` as list proof. Do not click Getting Started or Reset all tours in this slice.
- **Walk.** Click the Getting Started row. Snapshot each step, then click `Next →`. At step 3 the Insert palette is open. At step 4 it is closed. At step 6 the titlebar button is `Hide Code`. Click `Done`. The coach mark is gone and the button is `Show Code` again. Done marks the tour complete, so the row reads `✓ Getting Started`, and the next `open` shows no `Dismiss tour` button.

## Gotchas

- The Tours control is a `tab`, not a `button`. The heading inside the panel is also named `Tours`. `click` targets `role tab`.
- Tours sits in the rail footer above Keyboard Shortcuts. It is not in a rail group with Pages or Layouts.
- A fresh `launch` does not finish Getting Started on the welcome screen. After `open`, the dismiss control is a button named `Dismiss tour`. After a walk ends in Done, `open` no longer starts the tour, because completion lives in the profile's localStorage. Run `cleanup` and `launch` to see the coach mark again.
- Stub tours have empty step lists and stay `disabled`. Styling & Design Tokens is the representative stub. Do not treat a disabled stub as a failed open.
- Getting Started starts a multi-step coach overlay. Do not click that list row in this slice.
- Reset all tours clears completion in localStorage. It does not write under `.run/site`. Skip it here.
- Clicking the selected Tours tab again collapses the panel. Do not click it a second time before the first snapshot.
- The shortcut is `Shift+CmdOrCtrl+T`. Do not count that keypress as this feature while a text field is focused.
