// Gives the popup the ids of the rules that do something other than block, so
// that the count leaves their matches out, and the background worker the hiding
// rules. Both are read from what this build made.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const rulesModule = "virtual:shield-rules";

export function notBlockRuleIds(ruleset: string): number[] {
  const rules = JSON.parse(readFileSync(ruleset, "utf8")) as {
    id: number;
    action: { type: string };
  }[];
  return rules.filter((rule) => rule.action.type !== "block").map((r) => r.id);
}

export const hidingModule = "virtual:shield-hiding";

export function rulesPlugin(folder: string) {
  const modules: Record<string, () => string> = {
    [rulesModule]: () =>
      `export const notBlockRuleIds = ${JSON.stringify(notBlockRuleIds(join(folder, "ads.json")))};`,
    // As text: the browser reads JSON faster than a script of the same size.
    [hidingModule]: () =>
      `export const hidingData = JSON.parse(${JSON.stringify(readFileSync(join(folder, "hiding.json"), "utf8"))});`,
  };
  return {
    name: "shield-rules",
    resolveId: (id: string) => (id in modules ? `\0${id}` : undefined),
    load: (id: string) =>
      id.startsWith("\0") ? modules[id.slice(1)]?.() : undefined,
  };
}
