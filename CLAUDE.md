## Agent skills

### Acceptable Skills

We will never use any of the `superpowers` skill as I have my own workflow skills setup. The skills you are allowed to use are:-

- `/wayfinder` or `/grilling`, used to discover work to be completed.
- `/to-spec` to convert a conversation into an overall specification.
- `/to-tickets` to convert a specification into granular, actionable tasks that hopefully a single context window can manage.
- `/implement` to action a ticket generated in the issues tracker.
- `/code-review` to perform post implementation code review.
- `/verify-atomcrafter`, used to launch the Electron window and prove a user-visible change. The recipe is `.cursor/skills/verify-atomcrafter/SKILL.md`.

### Testing (CORE RULE)

run a single targeted test file during implementation, full suite only once before committing. That alone would cut token usage on test runs by ~90%.

### Workflow

Spec tickets (a parent spec issue with multiple sub-tickets) must be worked on a shared feature branch, not directly on `main`. Name the branch after the spec — e.g. `feature/wp-headless-connector` for the WordPress connector spec. All tickets under that spec land on the same branch; a single PR merges the whole feature.

A bug fix uses `fix/<short-name>`. A feature or a spec uses `feature/<short-name>`. Do not prefix a branch with `cursor/`.

Do not add a `Co-authored-by` trailer to a commit or a pull request. Cursor still appends one unless Commit Attribution is off. That switch is Cursor Settings, Git & PRs, Attribution. A rule in this file does not stop it.

In order to close an open ticket we must have both of the following to be true.

1. All tests must be green.
2. At least one commit (ideally after a green test run)
3. Related commits pushed to initiate the ticket close.

### Issue tracker

Issues live in GitHub Issues for apexshift/atom-crafter; external PRs are not a triage surface. See `docs/agents/issue-tracker.md`. Close tickets only after the resolving change is on the shared remote (push / merge) — never on a local commit alone.

### Triage labels

Default label vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context repo — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
