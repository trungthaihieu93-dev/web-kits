# Third-party notices

Material in this repository that was written by others, with its license.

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
