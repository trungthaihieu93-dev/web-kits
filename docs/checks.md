---

title: Checks
description: What fails a change, on your computer and in CI
---

CI runs on every pull request and every change to `main`. It installs with a
frozen lockfile and then runs these, in this order.

| Command                  | Fails when                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `bun run check:licenses` | Something could carry GPL terms into `packages/`; see Licenses                               |
| `bun run check:agents`   | The agent files disagree or specs get a second home; see Working with agents                 |
| `bun run check:specs`    | A spec or proposed change is not valid                                                       |
| `bun run check:docs`     | A copy in `llms/` is changed, missing or extra, or a page breaks a rule; see Getting started |
| `bun run lint`           | Biome finds a problem or a file that is not formatted                                        |
| `bun run typecheck`      | A type is wrong, or a workspace has no `tsconfig.json` or `typecheck` script                 |
| `bun run test`           | A test fails                                                                                 |
| `bun run build`          | The extension or the docs site does not build, the site's sidebar misses a page, a filter list is not the pinned one, the ruleset is over its budget, or a built extension has other permissions, another ruleset or hiding sheet, or no license notices |

Biome does not format the pages in `docs/`, because it would rewrite their
front matter, and it skips `llms/`.

The tests also fail when the CI workflow leaves out one of the check, lint,
type check, test or build commands, can skip or forgive a step, uses an action
that is not pinned to a commit, or may write to the repository.

## Type checking

Each workspace has its own `tsconfig.json` and `typecheck` script. The
`tsconfig.json` at the root covers the files outside the workspaces.

The type check skips plain JavaScript files and these folders: `node_modules`,
`dist`, `coverage`, and every folder whose name starts with a dot, such as
`.output`, `.wxt`, `.turbo` and `.github`.
