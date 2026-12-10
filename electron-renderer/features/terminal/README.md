# Terminal

This directory owns the bottom terminal dock. That covers the tab bar, the resize handle, one xterm pane per pty, and the paste decision for a drop or a clipboard image.

A file here does not import another feature, `app`, `electron`, or `electron-main`. App passes `clampDockHeight` into `TerminalDock`. The height helper stays in `app` because the code dock and the workspace store still use it.
