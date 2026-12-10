# Canvas

This directory owns the canvas session slice.

A file here does not import another store file, `electron`, or `electron-main`. The canvas store imports canvas siblings, `platform`, `shared`, `breakpoints`, `ui`, `app`, and `page/history.ts`.
