import { execFileSync } from "node:child_process";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boundaryProblems } from "../scripts/check-license-boundary.ts";
import { repository, write } from "./fixture-repository.ts";

const ui = (manifest: object = {}) => ({
  "packages/ui/package.json": { name: "@kit/ui", license: "MIT", ...manifest },
});
const installed = (name: string, manifest: object = { license: "MIT" }) => ({
  [`node_modules/${name}/package.json`]: { name, ...manifest },
});
const problems = (files: Parameters<typeof repository>[0]) =>
  boundaryProblems(repository(files));

it("passes a repository that keeps the boundary", () => {
  expect(problems({})).toEqual([]);
});

describe("package licenses", () => {
  it("must be MIT, in the first package and in a later one", () => {
    expect(
      problems({
        ...ui({ license: "ISC" }),
        "packages/zz/package.json": { name: "zz" },
      }),
    ).toEqual([
      'packages/ui: "license" must be "MIT"',
      'packages/zz: "license" must be "MIT"',
    ]);
  });

  it("need a package.json to be named in", () => {
    expect(problems({ "packages/loose/index.ts": "export {};" })).toEqual([
      "packages/loose: has no package.json that names its license",
    ]);
  });
});

describe("dependency licenses", () => {
  it.each([
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ])("are checked for %s", (field) => {
    expect(
      problems({
        ...ui({ [field]: { gpl: "1" } }),
        ...installed("gpl", { license: "GPL-3.0" }),
      }),
    ).toEqual([
      'packages/ui: gpl has a license that is not allowed: "GPL-3.0"',
    ]);
  });

  it("are checked through the whole tree", () => {
    expect(
      problems({
        ...ui({ dependencies: { good: "1" } }),
        ...installed("good", {
          license: "0BSD",
          dependencies: { "@scope/middle": "1" },
        }),
        ...installed("@scope/middle", {
          license: "BSD-2-Clause",
          optionalDependencies: { deep: "1" },
        }),
        ...installed("deep", {}),
      }),
    ).toEqual(["packages/ui: deep has a license that is not allowed: none"]);
  });

  it("are read from the copy a dependency would load", () => {
    expect(
      problems({
        ...ui({ dependencies: { a: "1" } }),
        ...installed("a", { license: "MIT", dependencies: { b: "2" } }),
        ...installed("b"),
        "node_modules/a/node_modules/b/package.json": { license: "MPL-2.0" },
      }),
    ).toEqual(['packages/ui: b has a license that is not allowed: "MPL-2.0"']);
  });

  it("must be one allowed identifier, not an expression", () => {
    expect(
      problems({
        ...ui({ dependencies: { dual: "1" } }),
        ...installed("dual", { license: "(MIT OR GPL-3.0)" }),
      }),
    ).toHaveLength(1);
  });

  it.each([
    ["css-mediaquery", "0.1.2", 0],
    ["css-mediaquery", "0.1.3", 1],
    ["another", "0.1.2", 1],
  ])('accept "BSD" only where it was read: %s@%s', (name, version, count) => {
    expect(
      problems({
        ...ui({ dependencies: { [name]: version } }),
        ...installed(name, { license: "BSD", version }),
      }),
    ).toHaveLength(count);
  });

  it("fail when a dependency is not installed", () => {
    expect(
      problems(
        ui({
          dependencies: { gone: "1" },
          optionalDependencies: { "other-system": "1" },
          peerDependencies: { required: "1" },
        }),
      ),
    ).toHaveLength(3);
  });

  it("skip an optional peer that is not installed", () => {
    expect(
      problems(
        ui({
          peerDependencies: { extra: "1" },
          peerDependenciesMeta: { extra: { optional: true } },
        }),
      ),
    ).toEqual([]);
  });

  it("skip the development dependencies of dependencies", () => {
    expect(
      problems({
        ...ui({ dependencies: { a: "1" } }),
        ...installed("a", {
          license: "Apache-2.0",
          devDependencies: { gone: "1" },
        }),
      }),
    ).toEqual([]);
  });
});

