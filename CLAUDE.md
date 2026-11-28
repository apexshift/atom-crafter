## Agent skills

### Acceptable Skills

We will never use any of the `superpowers` skill as I have my own workflow skills setup. The skills you are allowed to use are:-

- `/wayfinder` or `/grilling`, used to discover work to be completed.
- `/to-spec` to convert a conversation into an overall specification.
- `/to-tickets` to convert a specification into granular, actionable tasks that hopefully a single context window can manage.
- `/implement` to action a ticket generated in the issues tracker.
- `/code-review` to perform post implementation code review.
- `/verify-atomcrafter`, used to launch the Electron window and prove a user-visible change. The recipe is `.cursor/skills/verify-atomcrafter/SKILL.md`.
- `/correct`, used to make a repeated mistake fail a lint rule, a script, a test, or a CI job, and to update the rule table.
- `/architect`, used to sketch types and module structure before code that crosses a function boundary.
- `/how`, used to explain how a subsystem works before you change it.
- `/blast-radius`, used to find what a change can break outside the diff.
- `/interrogate`, used to stress-test a change or a design.
- `/create-formal-verification-skill`, used to add a project skill that formally verifies the code where a bug costs the most and tests reach the least.
- `/statechart`, used to check a TLA+ model of a system that moves between states.
- `/no-comments`, used to review a diff for comments that should not be there.

Rules and the command that enforces each one are in `AGENTS.md`. Read `AGENTS.md` before you edit this repo.
