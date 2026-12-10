# PageRepository, StyleRepository, AssetRepository: IPC boundary wrappers

**Status:** accepted — implemented as part of #515.

## Context

Before this ADR, call sites across `App.tsx`, `usePageStore`, `AssetsPanel`, `StylePanel`, `embed-sources`, and others imported `ipc.page`, `ipc.style`, and `ipc.assets` directly. Every test that exercised these paths had to mock the entire `ipc` module with `vi.mock('../electron-renderer/platform/ipc', ...)`.

## Decision

Introduce three thin repository modules at `electron-renderer/platform/`:

- `pageRepo` — wraps `ipc.page` for all page read/write/lifecycle operations
- `styleRepo` — wraps `ipc.style` for stylesheet list/read/write operations
- `assetRepo` — wraps `ipc.assets` for asset list/upload/move/delete operations

Each module exports both a `makeXxxRepo(api)` factory and a singleton. The factory accepts the corresponding `ipc.*` slice as a plain object, providing a seam for unit tests without requiring `vi.mock` of the whole IPC module.

Call sites that previously used `ipc.page`, `ipc.style`, or `ipc.assets` directly now import from the repos. The IPC singletons remain the source of truth for wiring in production.

## Consequences

- Unit tests for breakpoint actions, style editing, and page operations can inject a minimal fake via `makeStyleRepo({ readFile: ... })` instead of mocking the full IPC module.
- If cross-cutting concerns (logging, caching, telemetry) need to be added to these domains, `electron-renderer/platform/` is the one place to do it.
- Code that still reads `ipc.project`, `ipc.git`, `ipc.cms`, etc. directly has not been changed — those domains were out of scope for this ticket.
