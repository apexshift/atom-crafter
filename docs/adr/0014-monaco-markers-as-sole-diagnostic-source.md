# Monaco markers as the sole diagnostic source for the Problems panel

The Problems panel reads exclusively from Monaco's `editor.IMarker` model via `onDidChangeMarkers`. External sources (ESLint language server, Vite HMR, build watchers) are out of scope for this effort. Monaco markers are synchronous, zero-config, and already populated by the TypeScript/CSS/JSON workers bundled with Monaco — adding external sources would require a process or socket integration and a separate subscription model, making it a distinct effort with its own scoping.

## Considered options

- **Monaco markers only** (chosen): in-process, no extra infra, covers the TypeScript errors that matter most in day-to-day editing.
- **Language server protocol (LSP)**: richer diagnostics but requires spawning a language server process and wiring the LSP client — a separate integration effort.
- **Build watcher output**: Vite/tsc HMR errors surfaced via IPC — useful but orthogonal; can be added as a second source later without changing the panel's architecture.
