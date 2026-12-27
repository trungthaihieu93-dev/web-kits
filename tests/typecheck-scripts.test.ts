import { describe, expect, it } from "vitest";
import { typecheckProblems } from "../scripts/check-typecheck.ts";
import { workspaceFolders } from "../scripts/repository.ts";
import { repository } from "./fixture-repository.ts";

describe("type check scripts", () => {
  it("pass when every workspace runs tsc", () => {
    expect(typecheckProblems(repository())).toEqual([]);
  });

  it("are required in a new workspace", () => {
    const root = repository({
      "packages/new/package.json": { name: "new", license: "MIT" },
      "apps/other/package.json": { name: "other" },
    });
    expect(typecheckProblems(root)).toHaveLength(4);
  });

  it.each([
    "",
    "echo tsc -p tsconfig.json",
    "tsc -p tsconfig.json || true",
    "tsc -p tsconfig.json; exit 0",
    "tsc --version",
  ])("must not be %j", (typecheck) => {
    const root = repository({
      "packages/ui/package.json": {
        license: "MIT",
        scripts: { typecheck },
      },
    });
    expect(typecheckProblems(root)).toEqual([
      expect.stringContaining('packages/ui: the "typecheck" script'),
    ]);
  });

  it("need a tsconfig.json next to them", () => {
    const root = repository({
      "apps/other/package.json": {
        scripts: { typecheck: "tsc -p tsconfig.json" },
      },
    });
    expect(typecheckProblems(root)).toEqual([
      "apps/other: has no tsconfig.json",
    ]);
  });

  it("report a folder of code without a package.json", () => {
    const root = repository({ "packages/loose/src/a.ts": "export {};" });
    expect(typecheckProblems(root)).toEqual([
      "packages/loose: has no package.json, so nothing type checks it",
    ]);
  });

  it.each(["apps/loose.ts", "packages/loose.tsx"])(
    "report %s, which is in no workspace",
    (file) => {
      expect(typecheckProblems(repository({ [file]: "export {};" }))).toEqual([
        `${file}: is outside every workspace, so nothing type checks it`,
      ]);
    },
  );

  it("read the folders from the workspaces patterns", () => {
    const root = repository({
      "package.json": { workspaces: ["tools/*"] },
      "tools/a b/x.txt": "",
      "tools/README.md": "",
    });
    expect(workspaceFolders(root)).toEqual(["tools/a b"]);
  });

  it("refuse a workspaces pattern they cannot read", () => {
    const root = repository({
      "package.json": { workspaces: ["packages/**"] },
    });
    expect(() => workspaceFolders(root)).toThrow("Unsupported");
  });
});
