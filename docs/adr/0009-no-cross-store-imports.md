# Stores do not import each other; cross-store reactions belong in the Compositor

**Status:** accepted — decided while charting the Phase 2 wayfinder map.

Zustand makes it easy to call `useOtherStore.getState()` inside a store action. We are deliberately not doing this. When store A imports store B, the dependency is invisible at the call site and untestable in isolation — the same smell as the `HostState` singleton we are replacing. Cross-cutting reactions (e.g. "clear selection when the page model is replaced") belong in a `useSubscription` on a store's `subscribe` inside the composer, where they are explicit, named, and readable alongside the other wiring. Each store remains independently testable with no mocking of sibling stores.

## Considered options

- **Cross-store `getState()` calls inside actions**: the natural Zustand pattern and fully supported. Rejected because it creates an implicit dependency graph that is invisible without reading each store's implementation.
- **Shared event bus**: cleaner decoupling but introduces a new abstraction the project doesn't need. The Compositor already serves as the coordination layer.
