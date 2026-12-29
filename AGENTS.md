# AGENTS.md

Standing rules for every agent (human or AI) opening a pull request in this repository. They apply to every PR of the 0.21.0 release and stay until replaced. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, tests and conventions; these rules sit on top of it.

## Source of truth

- The locked product spec for the current release (its "Next Version" section and decisions) is the source of truth. Do not change the spec from a PR. Owner decisions are constraints: never reverse one in code. If real code contradicts the spec, or a decision looks wrong, stop and report it.

## Gates (before every push)

Run from the repo root. Every gate must pass with **zero errors and zero warnings**:

```bash
npm run build
npm run verify
```

- CI must be green on the pushed head, on Linux and Windows (`ci / Result`). That includes the integration tests, against a throwaway Qdrant.
- **Never** add `eslint-disable` comments, `@ts-ignore`/`@ts-expect-error`, lint `ignores`, or any weakening of a lint, typecheck, knip or coverage rule. Fix the code.
- No test is skipped silently. A skip must be explicit in code (`it.skipIf(...)`/`it.runIf(...)` with a comment giving the reason) and justified in the PR body.

## Tests

- Every behaviour change ships with tests that would fail without it. No trivial tests (asserting a constant, a mock or a type).
- Check coverage of every touched source file before and after the change (`npx vitest run <dirs> --coverage --coverage.include=<glob>` in the package). Coverage of a touched file must not fall; target 90% branches or state the reason in the PR body.
- Run a mutation check on new error paths (break the condition, confirm a test fails, restore).

## Design

- Review the diff for SOLID and DRY before calling it done: one responsibility per module, shared logic in one place, no copy-paste between packages.
- Never bump `package.json` versions or the internal ranges between workspace packages, and never change release configuration beyond what the PR's issue asks for. Put needed releases, release order and range changes in the PR body.

## Docs

- Update the docs the change affects in the same PR, in the repo's own pattern: the README, the package guides (`packages/*/guides/`), `CONTRIBUTING.md`, and the published skill (`packages/core/skills/`, then regenerate `skill.generated.ts`).

## Git and PRs

- Lefthook refuses a commit on a branch name outside the shared policy (`feature/`, `bugfix/`, `chore/`, `docs/`, `hotfix/`, …; no dots), and adds the issue prefix from the branch name to the message.
- Conventional Commits. Commit in logical steps, and **push after every commit**.
- Immediately before **every** push, run `gh pr list --head <branch> --state all --json number,state`. If the newest PR on the branch is `MERGED` or `CLOSED`, stop and report; do not push.
- Open PRs with `--reviewer karmaniverous`. Keep a PR in draft until the gates, the finishing review and CI are all green.
- **Never merge a PR, publish, tag or release.** Those are the owner's.

<!-- repo-tools: managed block start (do not edit) -->

## Shared gates

`npm run verify` is the one definition of green: run it before every push. It checks the synced files, formatting, lint, types and unused code, then tests and builds, and in a repository with workspaces runs each package's own `verify`. The scripts in `package.json` show exactly what it runs. Add this repository's own gates in `verify:repo`.

Every gate passes with zero errors and zero warnings. Never weaken a gate to pass it: fix the code. CI runs the commands that the repository's CI workflow lists.

Synced files are written by `npm run sync`. Edit only the lines outside a managed block; change shared content in `repo-tools` itself.

## Tests

How this repository decides which tests to have. The [guide](https://github.com/karmaniverous/repo-tools/blob/main/guides/tests.md) has examples.

- A bug that another part of `npm run verify` catches needs no test. Where a stricter type or a schema could catch a whole kind of bug, make it instead of tests; where a lint rule could, propose the rule.
- Give the reason for every test: the harm it prevents, one of those under a "Harms" heading in this file, and the bug it catches, in one concrete sentence. If `eslint.config.ts` sets `justifyTests`, they go in the test's `meta`, or in that of a `describe` around it, as `harm` and `catches`. Otherwise they go in the pull request.
- If no harm fits and it is unclear whether we would mind the bug, look under "Harms we accept" in this file, then ask a person. Write the answer down in this file, outside this block, so that nobody is asked again. A yes goes under `## Harms`, in the form used below, with the bug that prompted it. A no goes under `## Harms we accept`.
- Add a harm, or a lint rule in `eslint.config.ts`, only after a person's yes, and list it separately in the pull request. A comment beside the rule says what happened that made it necessary.
- When several repositories have added the same harm or rule, propose moving it into `repo-tools`, for a person to approve as well. Propose removing one that hasn't earned its place.

### Harms

What goes wrong for someone if the bug ships:

- `access`: someone gets at what they shouldn't.
- `broken-upgrade`: a working installation stops working after an update.
- `data-loss`: data is lost, overwritten or damaged.
- `money`: something costs money that it shouldn't.
- `outage`: a running system stops working, for a reason other than an update.
- `secrets`: a password, key or token gets out.
- `silent-failure`: something doesn't work, and nothing says so.
- `unwanted-run`: something runs twice, or runs when it was switched off, such as a mail that goes out again. If all the extra run does is cost money, it is `money`.

<!-- repo-tools: managed block end -->
