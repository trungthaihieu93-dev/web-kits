import { execFileSync } from "node:child_process";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { repository } from "./fixture-repository.ts";

const fromHere = (path: string) =>
  fileURLToPath(new URL(path, import.meta.url));

it("leaves the tests of other worktrees alone", () => {
  const root = repository({
    "tests/own.test.ts": "",
    ".worktrees/a/tests/hidden.test.ts": "",
    "worktrees/b/tests/plain.test.ts": "",
    "nested/worktrees/c/tests/deep.test.ts": "",
  });
  const listed = execFileSync(
    process.execPath,
    [
      fromHere("../node_modules/vitest/vitest.mjs"),
      "list",
      "--filesOnly",
      `--root=${root}`,
      `--config=${fromHere("../vitest.config.ts")}`,
    ],
    { cwd: root, encoding: "utf8" },
  );
  // Windows may spell the temporary folder two ways, so compare below it.
  const folder = basename(root);
  const files = listed
    .trim()
    .split(/\r?\n/)
    .map((file) => file.slice(file.indexOf(folder)));
  expect(files).toEqual([`${folder}/tests/own.test.ts`]);
}, 30_000);
