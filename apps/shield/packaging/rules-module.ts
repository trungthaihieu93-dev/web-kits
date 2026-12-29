// Gives the popup the ids of the rules that do something other than block, so
// that the count leaves their matches out. Read from the ruleset of this build.
import { readFileSync } from "node:fs";

export const rulesModule = "virtual:shield-rules";

export function notBlockRuleIds(ruleset: string): number[] {
  const rules = JSON.parse(readFileSync(ruleset, "utf8")) as {
    id: number;
    action: { type: string };
  }[];
  return rules.filter((rule) => rule.action.type !== "block").map((r) => r.id);
}

export function rulesPlugin(ruleset: string) {
  return {
    name: "shield-rules",
    resolveId: (id: string) =>
      id === rulesModule ? `\0${rulesModule}` : undefined,
    load(id: string) {
      if (id !== `\0${rulesModule}`) return undefined;
      return `export const notBlockRuleIds = ${JSON.stringify(notBlockRuleIds(ruleset))};`;
    },
  };
}
