# Element classes carry a check

Status: accepted

An **element class** is `ace-` plus six random lowercase letters or digits, then two check characters computed from those six, for example `ace-8oo2erj1`. At least one of the eight characters is a digit. The check characters are the Luhn mod-36 algorithm applied twice: the first over the six random characters, the second over them reversed with the first check appended. A class is an element class only if its check characters match, so deciding needs nothing but the name. When minting, the app redraws any name that has no digit or is already used in the project.

Deleting an element removes rules only from the app-owned element stylesheet ([ADR 0020](0020-element-class-wins-by-cascade-layer.md)), never from the user's own CSS. A rule in that stylesheet whose class is no longer an element class, because someone edited the class by hand, is moved into `ac.shared` the next time the app writes styles. The move is one undo step and comes with a notice.

Decided in [isElementClass matches hand-written classes like atom-header](https://github.com/apexshift/atom-crafter/issues/1336).

## Considered options

- **The old pattern, `atom-` plus six letters or digits.** About one mint in seven was all letters, which is the shape people write by hand: `atom-header` counted as an element class. Settings hid it, and deleting its last element deleted the user's rules.
- **A stricter pattern with no check**, such as requiring a digit. It still matches `card01` and `grid12`, which people write.
- **A list of minted names** in `.atomcrafter/element-classes.json`. It is exact, and a wrong answer errs toward "shared", which is safe. But every check needs project data instead of just the name, the list must be kept in step with the source, and it conflicts in git merges.
- **Four random characters plus two check characters.** It gives the same false-match rate, but only 1.7 million names. Markup copied in from other projects isn't checked against names already used, and among 2,000 such classes the chance that two share a name is 70%. With six random characters (2.2 billion names) it is 0.09%.
- **One check character.** About 3% of six-letter dictionary words, and 2.4% of hand-written names with digits, pass.
- **Other prefixes.** `atom-` is longer and shared with the app's internal canvas markers (`atom-stage`, `atom-is-empty`). `ac-` names the maker but not the thing. `ae-` is opaque. `el-` is the namespace of Element UI and Element Plus and clashes with BEM's "element". `ace-` (Atom Crafter element) follows the Bricks `brxe-` pattern of brand plus `e`, and matches the `ac.*` cascade layers.

## Consequences

- With the digit rule, no real word ever matches, since a word has no digits. About 1 in 1,300 hand-written names that have the right shape and contain a digit will still match by chance. Because deletion is limited to the app-owned stylesheet, such a match can at worst show the class as an element class. It can never delete the user's CSS.
- A single mistyped character or a swap of two neighbouring characters breaks the check, so a hand-edited element class becomes an ordinary shared class. The app never repairs it, and the element gets a fresh element class on its next style edit.
- Element classes copied between projects keep counting as element classes, because the rule depends only on the name.
- Settings shows the element class as a locked first chip that can be copied but not removed or edited.
- The format can change freely only until minted names ship to users. After that it is fixed, because a project's existing classes must keep matching.
