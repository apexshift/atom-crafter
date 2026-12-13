# Element class wins by cascade layer

Status: accepted

An element's **element class** (`ace-xxxxxxxx`, see [ADR 0021](0021-element-classes-carry-a-check.md)) must beat every shared class the app writes, as an element ID does in Bricks. A class cannot do that by specificity, so the app puts what it writes in cascade layers and leaves the element class out of them. Every project stylesheet starts with `@layer ac.reset, ac.framework, ac.theme, ac.shared;`. Shared-class rules the app writes go in `ac.shared`, with their states, breakpoints and nesting. The design system stylesheet `src/styles/design-system.css` is imported into `ac.framework`. Element-class rules are unlayered, and all of them live in one app-owned stylesheet. An unlayered rule beats a layered one whatever its specificity or position, so the element class wins in every file, in a scoped `<style>`, and in every state. Decided in [How does the element class win over shared classes?](https://github.com/apexshift/atom-crafter/issues/1346).

## Considered options

- **Source order.** This is how an element-class rule won before: it was appended to the end of its file. It fails when a shared-class rule is written after it, when the shared rule is in a file that loads later, and against a scoped `<style>`, which Astro raises to `.card[data-astro-cid-…]`.
- **Raised specificity**, such as `.ace-x.ace-x`. It only ties with scoped rules, gets harder with states, and puts workarounds in the user's CSS. Bricks moved its own defaults to `@layer bricks` in 2.0 because wrapping every selector in `:where()` was impractical at scale.
- **Separate layers for base rules and state rules**, so that a shared class's `:hover` beats an element's plain value. Every rule would have to be sorted into base or state, which goes wrong for nested selectors, `:has()` and `.parent:hover .child`. Bricks does not do this.

## Consequences

- An element-class value hides a shared class's state: `.ace-x { color }` beats `.link:hover { color }`. This is the Bricks behaviour. The Style panel shows when it happens, and the fix is to remove the property or set it on `.ace-x:hover`.
- Unlayered CSS beats everything in a layer. CSS the app did not write is never rewritten silently, so hand-written unlayered rules compete under the normal cascade and can beat the element class.
- Existing projects keep their shared-class rules unlayered until they migrate. New projects start layered. An existing project is offered one "Upgrade styles to layers" migration, which shows a preview, is one undo step, and is recorded in project metadata. If the user declines, the cascade view names any unlayered rule that outranks an edit and offers to move that file into the layer. The migration's scope, preview and project-metadata marker are decided in [How does an existing project move to cascade layers?](https://github.com/apexshift/atom-crafter/issues/1351).
- `ac.theme` is reserved for a future equivalent of Bricks Theme Styles and is empty until then. `ac.reset` holds one rule, `[hidden] { display: none !important; }`, so a hidden element stays hidden whatever `display` its element class sets ([What does hiding an element mean?](https://github.com/apexshift/atom-crafter/issues/1355)).
