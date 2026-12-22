# Layer upgrade

This directory owns the existing-project cascade-layers upgrade: the dismissible banner, project settings, the checklist, and the undoable apply/decline commands. Apply, undo, and redo keep `cssLayers` and the open page or code window in sync with disk.

A file here does not import another feature directory, `electron`, or `electron-main`. `electron-renderer/app` mounts `LayerUpgradeHost`.
