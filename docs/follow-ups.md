# Follow-ups

Deferred decisions: deliberately out of an effort's immediate scope, worth
revisiting if actually asked for. Not fog (the question is already sharp),
not out of scope (not ruled out) — just not worth building yet.

## Responsive control indicator — display-mode configurability

From [Breakpoint versatility: project-owned breakpoints + compiled style
engine](https://github.com/apexshift/stackiwp/issues/193), ticket
[Responsive control indicator](https://github.com/apexshift/stackiwp/issues/207).

Bricks ships four configurable display modes for its responsive control
indicator (any value set / non-base differs / all controls / off), and puts
the dot on style-panel property controls. AtomCrafter ships one fixed default on
the canvas breakpoint buttons — the overlay shows when that breakpoint would
render the selected element differently than the active breakpoint ("differs
from here") — with no settings surface to change that.

Revisit if users actually ask for the other modes, or for a per-property
dot on the style panel.
