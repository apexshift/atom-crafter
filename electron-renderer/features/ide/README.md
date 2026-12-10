# IDE

This directory owns IDE mode. That covers the file tree, the Monaco editor, the tab strip, the problems list, the status bar, the Visual and Code toggle, and the mode controller.

A file here does not import another feature, `electron`, or `electron-main`. App passes `releaseDockDraft` and `setDockDraft` into `useIdeGlue`. The code feature keeps those functions.
