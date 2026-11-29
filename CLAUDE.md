## Rules

1. **Spec + tests before code.** For any new feature: write or update the spec in `./specs/` and the unit tests **first**, then implement.
2. **Stability over novelty.** Prioritize stability, security, correctness, and bug fixing over new functionality. If you spot a bug while building a feature, fix it before continuing.
3. **Keep `ROADMAP.md` and `./specs/` current.** When you finish work, move the item to Completed in [`ROADMAP.md`](./ROADMAP.md) with a one-line description, and add or update the matching spec in `./specs/`.
4. **E2E tests after implementation.** Once a feature is working, add an end-to-end test that exercises it through the UI. One `NN-<area>.spec.ts` per matching `specs/NN-<area>.md`.
5. **Single-developer workflow.** Commit directly to `main` — no PRs required. Pre-commit hook gates the commit; trust it. Don't open speculative branches.
6. **Commit, never push.** Make commits locally, but **do not run `git push`** unless the user explicitly asks. The user batches commits and pushes/deploys on their own schedule.
7. **Keep the Activities tab current.** Anything new to do gets a row (and, for a new kind of thing, a section) on the menu's [Activities tab](./specs/46-activities-tab.md#keeping-it-current) in the same change, in `src/gameplay/activity-list.ts`. The typecheck catches a new giver or kind of saved progress; anything with neither is easy to forget.
