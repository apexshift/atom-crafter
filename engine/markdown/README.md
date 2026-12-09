# engine/markdown/

Turns a `.md` or `.mdx` page into a page model and prints that model back to text. It does not splice the original bytes. `parseMarkdownPage` always returns a result whose `editable` field is true.

A run of lines that starts with `<` becomes structured nodes only when [../astro/parseTemplate.ts](../astro/parseTemplate.ts) accepts it. For markdown that means one clean node. Anything else stays a raw line. An unclosed fence is still a `pre`, with `mdUnclosed` set.

## Files

- `parse.ts` exports `splitFrontmatter`, `layoutFromFrontmatter`, `parseMarkdownPage`, and `serializeMarkdownPage`. `parseMarkdownPage` takes `mdx` and stores the format as `md` or `mdx`. Ids come from `nodeIds` in [../nodeId.ts](../nodeId.ts) with the prefix `m`. Reprinting an HTML node goes through `serializeNodes` in [../astro/print.ts](../astro/print.ts).

## How it relates to neighbors

[../edit/editPage.ts](../edit/editPage.ts) calls `parseMarkdownPage` and `serializeMarkdownPage` when the path ends in `.md` or `.mdx`. [../../electron-main/parse/pages.ts](../../electron-main/parse/pages.ts) calls `parseMarkdownPage`. The Astro template parser is [../astro/parseTemplate.ts](../astro/parseTemplate.ts).
