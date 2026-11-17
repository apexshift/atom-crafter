# Tours

Tours lists guided walkthroughs in a manager footer panel above Keyboard Shortcuts. Fresh user-data can auto-start Getting Started. The Tours tab itself is closed when the editor first opens. Navigator is the selected tab.

## Sub-features

- `tours-dismiss` closes a visible Getting Started coach mark when one is present.
- `tours-open` shows the Tours panel from its footer tab.
- `tours-list` lists Getting Started and the disabled stub tours.

## How to get to it (user POV)

- Run `open`. Getting Started may start on first launch while the completion store is empty.
- Choose the Tours tab on the manager rail footer. That rail is on the right. The tab’s accessible name is `Tours`. It sits above the Keyboard Shortcuts button.
- With a project open, press `Shift+Cmd+T` on macOS or `Shift+Ctrl+T` on Windows and Linux. The registry binding is `Shift+CmdOrCtrl+T`.

## Driving it with control-atomcrafter

Preconditions:

- `launch` has finished and `doctor` has reported `ok: true`.
- `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs open` has finished and `doctor` reports `editorButton: true`.
- The Tours tab is not selected. Navigator is selected after `open`.
- The page has finished loading. Snapshot until the Navigator tree is present, and until `Installing dependencies` is gone.

- **Dismiss.** If a coach mark is open, close it. Snapshot once. When the tree contains `button "Dismiss tour"`, run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role button --name "Dismiss tour"`. When that button is absent, skip this step. Getting Started may already show a checkmark if the tour finished during settle.
- **Open.** Choose the Tours tab. Run `node .cursor/skills/verify-atomcrafter/bin/control-atomcrafter.mjs browser click --role tab --name "Tours"`. The tab is selected and a heading `Tours` appears.
- **List.** Confirm the catalog. Snapshot `artifacts/tours/open.aria.txt` and screenshot `artifacts/tours/open.png`. The snapshot contains `tab "Tours"` with `selected=true`, `heading "Tours"`, a button whose name includes `Getting Started`, a disabled button whose name includes `Styling & Design Tokens`, and the button `Reset all tours`. Prefer the Getting Started description text `A guided introduction` as list proof. Do not click Getting Started or Reset all tours in this slice.

## Gotchas

- The Tours control is a `tab`, not a `button`. The heading inside the panel is also named `Tours`. `click` targets `role tab`.
- Tours sits in the rail footer above Keyboard Shortcuts. It is not in a rail group with Pages or Layouts.
- Empty user-data can auto-start Getting Started. The dismiss control is a button named `Dismiss tour`. Skip that click when the button is not in the tree. A completed Getting Started row may begin with `✓`.
- Stub tours have empty step lists and stay `disabled`. Styling & Design Tokens is the representative stub. Do not treat a disabled stub as a failed open.
- Getting Started starts a multi-step coach overlay. Do not click that list row in this slice.
- Reset all tours clears completion in localStorage. It does not write under `.run/site`. Skip it here.
- Clicking the selected Tours tab again collapses the panel. Do not click it a second time before the first snapshot.
- The shortcut is `Shift+CmdOrCtrl+T`. Do not count that keypress as this feature while a text field is focused.
