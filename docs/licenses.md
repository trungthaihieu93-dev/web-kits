---

title: Licenses
description: The line between the MIT packages and the GPL-3.0 extension
---

Shared packages and the docs site are released under the MIT License, in the
file `LICENSE`. The extension in `apps/shield` is released under GPL-3.0, in
`apps/shield/LICENSE`. Material written by others is listed in
`THIRD_PARTY_NOTICES.md`.

## Filter lists

The converter, the filter lists in `apps/shield/lists` and the rules built
from them stay inside the extension, so they are distributed under GPL-3.0. The
build writes a notice that names each list, its version, source, license and
authors next to the ruleset, with the license text.

Each build of the extension holds `LICENSE`, the GPL-3.0 text, and
`THIRD_PARTY_NOTICES.txt`: the filter lists and every package in the build with
its license.

## The boundary check

`bun run check:licenses` guards the line between the two, and CI runs it. It
fails when:

- a package in `packages/` is not `"license": "MIT"`;
- something a package depends on, directly or not, has a license other than
  MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC or 0BSD, or is not
  installed, unless it is an optional peer dependency;
- a package depends on or imports something from `apps/`;
- a file in `packages/` looks like filter list data or generated rules. A test
  file may hold up to 10 short rules for `example.com`.

The last rule recognizes common forms only, and no rule notices code that was
copied by hand. Review still has to look.

The check covers what `packages/` depends on. It does not check what the apps
depend on.
