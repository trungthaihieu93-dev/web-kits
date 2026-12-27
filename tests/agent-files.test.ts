import { execFileSync } from "node:child_process";
import {
  existsSync,
  globSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { agentFileProblems, syncSkills } from "../scripts/check-agent-files.ts";
import { repository, write } from "./fixture-repository.ts";

const skill = "---\nname: a\ndescription: Does a.\n---\nBody\n";
const source = ".agents/skills/a/SKILL.md";
const copy = ".claude/skills/a/SKILL.md";
const base = {
  "AGENTS.md": "# Rules\n",
  "CLAUDE.md": "@AGENTS.md\n",
  ".agents/skills/.openspec-target": "codex",
  [source]: skill,
  [copy]: skill,
};

const agents = (files: Parameters<typeof repository>[0] = {}) =>
  repository({ ...base, ...files });
const problems = (files: Parameters<typeof repository>[0] = {}) =>
  agentFileProblems(agents(files));
const without = (file: string) => {
  const root = agents();
  rmSync(join(root, file));
  return agentFileProblems(root);
};

it("passes when the agent files agree", () => {
  expect(problems()).toEqual([]);
});

describe("AGENTS.md and CLAUDE.md", () => {
  it.each(["AGENTS.md", "CLAUDE.md"])("requires %s", (file) => {
    expect(without(file)).toEqual([`${file}: is missing`]);
  });

  it("requires them in the repository, not only on disk", () => {
    expect(problems({ ".gitignore": "CLAUDE.md\n" })).toEqual([
      "CLAUDE.md: is missing",
    ]);
  });

  it.each([
    ["AGENTS.md", " \n", "is empty"],
    ["AGENTS.md", "a".repeat(32 * 1024 + 1), "larger than 32 KiB"],
    ["CLAUDE.md", "@AGENTS.md\nAlso do this.\n", "must hold only"],
    ["CLAUDE.md", "Read this first.\n@AGENTS.md\n", "must hold only"],
    ["CLAUDE.md", "# Rules\n", "must hold only"],
  ])("refuses %s holding %j", (file, content, message) => {
    expect(problems({ [file]: content })).toEqual([
      expect.stringContaining(message),
    ]);
  });

  it.runIf(process.platform !== "win32")("refuses a link", () => {
    const root = agents({ "other.md": "@AGENTS.md\n" });
    rmSync(join(root, "CLAUDE.md"));
    symlinkSync("other.md", join(root, "CLAUDE.md"));
    expect(agentFileProblems(root)).toEqual([
      "CLAUDE.md: must be a file, not a link",
    ]);
  });
});

describe("a second instruction file", () => {
  it.each([
    "GEMINI.md",
    "AGENTS.override.md",
    "CLAUDE.local.md",
    "claude.MD.bak/Claude.md",
    "apps/shield/AGENTS.md",
    "packages/ui/a b ü/agents.md",
    ".claude/CLAUDE.md",
    ".agents/skills/a/AGENTS.md",
    "opencode.json",
    "apps/shield/opencode.jsonc",
    ".agents/rules/style.md",
    ".claude/settings.json",
    ".codex/config.toml",
    ".gemini/settings.json",
    ".opencode/skills/b/SKILL.md",
    "apps/shield/.claude/skills/b/SKILL.md",
  ])("is refused: %s", (file) => {
    expect(problems({ [file]: "x" })).toContainEqual(
      expect.stringContaining(`${file}: `),
    );
  });
});

describe("skills", () => {
  it.each([
    [copy, `${copy}: is missing`],
    [source, `${copy}: has no source`],
  ])("must exist twice: without %s", (file, message) => {
    expect(without(file)).toEqual([expect.stringContaining(message)]);
  });

  it.each([source, copy])("must be equal: %s changed", (file) => {
    expect(problems({ [file]: `${skill}more\n` })).toEqual([
      expect.stringContaining(`${copy}: differs`),
    ]);
  });

  it("must have a copy of every file, however deep", () => {
    expect(problems({ ".agents/skills/a/references/x y.md": "x" })).toEqual([
      expect.stringContaining(".claude/skills/a/references/x y.md: is missing"),
    ]);
  });

  it("must not be added to the copy only", () => {
    expect(problems({ ".claude/skills/b/SKILL.md": skill })).toEqual([
      expect.stringContaining(".claude/skills/b/SKILL.md: has no source"),
    ]);
  });

  it("must not be loose files", () => {
    expect(problems({ ".agents/skills/notes.md": "x" })).toEqual([
      ".agents/skills/notes.md: is not inside a skill folder",
    ]);
    expect(problems({ ".claude/skills/.openspec-target": "codex" })).toEqual([
      expect.stringContaining("has no source"),
    ]);
  });

  it("need no metadata", () => {
    const text = "---\nname: a\ndescription: Third party.\n---\n";
    expect(problems({ [source]: text, [copy]: text })).toEqual([]);
  });

  it("need a SKILL.md", () => {
    const files = {
      ".agents/skills/b/notes.md": "x",
      ".claude/skills/b/notes.md": "x",
    };
    expect(problems(files)).toEqual([".agents/skills/b/SKILL.md: is missing"]);
  });

  it.each([
    ["Body only\n", "front matter"],
    ["---\n: [\n---\n", "front matter"],
    ["---\nname: b\ndescription: x\n---\n", '"name" must be "a"'],
    ["---\nname: a\n---\n", '"description"'],
    ["---\nname: a\ndescription: ' '\n---\n", '"description"'],
    ...["", " x", " [x]"].map((value) => [
      `---\nname: a\ndescription: x\nmetadata:${value}\nauthor: y\n---\n`,
      '"metadata" must be a mapping',
    ]),
  ])("need the front matter agents read: %j", (text, message) => {
    expect(problems({ [source]: text, [copy]: text })).toEqual([
      expect.stringContaining(message),
    ]);
  });

  it.runIf(process.platform !== "win32")("must not be links", () => {
    const root = agents();
    rmSync(join(root, copy));
    symlinkSync(join(root, source), join(root, copy));
    expect(agentFileProblems(root)).toEqual([
      `${copy}: must be a file, not a link`,
    ]);
  });
});

// The OpenSpec CLI writes this metadata; other skills need none.
describe("the OpenSpec skills of this repository", () => {
  const skills = globSync("{.agents,.claude}/skills/openspec*/SKILL.md");

  it("are there", () => {
    expect(skills.length).toBeGreaterThan(0);
  });

  it.each(skills)("keep their metadata as a mapping: %s", (file) => {
    const front = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(file, "utf8"));
    expect(parse(front?.[1] ?? "").metadata).toEqual(
      expect.objectContaining({ author: "openspec" }),
    );
  });
});

