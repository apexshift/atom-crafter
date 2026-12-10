# Shortcut widgets

This directory owns `ShortcutTooltip.tsx` and `KeycapChip.tsx`. The tooltip turns a command id into a label and keycaps. The chip draws those keycaps.

A file here may import `electron-renderer/primitives/ui`, `electron-renderer/platform`, and `shared`. It must not import `electron-renderer/app`, `electron-renderer/features`, or `electron-main`.
