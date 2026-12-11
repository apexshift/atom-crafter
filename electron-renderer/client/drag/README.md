# Drag

This directory owns the record of what the pointer is dragging. `dragState.ts` holds one module-level `DragInfo`. The palette, the layouts panel, and the structure tree set it when a drag starts and clear it when the drag ends. A drop target reads it during `dragover`, because the browser hides the `dataTransfer` payload until the drop.

A file here does not import a store file, `electron-renderer/features`, `electron-renderer/app`, `electron`, or `electron-main`.
