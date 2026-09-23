## Agent skills

### Acceptable Skills

We will never use any of the `superpowers` skill as I have my own workflow skills setup. The skills you are allowed to use are:-

- `/wayfinder` or `/grilling`, used to discover work to be completed.
- `/to-spec` to convert a conversation into an overall specification.
- `/to-tickets` to convert a specification into granular, actionable tasks that hopefully a single context window can manage.
- `/implement` to action a ticket generated in the issues tracker.
- `/code-review` to perform post implementation code review.

### Issue tracker

Issues live in GitHub Issues for apexshift/atom-crafter; external PRs are not a triage surface. See `docs/agents/issue-tracker.md`. Close tickets only after the resolving change is on the shared remote (push / merge) — never on a local commit alone.

### Triage labels

Default label vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context repo — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
