import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { repository } from "./fixture-repository.ts";

const scripts = fileURLToPath(new URL("../scripts/", import.meta.url));
// Only imported by the others; it checks nothing by itself.
const libraries = ["repository.ts"];
const commands = readdirSync(scripts).filter(
  (file) => file.endsWith(".ts") && !libraries.includes(file),
);

type Fault = {
  files: Record<string, string>;
  args?: string[];
  folder?: string;
  reports: string;
};

/** One fault for each script, and what the script has to say about it. */
const faults: Record<string, Fault> = {
  "check-agent-files.ts": {
    files: {},
    reports: "AGENTS.md: is missing",
  },
  "check-docs-sidebar.ts": {
    files: { "docs/index.md": "", "apps/docs/dist/index.html": "" },
    folder: "apps/docs",
    reports: "the sidebar has no link to /",
  },
  "check-license-boundary.ts": {
    files: { "packages/ui/list.txt": "||ads.invalid^" },
    reports: "packages/ui/list.txt: looks like filter list data",
  },
  "check-typecheck.ts": {
    files: { "packages/loose.ts": "" },
    reports: "packages/loose.ts: is outside every workspace",
  },
  "docs-md.ts": {
    files: {},
    args: ["--check"],
    reports: "docs/index.md: is missing",
  },
};

describe("the check scripts in a checkout reached through a link", () => {
  it("have a planted fault for each script", () => {
    expect(Object.keys(faults).sort()).toEqual([...commands].sort());
  });

  it.each(commands)("%s fails on its fault", (script) => {
    const fault = faults[script] as Fault;
    // `.gitignore` of the fixture leaves `dist/` out, as the repository does.
    const root = repository(fault.files);
    // A junction on Windows; the type is ignored elsewhere.
    symlinkSync(scripts, join(root, "linked"), "junction");
    const result = spawnSync(
      process.execPath,
      [join(root, "linked", script), ...(fault.args ?? [])],
      { cwd: join(root, fault.folder ?? "."), encoding: "utf8" },
    );
    expect(result.stderr).toContain(fault.reports);
    expect(result.status).toBe(1);
  });

  it.each(commands)("%s runs only when Node starts it", (script) => {
    const text = readFileSync(join(scripts, script), "utf8");
    expect(text).toContain("if (import.meta.main) {");
  });
});
