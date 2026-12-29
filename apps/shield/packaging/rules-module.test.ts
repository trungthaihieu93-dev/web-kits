import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { rulesPlugin } from "./rules-module.ts";

it("lists the rules that do not block", () => {
  const folder = mkdtempSync(join(tmpdir(), "shield-module-"));
  const ruleset = join(folder, "ads.json");
  writeFileSync(
    ruleset,
    JSON.stringify(
      ["block", "allow", "block", "modifyHeaders", "allowAllRequests"].map(
        (type, at) => ({ id: at + 1, action: { type } }),
      ),
    ),
  );
  const plugin = rulesPlugin(ruleset);
  const id = plugin.resolveId("virtual:shield-rules") ?? "";
  expect(plugin.load(id)).toBe("export const notBlockRuleIds = [2,4,5];");
  expect(plugin.load("other")).toBeUndefined();
  expect(plugin.resolveId("other")).toBeUndefined();
  rmSync(folder, { recursive: true, force: true });
});
