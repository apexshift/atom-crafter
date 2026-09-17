# Follow-ups

Deferred decisions: deliberately out of an effort's immediate scope, worth
revisiting if actually asked for. Not fog (the question is already sharp),
not out of scope (not ruled out) — just not worth building yet.

## Responsive control indicator — display-mode configurability

From [Breakpoint versatility: project-owned breakpoints + compiled style
engine](https://github.com/apexshift/stackiwp/issues/193), ticket
[Responsive control indicator](https://github.com/apexshift/stackiwp/issues/207).

Bricks ships four configurable display modes for its responsive control
indicator (any value set / non-base differs / all controls / off). Stacki
ships one fixed default — the dot shows only when another breakpoint's value
would render differently than the current view ("differs from here") — with
no settings surface to change that.

Revisit if users actually ask for the other modes. Would need a real
settings location first — the style panel has no per-control display
preferences surface today.
