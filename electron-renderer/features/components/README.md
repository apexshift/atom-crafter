# Components

This directory owns the Components manager panel. The panel lists component files from the open project, filters them from the search field, and inserts one by drag or double-click. It creates a component or a folder, and it deletes or moves a component.

A file here does not import another feature, `app`, `electron`, or `electron-main`. App calls `registerComponentsBody` with the body registry, `useEditorPanel`, `toComponentName`, and `componentNameError`. The panel reads the component list from the page scan. `PaletteComponent` is defined on the page store.
