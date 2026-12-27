import { spawnSync } from "node:child_process";
import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { writeDocs } from "../scripts/docs-md.ts";
import { repository } from "./fixture-repository.ts";

const fromHere = (path: string) =>
  fileURLToPath(new URL(path, import.meta.url));

// Text that reads as Markdown, so a formatter that does not know front matter
// rewrites it or can never accept it.
const descriptions = [
  "Names like __MSG_extName__",
  "Files like *.ts, **/*.md",
  '"+ plus"',
  '"Issue #"',
];

describe("Biome and the docs", () => {
  it.each(descriptions)(
    "leaves a page described %s alone",
    (description) => {
      const page = `---\ntitle: Home\ndescription: ${description}\n---\nText.\n`;
      const root = repository({ "docs/index.md": page });
      copyFileSync(fromHere("../biome.json"), join(root, "biome.json"));
      writeDocs(root);
      const copy = readFileSync(join(root, "llms/index.md"), "utf8");
      const biome = (command: string, ...args: string[]) =>
        spawnSync(
          process.execPath,
          [
            fromHere("../node_modules/@biomejs/biome/bin/biome"),
            command,
            ...args,
            "--error-on-warnings",
            "--no-errors-on-unmatched",
            "docs",
            "llms",
          ],
          { cwd: root, encoding: "utf8" },
        );

      biome("check", "--write");
      expect(readFileSync(join(root, "docs/index.md"), "utf8")).toBe(page);
      expect(readFileSync(join(root, "llms/index.md"), "utf8")).toBe(copy);
      const checked = biome("ci");
      expect(checked.stdout + checked.stderr).not.toMatch(/Found \d+ error/);
      expect(checked.status).toBe(0);
    },
    30_000,
  );
});
