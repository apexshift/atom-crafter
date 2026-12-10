# test/component-model/

Tests for component prop values the editor can show and edit as data. The modules live in [electron-renderer/features/props/component-model](../../electron-renderer/features/props/component-model). `arrayValue` lives in [shared/arrayValue.ts](../../shared/arrayValue.ts). `keepsSlot` stays in [electron-renderer/component-model/slotAttr.ts](../../electron-renderer/component-model/slotAttr.ts). This folder does not parse an Astro page or write a component file.

## What these tests lock

- `array-value.test.ts` checks `arrayItems`, `arrayText`, `blankLike`, `itemLabel`, and `moveItem`. A list of words, numbers, or flat objects round-trips in the quotes the source used. A spread, a call, a nested object, or a non-array answers null. A blank item copies the row shape. `moveItem` reorders and does not mutate the input list.
- `instance-props.test.ts` checks `resolveInstanceProps`. A path, a template, a string, a bare attribute, a number, a boolean, optional chaining, and a frontmatter constant resolve. A call, an unknown name, a spread, null, or `class` does not. Resolved fields feed `dataTree` in [electron-renderer/page/dataSuggest.ts](../../electron-renderer/page/dataSuggest.ts). One case reads a fixed page path and returns immediately when that path is missing.
- `property-options.test.ts` checks `literalOptions`, `optionLabel`, and `bareOptionValues`. String, boolean, and number literal unions parse. A type name or an object member does not. `optionLabel` strips quotes. `bareOptionValues` returns display strings and refuses `true | false`.
- `slot-move.test.ts` checks `keepsSlot`. A `slot` stays inside a component that defines it, and on an unscanned component. It drops in open markup or on a component that has no such slot. An empty or null slot name stays.

## How it relates to neighbors

[electron-renderer/page/pageModel.ts](../../electron-renderer/page/pageModel.ts) imports `keepsSlot`. These tests do not mount a panel.
