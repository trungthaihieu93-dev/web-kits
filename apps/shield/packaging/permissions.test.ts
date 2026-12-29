import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { hostPermissions, permissions } from "./permissions.ts";

const specs = resolve(import.meta.dirname, "../../../openspec");
const spec = "specs/privacy-and-permissions/spec.md";

it("asks for what the spec's table lists", () => {
  // In the proposed change until that change is archived.
  const file = [spec, `changes/add-ad-and-popup-blocker/${spec}`]
    .map((path) => join(specs, path))
    .find((path) => existsSync(path));
  const rows = readFileSync(file ?? "", "utf8")
    .split("\n")
    .flatMap((line) => /^\| ([^|]+?)\s*\|/.exec(line)?.[1] ?? [])
    .filter((cell) => cell !== "Permission" && !/^-+$/.test(cell));
  const [access, ...named] = rows;
  expect(access).toBe("Access to `http` and `https` sites");
  expect(named.map((cell) => cell.replaceAll("`", ""))).toEqual(permissions);
  expect(hostPermissions).toEqual(["http://*/*", "https://*/*"]);
});
