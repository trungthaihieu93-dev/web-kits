---

title: Getting started
description: Requirements, commands, loading the extension and reading the docs
---

## Requirements

- [Bun](https://bun.sh) 1.5.0 (see `packageManager` in `package.json`)
- Node.js 24.22.1 or later in the 24 line (CI uses the version in `.node-version`)
- Git (the license, agent file and docs checks ask it which files are in the
  repository)

## Commands

Run these from the repository root.

| Task                        | Command                         |
| --------------------------- | ------------------------------- |
| Install                     | `bun install --frozen-lockfile` |
| Check the license boundary  | `bun run check:licenses`        |
| Check the agent files       | `bun run check:agents`          |
| Validate the specs          | `bun run check:specs`           |
| Check the copies in `llms/` | `bun run check:docs`            |
| Lint and check formatting   | `bun run lint`                  |
| Fix lint and formatting     | `bun run format`                |
| Type check                  | `bun run typecheck`             |
| Test                        | `bun run test`                  |
| Build                       | `bun run build`                 |
| Serve the docs site         | `bun run docs:dev`              |
| Write the copies in `llms/` | `bun run docs:md`               |
| Copy the skills for Claude  | `bun run agents:sync`           |
| Run the OpenSpec CLI        | `bun run openspec`              |

Use `bun run test`, not `bun test`: the tests run on Vitest.

## Try the extension

1. Run `bun run build`. It writes `apps/shield/.output/chrome-mv3` and
   `apps/shield/.output/edge-mv3`. The extension blocks nothing yet: the
   rules it will use are built next to these folders and are not part of them.
2. Open `chrome://extensions` in Chrome, or `edge://extensions` in Edge, and
   turn on developer mode.
3. Choose **Load unpacked** and select the folder for that browser.

The texts of the extension are in
`apps/shield/public/_locales/en/messages.json`. English is the only language so
far.

## The blocking rules

`bun run build` first turns the pinned filter lists in `apps/shield/lists`
into one declarativeNetRequest ruleset in `apps/shield/.output/shield-rules`. It
prints how many list rules were converted, joined, kept for the pop-up guard or
skipped, with the types. A build that passes writes the same to `report.txt`
there, and names each skipped rule in `skipped-rules.txt`.

The build fails when a list is not the pinned one, or when the ruleset is empty
or holds more than 20,000 static or 1,000 regular expression rules.

To load the built ruleset in Chrome and Edge and check that each holds every
rule and blocks what it should, run this after a build. It needs both browsers
installed, starts them without a window, each with a new profile that it
removes, and sends no request off your computer for the pages it tests:

```sh
bun run --cwd apps/shield check:load
```

Add `--browser chrome` or `--browser edge` for one of them. With `--plant`
it puts a rule the browsers cannot take into a copy of the ruleset, and has to
fail. CI does not run this check.

## Change these docs

The pages are the Markdown files in `docs/`. `bun run docs:dev` serves them as
a site and prints its address. `bun run build` writes the site to
`apps/docs/dist`. The site is not published anywhere.

After a change to a page, run `bun run docs:md` and commit `llms/` with it.
That folder holds a plain copy of each page and the index `llms/llms.txt`, for
agents and other readers of text. CI fails when a copy does not match.

A page follows these rules, which `bun run check:docs` enforces:

- Its name and its folders use lowercase letters, digits and single hyphens,
  and end in `.md`.
- Its front matter holds `title` and `description`, each one line of text, and
  nothing else.
- `name.md` and `name/index.md` do not both exist.

Refer to another page by its title and to a file of the repository by its path
in code style. A relative link would not work on the site.
