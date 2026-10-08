// consumer: eager-load every manager-views/*.ts so each module can self-register
// Adding a new Manager rail view: create `manager-views/foo.ts` that calls
// PanelViewRegistry.register at module level. No App.tsx / managerGroups edit required for the rail.
import.meta.glob('./manager-views/*.ts', { eager: true })
