# Canvas

This directory owns the canvas session slice.

A file here does not import another store file, `electron`, or `electron-main`. The canvas store imports canvas siblings, `ipc`, `shared`, `breakpoints`, `ui`, `shell`, and `page/history.ts`.
