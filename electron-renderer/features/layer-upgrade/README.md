# Layer upgrade

This directory owns the existing-project cascade-layers upgrade: the dismissible banner, project settings, the checklist, the live canvas Before/After preview, and the undoable apply/decline commands. Apply, undo, and redo keep `cssLayers` and the open page or code window in sync with disk. Closing the preview restores the canvas and writes nothing.

A file here does not import another feature directory, `electron`, or `electron-main`. `electron-renderer/app` mounts `LayerUpgradeHost`.