describe("packages and apps", () => {
  it.each([
    ["by name", { "@kit/shield": "workspace:*" }],
    ["by alias", { other: "workspace:@kit/shield@*" }],
    ["by path", { other: "file:../../apps/shield" }],
  ])("are kept apart when a dependency points at one %s", (_, dependencies) => {
    expect(problems(ui({ dependencies }))).toContainEqual(
      expect.stringContaining("depends on an app through"),
    );
  });

  it("are kept apart in a package.json deeper in a package", () => {
    expect(
      problems({
        "packages/ui/demo/package.json": {
          devDependencies: { "@kit/shield": "*" },
        },
      }),
    ).toEqual([
      "packages/ui/demo/package.json: depends on an app through @kit/shield",
    ]);
  });

  it("are kept apart when an installed dependency is a link to an app", () => {
    const root = repository(ui({ dependencies: { innocent: "1" } }));
    write(root, { "node_modules/.keep": "" });
    symlinkSync(
      join(root, "apps/shield"),
      join(root, "node_modules/innocent"),
      "junction",
    );
    expect(boundaryProblems(root)).toContain(
      "packages/ui: depends on an app through innocent",
    );
  });

  it.each([
    ["a.ts", 'import { x } from "@kit/shield";'],
    ["a.ts", 'import "@kit/shield/styles.css";'],
    ["a.ts", 'const x = await import(\n  "@kit/shield"\n);'],
    ["a.cjs", "require('@kit/shield')"],
    ["a.d.ts", '/// <reference types="@kit/shield" />'],
    ["a.ts", 'export * from "../../../apps/shield/rules";'],
    ["a.ts", "const url = new URL(`../../../apps/shield/x`, base);"],
    ["a b.css", "a { background: url(../../../apps/shield/icon.png) }"],
    ["tsconfig.json", '{ "include": ["../../apps/shield"] }'],
  ])("are kept apart in %s: %s", (name, content) => {
    const folder = name === "tsconfig.json" ? "packages/ui" : "packages/ui/src";
    expect(problems({ [`${folder}/${name}`]: content })).toEqual([
      expect.stringContaining("imports from an app"),
    ]);
  });

  it("allow a word that only happens to be an app's name", () => {
    expect(
      problems({ "packages/ui/a.ts": 'export const icon = "@kit/shield";' }),
    ).toEqual([]);
  });
});

describe("filter list data", () => {
  it.each([
    ["list.txt", "[Adblock Plus 2.0]\n! Title: x"],
    ["list", "! comment\n||ads.invalid^"],
    ["data.ts", 'export const a = ["||ads.invalid/banner$script"];'],
    ["hide.txt", "##.ad-banner"],
    ["hide.txt", "news.invalid,~a.invalid##div[data-ad]"],
    ["hide.yaml", "- news.invalid#@##sponsor"],
    ["rules.json", '[{"condition":{"urlFilter":"ads"}}]'],
    ["rules.ts", "const c = { requestDomains: [\n  'ads.invalid',\n] };"],
    ["hosts", "# block\n0.0.0.0 ads.invalid\n"],
    ["list.gz", "anything"],
    ["a list ünï.dat", "||quảng-cáo.invalid^"],
    ["dist-like/x.min.js", 'a="x";b="||ads.invalid^"'],
  ])("is refused in %s: %j", (name, content) => {
    expect(problems({ [`packages/ui/${name}`]: content })).toEqual([
      expect.stringContaining(`packages/ui/${name}: `),
    ]);
  });

  it("is refused directly in packages/ and as UTF-16", () => {
    expect(
      problems({
        "packages/list.txt": Buffer.from("\uFEFF||ads.invalid^", "utf16le"),
      }),
    ).toHaveLength(1);
  });

  it("leaves ordinary code and prose alone", () => {
    expect(
      problems({
        "packages/ui/a.ts":
          "const a = b ||c.d;\nconst e = { urlFilter: value };\ntype F = { requestDomains: string[] };",
        "packages/ui/README.md": "## Heading\n\n### Another\n\n`[a](#b)`",
        "packages/ui/hosts": "127.0.0.1 localhost",
      }),
    ).toEqual([]);
  });

  it.each(["a.test.ts", "tests/fixture.txt", "__tests__/a.ts"])(
    "allows short rules for example.com in %s",
    (name) => {
      expect(
        problems({
          [`packages/ui/${name}`]:
            '"||ads.example.com^"\n"example.com##.ad"\n{ requestDomains: ["example.com", "a.example.com"] }',
        }),
      ).toEqual([]);
    },
  );

  it.each([
    "||ads.example.net^",
    "||notexample.com^",
    "||example.com.invalid^",
    "||ads.invalid^$domain=example.com",
    "##.ad",
    '"||a.example.com^"\n"||ads.invalid^"',
    '{ requestDomains: ["example.com", "ads.invalid"] }',
    "||a.example.com^\n".repeat(11),
  ])("refuses in a test file: %j", (content) => {
    expect(problems({ "packages/ui/a.test.ts": content })).toHaveLength(1);
  });

  it("refuses a list header even in a test file", () => {
    expect(
      problems({ "packages/ui/a.test.ts": '"[Adblock Plus 2.0]"' }),
    ).toHaveLength(1);
  });

  it("is looked for in files git would add, not in ignored ones", () => {
    expect(problems({ "packages/ui/dist/list.txt": "||ads.invalid^" })).toEqual(
      [],
    );
    const root = repository({ "packages/ui/dist/list.txt": "||ads.invalid^" });
    execFileSync("git", ["add", "--force", "packages/ui/dist/list.txt"], {
      cwd: root,
    });
    expect(boundaryProblems(root)).toHaveLength(1);
  });

  it("refuses a repository nested in a package", () => {
    const root = repository({ "packages/ui/vendor/a.txt": "" });
    execFileSync("git", ["init", "--quiet"], {
      cwd: join(root, "packages/ui/vendor"),
    });
    expect(boundaryProblems(root)).toEqual([
      expect.stringContaining("nested repository"),
    ]);
  });
});
