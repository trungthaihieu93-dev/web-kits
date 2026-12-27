# Licensing

## Packages stay MIT

**Rule.** Every package in `packages/` is MIT, everything it depends on has a
permissive license, and it never depends on or imports from `apps/`. The
extension in `apps/shield` is GPL-3.0.

**Why.** Anyone may reuse the shared packages. The filter lists and their
converters are GPL, so they stay inside the extension.

**Checked by.** `bun run check:licenses`. It cannot notice code copied by hand,
so review still has to look.

## No filter data under `packages/`

**Rule.** Filter lists and rules generated from them never go under
`packages/`. A test file there may hold a few short rules for `example.com`.

**Why.** List data carries the license of its list.

**Checked by.** `bun run check:licenses`, which recognizes common forms only;
review.
