# test/class/

These tests lock how a class is written onto a node and how the structure tree labels that node. The modules are `engine/class/classAttr.ts`, `electron-renderer/features/style-panel/class/liveClasses.ts`, and `electron-renderer/features/style-panel/class/classNames.ts`. This folder does not parse Astro source.

## What these tests lock

- `class-attr.test.ts` locks `withClass` and `hasClass`. A plain `class` gains the new name and keeps the names it had. A `class:list` array grows in place, including a list split over lines. A template literal gains one word. A class already present is not added. An expression the helper cannot read, and a name that contains a space, are refused.
- `fragment-identity.test.ts` locks `rendersOwnElement`. A `div` and a component render their own element. A `Fragment`, a `slot`, and a missing node do not. The same helper decides which nodes the session tree treats as rendering nothing. In `StructurePanel`, the fragment row stays labelled `Fragment`, the component inside it keeps its own name, and a plain element shows the class from `liveClassesById`.
- `rendered-class-label.test.ts` locks `renderedClassLabel`. A tag with no class stays the tag. A written class stays that class when the preview does not answer. A calculated class is `unknown` until the preview reports a class, and then it shows that class.

## How it relates to neighbors

`electron-renderer/app/useSessionView.ts` and `electron-renderer/app/sessionTreeView.ts` ask `rendersOwnElement` before the tree draws a row. `electron-renderer/features/structure/StructurePanel.tsx` is rendered only by the fragment test, to check the labels that map produces.
