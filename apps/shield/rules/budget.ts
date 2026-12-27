import type { DeclarativeRule } from "@adguard/dnr-converter";

// Chrome guarantees 30,000 static and 1,000 regular expression rules. The
// limit on static rules is lower, which leaves room for the lists to grow.
export const maxStaticRules = 20_000;
export const maxRegexRules = 1_000;

export function regexRuleCount(rules: DeclarativeRule[]): number {
  return rules.filter((rule) => rule.condition.regexFilter !== undefined)
    .length;
}

export function budgetProblems(rules: DeclarativeRule[]): string[] {
  const problems: string[] = [];
  if (rules.length === 0) problems.push("the ruleset is empty");
  if (rules.length > maxStaticRules) {
    problems.push(
      `${rules.length} static rules are more than ${maxStaticRules}`,
    );
  }
  const regex = regexRuleCount(rules);
  if (regex > maxRegexRules) {
    problems.push(
      `${regex} regular expression rules are more than ${maxRegexRules}`,
    );
  }
  return problems;
}