describe("specs and plans", () => {
  it.each([
    "docs/superpowers/specs/a.md",
    "docs/specs/a.md",
    "docs/plans/a.md",
    "docs/adr/0001.md",
    "plans/a.md",
    "Plans/A.md",
    "apps/shield/docs/Specs/a b.md",
    "packages/ui/plans/x/y.md",
    "apps/shield/openspec/changes/a/proposal.md",
  ])("have no second home at %s", (file) => {
    expect(problems({ [file]: "x" })).toEqual([
      `${file}: specs and plans belong in openspec/`,
    ]);
  });

  it("leave similar names alone", () => {
    expect(
      problems({
        "openspec/changes/a/proposal.md": "x",
        "docs/planning.md": "x",
        "docs/guide/specs.md": "x",
        "packages/ui/explanations.ts": "export {};",
        ".agents/skills/openspec/SKILL.md":
          "---\nname: openspec\ndescription: x\n---\n",
        ".claude/skills/openspec/SKILL.md":
          "---\nname: openspec\ndescription: x\n---\n",
      }),
    ).toEqual([]);
  });

  it("are looked for in files git would add, ignored ones too once added", () => {
    const ignored = { ".gitignore": "plans/\n", "plans/a.md": "x" };
    expect(problems(ignored)).toEqual([]);
    const root = agents(ignored);
    execFileSync("git", ["add", "--force", "plans/a.md"], { cwd: root });
    expect(agentFileProblems(root)).toHaveLength(1);
  });
});

describe("sync", () => {
  it("writes the missing and changed copies and nothing else", () => {
    const root = agents({
      ".agents/skills/a/references/x.md": "new",
      [copy]: "old",
      ".claude/skills/mine/SKILL.md": "kept",
    });
    expect(syncSkills(root).sort()).toEqual([
      copy,
      ".claude/skills/a/references/x.md",
    ]);
    expect(readFileSync(join(root, copy), "utf8")).toBe(skill);
    expect(
      readFileSync(join(root, ".claude/skills/mine/SKILL.md"), "utf8"),
    ).toBe("kept");
    expect(syncSkills(root)).toEqual([]);
  });

  it.each(["apps", ".agents/skills/b"])(
    "copies nothing when a linked folder is among the sources: %s",
    (kind) => {
      const root = agents({
        ".agents/skills/a/references/new.md": "new",
        "elsewhere/SKILL.md": "private",
      });
      const link =
        kind === "apps" ? ".agents/skills/a/linked" : ".agents/skills/b";
      symlinkSync(join(root, "elsewhere"), join(root, link), "junction");
      expect(() => syncSkills(root)).toThrow("a link is in the way");
      expect(existsSync(join(root, ".claude/skills/a/references/new.md"))).toBe(
        false,
      );
    },
  );

  it.runIf(process.platform !== "win32")(
    "does not copy the target of a linked file",
    () => {
      const root = agents({
        ".agents/skills/a/first.md": "new",
        "elsewhere.txt": "private",
      });
      symlinkSync(
        join(root, "elsewhere.txt"),
        join(root, ".agents/skills/a/z.md"),
      );
      expect(() => syncSkills(root)).toThrow(
        ".agents/skills/a/z.md: a link is in the way",
      );
      expect(existsSync(join(root, ".claude/skills/a/first.md"))).toBe(false);
      expect(existsSync(join(root, ".claude/skills/a/z.md"))).toBe(false);
    },
  );

  it("does not write through a link", () => {
    const root = agents({ "elsewhere/keep.txt": "x" });
    rmSync(join(root, ".claude/skills/a"), { recursive: true });
    write(root, { ".claude/skills/.keep": "" });
    symlinkSync(
      join(root, "elsewhere"),
      join(root, ".claude/skills/a"),
      "junction",
    );
    expect(() => syncSkills(root)).toThrow("a link is in the way");
  });
});
