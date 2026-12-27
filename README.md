# web-kits

Toolkits, utilities and browser extensions for daily web browsing.

The first app is a browser extension that blocks ads and pop-ups. It is in planning; nothing can be installed yet.

## Requirements

- [Bun](https://bun.sh) 1.5.0 (see `packageManager` in `package.json`)
- Node.js 24 (CI uses the version in `.node-version`)

## Commands

Run these from the repository root.

| Task                      | Command                         |
| ------------------------- | ------------------------------- |
| Install                   | `bun install --frozen-lockfile` |
| Lint and check formatting | `bun run lint`                  |
| Fix lint and formatting   | `bun run format`                |
| Type check                | `bun run typecheck`             |
| Test                      | `bun run test`                  |
| Build                     | `bun run build`                 |

Use `bun run test`, not `bun test`: the tests run on Vitest.

## Layout

Applications go in `apps/`, shared packages in `packages/`. Both are Bun workspaces, and there are none yet, so `bun run build` has nothing to build.

`bun run typecheck` covers the TypeScript files of the whole repository, except those in folders whose names start with a dot.

## License

Shared packages are released under the [MIT License](LICENSE). The ad and pop-up blocker extension will be released under GPL-3.0, with its own license file in its folder.
