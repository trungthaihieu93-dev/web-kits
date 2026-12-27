# Engineering

## Checks come with tests

**Rule.** A change to a script in `scripts/` comes with a test in `tests/`.

**Why.** A check that was never seen to fail may not be checking anything.

**Checked by.** `bun run test` runs the tests; review checks that they exist.

## Exact versions, pinned actions

**Rule.** Dependencies are exact versions, peer dependency ranges aside, and
`bun.lock` is committed and written by Bun only. GitHub actions are pinned to a
commit, and workflows can only read the repository.

**Why.** A build should not change because someone else published something.

**Checked by.** `bun install --frozen-lockfile` in CI and `bun run test` for the
workflows; `bunfig.toml` makes `bun add` write exact versions; review.

## Shared code goes through the workspace

**Rule.** An app uses a package as `workspace:*`, never through a relative
path. A package is created when it has code.

**Why.** The boundary between packages stays visible and checkable.

**Checked by.** Review.

## One home for specs and plans

**Rule.** Specs, proposed changes and task lists live in `openspec/`.

**Why.** Two homes drift apart, and the reader cannot tell which one is right.

**Checked by.** `bun run check:specs` and `bun run check:agents`.

## Nothing private is committed

**Rule.** No personal data, local paths, private names, secrets or dotenv
files.

**Why.** The repository is public.

**Checked by.** Review; `.gitignore` covers dotenv files.
