# framework

This directory owns the hooks that wrap `useEffect`, DOM listeners, and timers. `useEffect` is allowed only in this directory. This directory is not the design-system panel.

A file here must not import `electron-renderer/panels`, `electron-renderer/features`, or `electron-renderer/app`.
