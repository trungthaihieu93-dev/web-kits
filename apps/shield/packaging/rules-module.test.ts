import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { rulesPlugin } from "./rules-module.ts";

it("lists the rules that do not block", () => {
  const folder = mkdtempSync(join(tmpdir(), "shield-module-"));
  writeFileSync(
    join(folder, "ads.json"),
    JSON.stringify(
      ["block", "allow", "block", "modifyHeaders", "allowAllRequests"].map(
        (type, at) => ({ id: at + 1, action: { type } }),
      ),
    ),
  );
  const data = { selectors: ["#a\\:b", '[data-x="y"]'] };
  writeFileSync(join(folder, "hiding.json"), `${JSON.stringify(data)}\n`);
  const plugin = rulesPlugin(folder);
  // The module's text must give back what the build wrote.
  const hiding = plugin.resolveId("virtual:shield-hiding") ?? "";
  const made = plugin.load(hiding)?.replace("export const hidingData =", "");
  expect(new Function(`return ${made}`)()).toEqual(data);
  const id = plugin.resolveId("virtual:shield-rules") ?? "";
  expect(plugin.load(id)).toBe("export const notBlockRuleIds = [2,4,5];");
  expect(plugin.load("other")).toBeUndefined();
  expect(plugin.resolveId("other")).toBeUndefined();
  rmSync(folder, { recursive: true, force: true });
});
