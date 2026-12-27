---

title: Working with agents
description: Where coding agents find the rules, skills and specs
---

## One set of rules

`AGENTS.md` at the root is the only instruction file, for coding agents and
people alike. `CLAUDE.md` holds one line that imports it.

## Skills

A skill is written once, in `.agents/skills/<name>/SKILL.md`.
`bun run agents:sync` copies it to `.claude/skills`, where Claude Code reads it.
Skills copied from other projects are listed, with every change made to them,
in `THIRD_PARTY_NOTICES.md`.

## Specs and plans

Specs, proposed changes and task lists live in `openspec/`. Run the OpenSpec
CLI with `bun run openspec`, for example `bun run openspec list`.

## Reading these docs as text

`llms/llms.txt` lists a plain Markdown copy of every page.

## What is checked

`bun run check:agents` fails when `CLAUDE.md` is more than its import of
`AGENTS.md`, when another instruction file or agent setting appears, when the
copy of the skills in `.claude/skills` differs from `.agents/skills`, or when
specs or plans get a second home.
