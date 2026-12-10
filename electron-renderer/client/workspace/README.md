# Workspace

This directory owns the workspace session slice.

A file here does not import another store file, `electron`, or `electron-main`. The workspace store imports `shell`, the `PageToast` type from `page/pageModel.js`, `asset`, and `ui`.
