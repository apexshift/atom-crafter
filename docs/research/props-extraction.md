# Props extraction: generating a props table from TypeScript interfaces

Research for [#358](https://github.com/apexshift/atom-crafter/issues/358), part of map [#355](https://github.com/apexshift/atom-crafter/issues/355). Findings only; no decisions.

## 1. Observed prop patterns in `src/ui/`

Six widgets sampled: `Button`, `Select`, `Tooltip`, `Code`, `CodeEditor`, `ClassInput`.

| Pattern | Example | Count |
|---|---|---|
| Unexported local `type Props` | `Button.tsx`: `type Props = Omit<ComponentPropsWithRef<'button'>, 'children'> & { ... }` | ~half |
| Exported named `*Props` interface | `export interface TooltipProps { ... }` | ~half |
| Generic component | `Select<T extends string>` | 1 |
| JSDoc on prop members | `/** The icon glyph. */` on `Button.icon` | several |
| DOM-spread intersection | `Omit<ComponentPropsWithRef<'button'>, ...> & { ... }` | `Button.tsx` |

The unexported `type Props` alias is the main constraint — a tool must resolve the type by following the component function signature, not by searching for an exported name.

## 2. Approaches evaluated

### 2.1 `react-docgen-typescript` (recommended)

Not currently installed. Purpose-built for exactly this use case: reads `.tsx` files via a `ts.createProgram` call and returns a structured `ComponentDoc[]` per file.

**Strengths:**
- Handles unexported `type Props` by tracing through the function signature.
- Handles JSDoc comments, mapping them to `description` fields.
- `propFilter` option removes inherited DOM props from `ComponentPropsWithRef` spreads with one config line: `propFilter: (prop) => !prop.parent?.fileName.includes('node_modules')`.
- Handles `Omit<>` and intersection types correctly.
- Output is a plain JS object — JSON-serialisable with no transformation.

**Limitations:**
- Generic components (`Select<T extends string>`): the `T` type parameter renders as `T` in the table. The actual constraint (`extends string`) is preserved in the raw type string but not in a structured field. Acceptable for a dev catalogue.
- Computed types (e.g. a prop type derived from a `typeof` expression) render as their expanded string. No special handling needed.
- Not currently installed; adds one `devDependency`.

**Vite integration:** a virtual-module plugin of ~30 lines, `apply: 'serve'`, runs `parse()` once per file on demand or at server start, serves the result as `virtual:props/<widget-path>`.

```js
// sketch — vite.config.mjs, dev-only plugin
import { parse } from 'react-docgen-typescript'

{
  name: 'catalogue-props',
  apply: 'serve',
  resolveId(id) { if (id.startsWith('virtual:props/')) return '\0' + id },
  load(id) {
    if (!id.startsWith('\0virtual:props/')) return
    const file = id.slice('\0virtual:props/'.length)
    const [doc] = parse(file, { propFilter: p => !p.parent?.fileName.includes('node_modules') })
    return `export default ${JSON.stringify(doc?.props ?? {})}`
  }
}
```

### 2.2 `ts-morph`

Not currently installed. A higher-level TypeScript compiler API wrapper.

**Strengths:** general-purpose; can traverse any AST node.

**Weaknesses:** there is no built-in concept of "React component props" — the repo would permanently own custom traversal logic to handle the unexported `type Props` alias, intersection types, JSDoc extraction, and DOM-spread filtering. Every new prop pattern (generics, conditional types) requires updating that logic. Maintenance cost is unjustified when `react-docgen-typescript` covers the same ground purpose-built.

### 2.3 Custom Vite plugin using raw TypeScript compiler API

Same trade-off as `ts-morph` but more verbose. Rejected for the same reason.

### 2.4 VSCode / TypeScript language server

Not applicable — the catalogue is a browser page with no language server connection.

## 3. Recommendation

**Use `react-docgen-typescript`** as a dev-only Vite virtual-module plugin.

- Install: `pnpm add -D react-docgen-typescript`
- One `propFilter` line handles DOM-spread noise from `Button.tsx`
- Generic type parameters render as their string representation — acceptable for v1
- ~30-line plugin; no ongoing maintenance burden

## Not verified

- Runtime performance of `parse()` across all ~57 `src/ui/` files at dev-server start was not benchmarked.
- Behaviour with re-exported prop types (type defined in one file, component in another) was not tested.
