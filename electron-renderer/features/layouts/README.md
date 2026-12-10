# Layouts

This directory owns the Layouts manager panel. The panel lists layout files from the open project, filters them from the search field, and inserts one by drag or double-click.

A file here does not import another feature, `app`, `electron`, or `electron-main`. App calls `registerLayoutsBody` with the body registry and `useEditorPanel`. `LayoutsBody` reads the layout list from the page scan.
