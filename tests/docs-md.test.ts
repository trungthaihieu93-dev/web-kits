import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { docsProblems, writeDocs } from "../scripts/docs-md.ts";
import { repository, write } from "./fixture-repository.ts";

const script = fileURLToPath(new URL("../scripts/docs-md.ts", import.meta.url));

const page = (title: string, body = "Text.") =>
  `---\ntitle: ${title}\ndescription: About ${title}\n---\n\n${body}\n`;

/** A repository whose copies are written and up to date. */
function docs(files: Record<string, string> = {}): string {
  const root = repository({
    "docs/index.md": page("Home"),
    "docs/guide/first-steps.md": page("First [steps]"),
    ...files,
  });
  writeDocs(root);
  return root;
}

const read = (root: string, file: string) =>
  readFileSync(join(root, file), "utf8");

describe("the docs copies", () => {
  it("hold each page, nested ones too, and an index", () => {
    const root = docs();
    expect(read(root, "llms/guide/first-steps.md")).toBe(
      "# First [steps]\n\n> About First [steps]\n\nText.\n",
    );
    expect(read(root, "llms/llms.txt")).toBe(
      "# Home\n\n> About Home\n\n## Pages\n\n" +
        "- [Home](index.md): About Home\n" +
        "- [First \\[steps\\]](guide/first-steps.md): About First [steps]\n",
    );
    expect(docsProblems(root)).toEqual([]);
    expect(writeDocs(root)).toEqual([]);
  });

  it.each(["docs/index.md", "llms/index.md", "llms/llms.txt"])(
    "do not care about Windows line ends in %s",
    (file) => {
      const root = docs();
      write(root, {
        [file]: `\uFEFF${read(root, file)}`.replace(/\n/g, "\r\n"),
      });
      expect(docsProblems(root)).toEqual([]);
    },
  );

  it("fail when a page changes", () => {
    const root = docs();
    write(root, { "docs/guide/first-steps.md": page("First [steps]", "New.") });
    expect(docsProblems(root)).toEqual([
      expect.stringContaining("llms/guide/first-steps.md: does not match"),
    ]);
  });

  it("fail when a copy is edited by hand", () => {
    const root = docs();
    write(root, { "llms/llms.txt": `${read(root, "llms/llms.txt")}more\n` });
    expect(docsProblems(root)).toEqual([
      expect.stringContaining("llms/llms.txt: does not match"),
    ]);
  });

  it("fail when a copy is missing", () => {
    const root = docs();
    rmSync(join(root, "llms/guide/first-steps.md"));
    expect(docsProblems(root)).toEqual([
      expect.stringContaining("llms/guide/first-steps.md: is missing"),
    ]);
  });

  it.each(["llms/old.md", "llms/guide/deeper/old.md", "llms/.hidden"])(
    "fail on the extra file %s and leave it there",
    (file) => {
      const root = docs();
      write(root, { [file]: "old" });
      writeDocs(root);
      expect(docsProblems(root)).toEqual([
        `${file}: has no page in docs/; delete it`,
      ]);
      expect(existsSync(join(root, file))).toBe(true);
    },
  );

  it.each([
    "docs/My Page.md",
    "docs/Page.md",
    "docs/a_b.md",
    "docs/.draft.md",
    "docs/page.mdx",
    "docs/page.MD",
    "docs/guide/picture.svg",
  ])(
    "refuse %s, which the site would show differently or not at all",
    (file) => {
      const root = docs({ [file]: page("Odd") });
      expect(docsProblems(root)).toEqual([
        expect.stringContaining(`${file}: a page is a .md file`),
      ]);
    },
  );

  it("refuse two pages with one address", () => {
    const root = docs({
      "docs/guide.md": page("Guide"),
      "docs/guide/index.md": page("Other"),
    });
    expect(docsProblems(root)).toEqual([
      expect.stringContaining("docs/guide/index.md: has the same address"),
    ]);
  });

  it.each([
    ["no front matter", "Text."],
    ["broken front matter", "---\ntitle: [\n---\n"],
    ["no description", "---\ntitle: A\n---\n"],
    ["an empty title", '---\ntitle: " "\ndescription: B\n---\n'],
    ["two lines", "---\ntitle: A\ndescription: |\n  B\n  C\n---\n"],
    ["a draft", "---\ntitle: A\ndescription: B\ndraft: true\n---\n"],
  ])("refuse a page with %s", (_, text) => {
    const root = docs({ "docs/bad.md": text });
    expect(docsProblems(root)).toEqual([
      expect.stringContaining("docs/bad.md: "),
    ]);
  });

  it("need a home page", () => {
    const root = repository({ "docs/other.md": page("Other") });
    expect(writeDocs(root)).toEqual([]);
    expect(docsProblems(root)).toEqual(["docs/index.md: is missing"]);
  });

  // Windows needs a setting or a right to make a link.
  it.skipIf(process.platform === "win32")("write through no link", () => {
    const root = docs();
    rmSync(join(root, "llms/index.md"));
    symlinkSync(join(root, "docs/index.md"), join(root, "llms/index.md"));
    expect(() => writeDocs(root)).toThrow("a link is in the way");
    expect(read(root, "docs/index.md")).toBe(page("Home"));
  });

  it("are checked without writing, and a misspelled option writes nothing", () => {
    const root = repository({ "docs/index.md": page("Home") });
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [script, ...args], { cwd: root }).status;
    expect(run("--check")).toBe(1);
    expect(run("--chek")).toBe(1);
    expect(existsSync(join(root, "llms"))).toBe(false);
    execFileSync(process.execPath, [script], { cwd: root });
    expect(run("--check")).toBe(0);
  });

  it("match the pages of this repository", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    expect(docsProblems(join(root, "."))).toEqual([]);
  });
});

describe("the copy of a page", () => {
  it("keeps the indentation of its first line", () => {
    const root = repository({
      "docs/index.md":
        "---\ntitle: A\ndescription: B\n---\n\n\n    code\n\nText.\n\n",
    });
    writeDocs(root);
    expect(readFileSync(join(root, "llms/index.md"), "utf8")).toBe(
      "# A\n\n> B\n\n    code\n\nText.\n",
    );
  });
});

describe("the folder of the repository", () => {
  // A loop that never ends would hang the test run, so run it on its own.
  it("is checked when the folder is named with a trailing separator", () => {
    const root = repository();
    write(root, {
      "docs/index.md": "---\ntitle: A\ndescription: B\n---\n",
    });
    writeDocs(root);
    expect(docsProblems(root)).toEqual([]);
    const script = new URL("../scripts/docs-md.ts", import.meta.url).href;
    const output = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "--eval",
        `import { docsProblems } from ${JSON.stringify(script)};
         console.log(docsProblems(process.argv[1]).length);`,
        `${root}/`,
      ],
      { encoding: "utf8", timeout: 10_000 },
    );
    expect(output.trim()).toBe("0");
  }, 30_000);
});
