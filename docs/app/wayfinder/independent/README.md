# Independent Ideas — Wayfinder Prompts

Original product ideas beyond the 8-phase competitive parity roadmap. Ordered by Desktop product impact — features that enhance the Desktop app ship first; infrastructure and web surfaces follow.

See `docs/independent-ideas.md` for the full decisions, rationale, feasibility verdicts, and cross-cutting implications recorded during the grilling session (2026-11-05).

**Status key:** pending · active · complete

| Status | Idea | Wayfinder prompt |
|---|---|---|
| pending | I1 Starter projects | [i1-starter-projects.md](i1-starter-projects.md) |
| pending | I2 Internal dev-only design system panel | [i2-internal-design-system-panel.md](i2-internal-design-system-panel.md) |
| pending | I3 Astro-first tooling | [i3-astro-first-tooling.md](i3-astro-first-tooling.md) |
| pending | I4 GSAP visual timeline editor | [i4-gsap-timeline-editor.md](i4-gsap-timeline-editor.md) |
| pending | I5 Multi-framework support | [i5-multi-framework-support.md](i5-multi-framework-support.md) |
| pending | I6 Forms + email delivery | [i6-forms-email-delivery.md](i6-forms-email-delivery.md) |
| pending | I7 Marketplace | [i7-marketplace.md](i7-marketplace.md) |
| pending | I8 `atomcrafter.com` marketing site | [i8-atomcrafter-com-site.md](i8-atomcrafter-com-site.md) |
| pending | I9 `atomcrafter.app` cloud builder | [i9-atomcrafter-app.md](i9-atomcrafter-app.md) |
| pending | I10 Back office | [i10-back-office.md](i10-back-office.md) |

## Sequencing notes

- **I1 → I4** — The awwwards starter (I1) is the target audience for the GSAP editor (I4); ship together or in quick succession
- **I3 before I4** — The canvas badge system built for Astro Islands (I3) is reused by the GSAP editor's animation badges (I4)
- **I6 before I7** — Email delivery (I6) is a first-party marketplace-adjacent feature; ship before the marketplace so it can be listed as a built-in capability
- **I7 triggers I10** — The moment the marketplace goes live, the back office approval queue is needed; build I10 in parallel with I7
- **I8 is parallel** — The marketing site has no code dependencies on other ideas; can be worked on at any time
- **I9 depends on Phase 8.4 + 8.6** — The cloud builder shares the portable Node.js server layer; do not start I9 until those phases establish the foundation
- **I10 depends on I7** — The back office's most urgent section (marketplace approval queue) is triggered by I7 going live
- **I5 Path B (non-Astro frameworks)** — Conditional, 2–3 year horizon; revisit after I3 (Astro-first tooling) is mature
