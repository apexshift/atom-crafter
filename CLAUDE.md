## Agent skills

### Acceptable Skills

We will never use any of the `superpowers` skill as I have my own workflow skills setup. The skills you are allowed to use are:-


#### Useful skills from Matt Pocock
- `/wayfinder` or `/grilling`, used to discover work to be completed.
- `/to-spec` to convert a conversation into an overall specification.
- `/to-tickets` to convert a specification into granular, actionable tasks that hopefully a single context window can manage.
- `/implement` to action a ticket generated in the issues tracker.
- `/code-review` to perform post implementation code review.

#### Usefule skills from Lauren Tan (Poteto)
- `/poteto-mode`, used to determine which skills / principals / playbooks to build new features from.
- `/deslop`, `/unslop`, used to minimise `slop` code outputs from AI agents.
- `/verify-atomcrafter`, used to launch the Electron window and prove a user-visible change. The recipe is `.cursor/skills/verify-atomcrafter/SKILL.md`.
- `/maintain-verification-skill`, used to drive verification and keep feature maps aligned with expected intents.
- `/correct`, used to make a repeated mistake fail a lint rule, a script, a test, or a CI job, and to update the rule table.
- `/architect`, used to sketch types and module structure before code that crosses a function boundary.
- `/how`, used to explain how a subsystem works before you change it.
- `/blast-radius`, used to find what a change can break outside the diff.
- `/interrogate`, used to stress-test a change or a design.
- `/create-formal-verification-skill`, used to add a project skill that formally verifies the code where a bug costs the most and tests reach the least.
- `/statechart`, used to check a TLA+ model of a system that moves between states.
- `/no-comments`, used to review a diff for comments that should not be there.

### Issue tracker

Issues live in GitHub Issues for apexshift/atom-crafter. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. `CONTEXT.md` holds the definitions and `GLOSSARY.md` is its short index. See `docs/agents/domain.md`.

Rules and the command that enforces each one are in `AGENTS.md`. Read `AGENTS.md` before you edit this repo.
