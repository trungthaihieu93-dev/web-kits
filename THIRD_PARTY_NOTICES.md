# Third-party notices

Material in this repository that was written by others, with its license.

## Filter lists

The files in `apps/shield/lists` are unchanged copies. The blocking rules are
generated from them, and both are distributed under GPL-3.0, whose text is in
[`apps/shield/LICENSE`](apps/shield/LICENSE).

- `easylist.txt`: [EasyList](https://easylist.to/), copyright The EasyList
  authors (https://easylist.to/). Dual licensed under
  [GPLv3+ or CC BY-SA 3.0+](https://easylist.to/pages/licence.html); used here
  under the GPL.
- `abpvn.txt`: [ABPVN List](https://github.com/abpvn/abpvn), copyright ABPVN
  (https://abpvn.com/),
  [GPLv3](https://github.com/abpvn/abpvn/blob/master/LICENSE).

The rules are converted with
[`@adguard/dnr-converter`](https://github.com/AdguardTeam/tsurlfilter)
3.0.1, GPL-3.0-only, which is used when the extension is built and is not part
of it.

## OpenSpec

The files under `.agents/skills/openspec*` and `.claude/skills/openspec*` are
written by the [OpenSpec](https://github.com/Fission-AI/OpenSpec) CLI, version
2.4.2.

```text
MIT License

Copyright (c) 2025 FISSION AI INC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

## superpowers

These folders under `.agents/skills` and their copies under `.claude/skills` are
taken from [superpowers](https://github.com/obra/superpowers), tag `v7.1.0`,
commit `522986dabe61efd8bee711a6ffe30df679cf6195`:

`brainstorming`, `dispatching-parallel-agents`, `executing-plans`,
`finishing-a-development-branch`, `receiving-code-review`,
`requesting-code-review`, `subagent-driven-development`,
`systematic-debugging`, `test-driven-development`, `using-git-worktrees`,
`using-superpowers`, `verification-before-completion`, `writing-plans` and
`writing-skills`.

Left out:

- Everything outside `skills/`: `hooks/`, the plugin folders for each agent,
  `gemini-extension.json`, `GEMINI.md`, `index.js`, `package.json`, `scripts/`,
  `tests/`, `docs/`, `assets/` and the repository's own documents and settings.
  `LICENSE` is reproduced below.
- `skills/diagnosing-superpowers/`, the whole folder: it reads session history
  and can file issues upstream.
- `skills/brainstorming/scripts/` (`frame-template.html`, `helper.js`,
  `server.cjs`, `start-server.sh` and `stop-server.sh`): they run a local web
  server.
- `skills/brainstorming/visual-companion.md`, which describes that server.
- `skills/systematic-debugging/find-polluter.sh`: it can report that no test
  pollutes when no test ran.
- `skills/writing-skills/render-graphs.js`: it writes into the skill folder,
  which then fails `check:agents`.
- `skills/writing-skills/references/anthropic-best-practices.md`: it appears to
  come from Anthropic's documentation, and it could not be confirmed that the
  license below covers it. The owner can ask to have it back.

Changed, only to remove or rewrite references to what was left out:

- `brainstorming/SKILL.md`: removed the "Visual Companion" section, the
  sentences that offer the companion under "Play It Back", and most of the
  "Show, don't tell" paragraph, which now only asks for a text sketch.
- `using-superpowers/references/muse-tools.md`: removed the sentence that says
  a plugin hook loads `using-superpowers`.
- `using-superpowers/references/hermes-tools.md`: removed the remark about the
  plugin, and the fallback now reads the skill from `.agents/skills/`.
- `writing-skills/references/discovery.md`: removed the references to
  `tests/skill-size/test-skill-size.sh`.
- `systematic-debugging/root-cause-tracing.md`: the call to `find-polluter.sh`
  is replaced by the steps to do the same search by hand.
- `writing-skills/references/flowcharts.md`: removed the paragraph and commands
  for `render-graphs.js`.
- `writing-skills/SKILL.md`: the pointer to the left-out best-practices file is
  now a link to the official page,
  <https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices>.

Kept as written: `finishing-a-development-branch` also looks for folders under
`.superpowers/brainstorm/`, which only the left-out server would write.

Some of these skills tell an agent to save designs and plans under
`docs/superpowers/`, to track tasks in a `TODO.md`, or to install with `npm`.
The rules in [`AGENTS.md`](AGENTS.md) win over them.

```text
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ecc

Six skills, one `SKILL.md` each, under `.agents/skills` and `.claude/skills` are
taken from [ecc](https://github.com/affaan-m/ECC), tag `v2.2.3`, commit
`c05b2d6614f62f6db0047669aa4eefb223d478f9`.

| Skill            | Why it was taken                                              |
| ---------------- | ------------------------------------------------------------- |
| `vite-patterns`  | Vite builds the extension.                                    |
| `react-patterns` | The popup and the shared components are React.                |
| `react-testing`  | It covers component tests with Testing Library and Vitest.    |
| `frontend-a11y`  | The popup and the shared components have to be accessible.    |
| `e2e-testing`    | It has Playwright patterns for testing in real browser pages. |
| `bun-runtime`    | Bun installs the dependencies and runs the scripts.           |

Parts of them do not fit this repository, such as Next.js and server
components, and the `npm`, `npx` and `bun test` commands. The rules in
[`AGENTS.md`](AGENTS.md) win over them.

Left out: every other file of that repository, among them its hooks, MCP
configuration, installers, scripts, rules, agents, commands and other skills.
`LICENSE` is reproduced below.

Changed, only to remove or rewrite references to what was left out:

- `vite-patterns` and `frontend-a11y`: removed the "Related Skills" section.
- `react-patterns`: removed the "Related" section, the link to
  `rules/react/hooks.md` and the line linking the `accessibility` skill.
- `react-testing`: removed the line linking the `accessibility` skill and, under
  "Related", the rules, agents, commands and the `accessibility` and
  `tdd-workflow` skills.

`e2e-testing` and `bun-runtime` are unchanged.

```text
MIT License

Copyright (c) 2026 Affaan Mustafa

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
