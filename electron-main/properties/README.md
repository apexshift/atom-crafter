# electron-main/properties/

This directory reads and edits Astro component props, and it builds or moves a component file. The page tree stays in `electron-main/parse`. `component:create` and `component:move` are registered in `electron-main/project/project.ts`, which calls `componentFile.ts` and `componentMove.ts`. A prop rename returns before any write when a consumer cannot be rewritten safely.

## Files

- `componentPropertiesIpc.ts` registers `component:properties`, `component:editProperties`, and `component:renameProperty`, and checks that the source still matches disk.
- `componentPropertiesRequests.ts` parses those three payloads.
- `readComponentProperties.ts` reads a local `Props` type and `Astro.props` defaults, and marks the result advanced for generics, multiple declarations, a complex destructure, or a non-literal alias.
- `propertyDefinitions.ts` applies one property change to the frontmatter and returns the new source.
- `propertySyntax.ts` finds the frontmatter, applies source edits, and checks that a type and default still parse.
- `propertyRename.ts` rewrites a prop name in the definition and in consumer call sites.
- `propertyConsumers.ts` lists files under `src` that import the component, and returns an error for a re-export, a dynamic import, a file other than `.astro` or `.mdx`, or a frontmatter use.
- `propertyOrigins.ts` returns the line and column of each prop declaration.
- `propertyContracts.ts` returns `restricted` when the caller passes the advanced flag, and `editable` otherwise.
- `componentFile.ts` writes a new component from selected nodes and rebases the imports those nodes need.
- `componentMove.ts` rewrites importers, then rewrites the component's own relative imports, then moves the file.
- `componentUsage.ts` counts component instances in `.astro` files and in markdown under `src/pages`, and lists the files.

## How it relates to neighbors

`electron-main/app/main.ts` calls `registerComponentProperties`. `electron-main/project/project.ts` calls `componentFile`, `moveComponentFile`, and `componentUsage`. Import alias resolution comes from `electron-main/content/cmsRefs.ts`.
