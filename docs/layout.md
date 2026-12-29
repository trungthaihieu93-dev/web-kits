---

title: Layout
description: What each folder of the repository holds
---

| Folder            | Content                                                                     | License |
| ----------------- | --------------------------------------------------------------------------- | ------- |
| `apps/shield/`    | The extension (Manifest V3, React popup), built with [WXT](https://wxt.dev); the pinned filter lists in `lists/`, their conversion in `rules/`, the popup's logic in `extension/`, what a build must hold in `packaging/` and the browser checks in `checks/` | GPL-3.0 |
| `apps/docs/`      | The docs site, built with [Starlight](https://starlight.astro.build)        | MIT     |
| `packages/ui/`    | Shared interface components on [Astryx](https://astryx.atmeta.com)          | MIT     |
| `docs/`           | The pages of the docs                                                       | MIT     |
| `llms/`           | Plain copies of those pages, written by `bun run docs:md`                   | MIT     |
| `scripts/`        | The repository checks and the docs copies                                   | MIT     |
| `tests/`          | Tests of those scripts, of the lint and test setup and of CI                | MIT     |
| `stubs/sharp/`    | An empty package that keeps the `sharp` image library out of installs       | MIT     |
| `.principles/`    | Rules, each with why and how it is checked                                  |         |
| `.design/`        | Layout and approved designs                                                 |         |
| `openspec/`       | Specs, proposed changes and their task lists                                |         |
| `.agents/skills/` | The skills for coding agents                                                |         |
| `.claude/skills/` | A generated copy of the skills for Claude Code                              |         |

Skills written by others keep their own licenses, listed in
`THIRD_PARTY_NOTICES.md`.

## Workspaces

The folders in `apps/` and `packages/` are Bun workspaces. An app uses a shared
package through `workspace:*`, not through a relative path.

`packages/ui` exports TypeScript and CSS source with no build step of its own,
so whatever uses it has to be built by Vite.

## The docs site

`apps/docs` loads the pages from `docs/`, outside its own folder. It has no
analytics, Astro's telemetry is off in its scripts, and the built pages load
nothing from another host.

The site resizes no images, so the `overrides` field of the root
`package.json` replaces `sharp`, an optional dependency of Astro, with
`stubs/sharp`.
