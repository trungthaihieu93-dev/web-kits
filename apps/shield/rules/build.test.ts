import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DeclarativeRule } from "@adguard/dnr-converter";
import { afterEach, describe, expect, it } from "vitest";
import { budgetProblems, maxRegexRules, maxStaticRules } from "./budget.ts";
import { readLists } from "./build.ts";

const created: string[] = [];
afterEach(() => {
  for (const folder of created.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A folder with one pinned list. */
function lists(text: string, pinned = text): string {
  const folder = mkdtempSync(join(tmpdir(), "lists-"));
  created.push(folder);
  const list = {
    id: "a",
    name: "A",
    file: "a.txt",
    source: "https://example.com/a.txt",
    version: "1",
    date: "2026-01-01",
    license: "GPL-3.0-only",
    attribution: "Example.",
    sha256: createHash("sha256").update(pinned).digest("hex"),
  };
  writeFileSync(join(folder, "lists.json"), JSON.stringify({ lists: [list] }));
  writeFileSync(join(folder, "a.txt"), text);
  return folder;
}

const rules = (count: number, condition: object = { urlFilter: "x" }) =>
  Array.from({ length: count }, () => ({ condition }) as DeclarativeRule);

describe("the budget", () => {
  it.each([
    ["static", { urlFilter: "x" }, maxStaticRules],
    ["regular expression", { regexFilter: "x" }, maxRegexRules],
  ])("of %s rules holds at the limit, not above", (kind, condition, limit) => {
    expect(budgetProblems(rules(limit, condition))).toEqual([]);
    expect(budgetProblems(rules(limit + 1, condition))).toEqual([
      `${limit + 1} ${kind} rules are more than ${limit}`,
    ]);
  });

  it("refuses a ruleset with nothing in it", () => {
    expect(budgetProblems([])).toEqual(["the ruleset is empty"]);
  });
});

describe("the pinned lists", () => {
  it("are read the same with Windows line ends", () => {
    const [list] = readLists(lists("/a\r\n/b\r\n", "/a\n/b\n")).lists;
    expect(list?.text).toBe("/a\n/b\n");
  });

  it("are refused when a byte differs", () => {
    expect(() => readLists(lists("/a\n/b\n", "/a\n"))).toThrow(
      /a\.txt: is not the pinned version/,
    );
  });

  it("are refused when a file is missing", () => {
    const folder = lists("/a");
    rmSync(join(folder, "a.txt"));
    expect(() => readLists(folder)).toThrow(/a\.txt/);
  });

  it("in the repository are the pinned ones, each with its license", () => {
    const { pinned } = readLists(join(import.meta.dirname, "..", "lists"));
    expect(pinned.map((list) => list.id)).toEqual(["easylist", "abpvn"]);
    for (const list of pinned) {
      expect(list.license).toMatch(/^GPL-3\.0/);
      expect(list.attribution).not.toBe("");
    }
  });
});

describe("the build of the rules", () => {
  const run = (folder: string, out: string) =>
    spawnSync(
      process.execPath,
      [join(import.meta.dirname, "build.ts"), "--lists", folder, "--out", out],
      { encoding: "utf8" },
    );

  it("writes the ruleset with its notices", () => {
    const folder = lists("||a.example.com^\n");
    const out = join(folder, "out");
    expect(run(folder, out).status).toBe(0);
    expect(
      JSON.parse(readFileSync(join(out, "ads.json"), "utf8")),
    ).toHaveLength(1);
    expect(readFileSync(join(out, "NOTICE.txt"), "utf8")).toContain("Example.");
    expect(readFileSync(join(out, "LICENSE"), "utf8")).toContain(
      "GNU GENERAL PUBLIC LICENSE",
    );
  });

  it("leaves alone the files of the folder that it did not write", () => {
    const folder = lists("/banner.js");
    expect(run(folder, folder).status).toBe(0);
    expect(readFileSync(join(folder, "a.txt"), "utf8")).toBe("/banner.js");
  });

  it("fails over the budget and leaves no ruleset, not even an old one", () => {
    const paths = Array.from(
      { length: maxStaticRules + 1 },
      (_, at) => `/banner-${at}.`,
    );
    const folder = lists(paths.join("\n"));
    const out = join(folder, "out");
    expect(run(lists("/banner.js"), out).status).toBe(0);
    const result = run(folder, out);
    expect(result.stderr).toContain("Over budget: 20001 static rules");
    expect(result.status).toBe(1);
    expect(existsSync(join(out, "ads.json"))).toBe(false);
  }, 120_000);
});
