import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, expect, it } from "vitest";
import { packageFolder, packageNotices, thirdPartyFolders } from "./notices.ts";

const app = resolve(import.meta.dirname, "..");
const root = resolve(app, "../..");
const folder = mkdtempSync(join(tmpdir(), "shield-notices-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

function installed(name: string, files: Record<string, string>): string {
  const at = join(folder, name.replace("/", "-"));
  mkdirSync(at, { recursive: true });
  writeFileSync(
    join(at, "package.json"),
    JSON.stringify({ name, version: "1.0.0", license: "MIT" }),
  );
  for (const [file, text] of Object.entries(files)) {
    writeFileSync(join(at, file), text);
  }
  return at;
}

it("finds the package that holds a module", () => {
  expect(packageFolder("/r/node_modules/.bun/a@1/node_modules/a/x.js")).toBe(
    "/r/node_modules/.bun/a@1/node_modules/a",
  );
  expect(packageFolder("C:\\r\\node_modules\\@s\\b\\dist\\x.js")).toBe(
    "C:/r/node_modules/@s/b",
  );
  expect(packageFolder("/r/apps/shield/x.ts")).toBeUndefined();
});

it("copies every license and notice file of a package", () => {
  const at = installed("two", { LICENSE: "the license", "NOTICE.md": "more" });
  const { text, problems } = packageNotices([at, at]);
  expect(problems).toEqual([]);
  expect(text).toBe("== two 1.0.0 (MIT) ==\n\nthe license\nmore\n");
});

it("adds the license of the list that tldts carries", () => {
  const at = installed("tldts", { LICENSE: "its own" });
  const { text } = packageNotices([at]);
  expect(text).toContain("its own");
  expect(text).toContain("publicsuffix.org/list/public_suffix_list.dat");
  expect(text).toContain("Mozilla Public License Version 2.0");
});

it("fails for a package without a license file, after one with", () => {
  const good = installed("good", { LICENSE: "text" });
  const bare = installed("bare", { "index.js": "" });
  expect(packageNotices([good, bare]).problems).toEqual([
    "bare 1.0.0: ships no license file",
  ]);
});

it("keeps a text for one version only of a package that ships none", () => {
  const at = installed("wxt", {});
  expect(packageNotices([at]).problems).toHaveLength(1);
});

it("leaves the files of this repository out", () => {
  const own = join(app, "wxt.config.ts");
  const ui = join(root, "packages/ui/src/index.tsx");
  expect(
    thirdPartyFolders([own, ui, "\0virtual:shield-rules"], app, root),
  ).toEqual({ folders: new Set(), problems: [] });
});

it.each([
  "\0virtual:something-else",
  "\0commonjs-helper",
  "virtual:unknown",
  join(tmpdir(), "elsewhere.js"),
  join(app, "no-such-file.ts"),
])("fails for a module of unknown origin: %s", (id) => {
  const own = join(app, "wxt.config.ts");
  expect(thirdPartyFolders([own, id], app, root).problems).toHaveLength(1);
});

it("names the tool behind the code it adds", () => {
  const { folders, problems } = thirdPartyFolders(
    ["\0rolldown/runtime.js", "\0vite/preload-helper.js"],
    app,
    root,
  );
  expect(problems).toEqual([]);
  expect(packageNotices(folders).text).toMatch(/== rolldown [\s\S]*== vite /);
});
