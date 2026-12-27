# web-kits

Toolkits, utilities and browser extensions for daily web browsing.

The first app is Shield, a browser extension that will block ads and pop-ups. It is an early shell: it builds for Chrome and Edge and opens its popup, but **it blocks nothing yet**.

## Requirements

- [Bun](https://bun.sh) 1.5.0 (see `packageManager` in `package.json`)
- Node.js 24 (CI uses the version in `.node-version`)
- Git (the license and agent file checks ask it which files are in the repository)

## Commands

Run these from the repository root.

| Task                       | Command                         |
| -------------------------- | ------------------------------- |
| Install                    | `bun install --frozen-lockfile` |
| Check the license boundary | `bun run check:licenses`        |
| Check the agent files      | `bun run check:agents`          |
| Validate the specs         | `bun run check:specs`           |
| Lint and check formatting  | `bun run lint`                  |
| Fix lint and formatting    | `bun run format`                |
| Type check                 | `bun run typecheck`             |
| Test                       | `bun run test`                  |
| Build                      | `bun run build`                 |
| Copy the skills for Claude | `bun run agents:sync`           |
| Run the OpenSpec CLI       | `bun run openspec`              |

Use `bun run test`, not `bun test`: the tests run on Vitest.

## Layout

| Folder        | Content                                                            | License |
| ------------- | ------------------------------------------------------------------ | ------- |
| `apps/shield` | The extension, built with [WXT](https://wxt.dev)                   | GPL-3.0 |
| `packages/ui` | Shared interface components on [Astryx](https://astryx.atmeta.com) | MIT     |

Both are Bun workspaces. An app uses a shared package through `workspace:*`, not through a relative path.

## Agents, specs and design

[`AGENTS.md`](AGENTS.md) holds the rules for coding agents and people. Specs and proposed changes live in [`openspec/`](openspec), rules in [`.principles/`](.principles/README.md) and designs in [`.design/`](.design/README.md).

`bun run check:agents` fails when `CLAUDE.md` is more than its import of `AGENTS.md`, when another instruction file or agent setting appears, when the copy of the skills in `.claude/skills` differs from `.agents/skills`, or when specs or plans get a second home.

## Try the extension

1. Run `bun run build`. It writes `apps/shield/.output/chrome-mv3` and `apps/shield/.output/edge-mv3`.
2. Open `chrome://extensions` in Chrome, or `edge://extensions` in Edge, and turn on developer mode.
3. Choose **Load unpacked** and select the folder for that browser.

The texts of the extension are in `apps/shield/public/_locales/en/messages.json`. English is the only language so far.

## Type checking

Each workspace has its own `tsconfig.json` and `typecheck` script, and the type check fails when a workspace lacks either. The `tsconfig.json` at the root covers the files outside the workspaces.

The type check skips plain JavaScript files and these folders: `node_modules`, `dist`, `coverage`, and every folder whose name starts with a dot, such as `.output`, `.wxt`, `.turbo` and `.github`.

## License

Shared packages are released under the [MIT License](LICENSE). The extension in `apps/shield` is released under [GPL-3.0](apps/shield/LICENSE).

Material written by others is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

`bun run check:licenses` guards the line between the two, and CI runs it. It fails when:

- a package in `packages/` is not `"license": "MIT"`;
- something a package depends on, directly or not, has a license other than MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC or 0BSD, or is not installed, unless it is an optional peer dependency;
- a package depends on or imports something from `apps/`;
- a file in `packages/` looks like filter list data or generated rules. A test file may hold up to 10 short rules for `example.com`.

The last rule recognizes common forms only, and no rule notices code that was copied by hand. Review still has to look.
