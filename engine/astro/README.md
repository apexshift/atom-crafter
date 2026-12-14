# engine/astro/

Parses Astro page and component source into a page model and prints that model back to text. It also reads slot names, the root tag, and the `Props` schema. It does not write files. Markdown pages belong to [../markdown/](../markdown).

`parseTemplate` sets `clean` to false for an unclosed tag, an unclosed brace expression, an unclosed comment, a stray `<`, or attribute braces nested too deep. `parsePage` then sets `editable` to false and does not return a model.

## Files

- `types.ts` defines `FreshNode` as a node with no `id`, plus `BailInfo` and `ParseTemplateResult`.
- `scan.ts` shares the tag expression, the void and raw element names, and brace matching. It decodes text with `decodeEntities` from [../htmlText.ts](../htmlText.ts).
- `parseTemplate.ts` turns a template string into nodes. `parseTemplate` assigns ids through `nodeIds` in [../nodeId.ts](../nodeId.ts). `isInlineRun` is true only for text, a simple expression, and a short list of inline tags.
- `parsePage.ts` splits the frontmatter, records imports, and parses the body with `parseTemplate`. When the body has one significant node and that node is a component with children, it sets that node's id to `layout`. When there are more, it does that only for a single component whose import path matches `layout`.
- `print.ts` prints a model with `serializePage`, a marked copy with `serializePageMarked`, a node list with `serializeNodes`, and a raw HTML chunk with `markChunkHtml`. `serializePage` writes a frontmatter fence when `hadFrontmatter` is not `false`, and the result always ends with a newline.
- `slots.ts` lists slot names with `parseSlots`, the first real root tag with `rootTag`, and whether the default slot sits in a text tag with `defaultSlotInline`. `parseExtendsTag` reads an `HTMLAttributes` element name from `interface Props`.
- `classProp.ts` reads whether a component accepts `class`. `acceptsClass` is true when the component destructures `class` from `Astro.props` or spreads the rest of the props. `spreadsRest` is the rest spread alone.
- `propSchema.ts` reads a `Props` interface or type, and a type named by `Astro.props as`, with `parsePropSchema`. Doc comments can supply a default. `numberRules` reads `@min`, `@max`, `@step`, and a few prose bounds.

## How it relates to neighbors

[../edit/planner.ts](../edit/planner.ts) parses with `parsePage` and prints with `serializePage` so a splice can leave the rest of the file untouched. [../markdown/parse.ts](../markdown/parse.ts) uses `parseTemplate` and `serializeNodes` for HTML blocks. [../../electron-main/parse/pages.ts](../../electron-main/parse/pages.ts) and [../../electron-main/parse/astroParser.ts](../../electron-main/parse/astroParser.ts) call `parsePage` and `parseTemplate`. [../../electron-main/project/project.ts](../../electron-main/project/project.ts) calls `parsePropSchema` and the slot readers. The node type is [../../shared/domain/pageNode.ts](../../shared/domain/pageNode.ts). The page type is [../../shared/domain/pageModel.ts](../../shared/domain/pageModel.ts).
