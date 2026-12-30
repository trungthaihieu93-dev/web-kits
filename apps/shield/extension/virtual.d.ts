declare module "virtual:shield-rules" {
  /** Ids of the rules of the ruleset that do something other than block. */
  export const notBlockRuleIds: number[];
}

declare module "virtual:shield-hiding" {
  /** The hiding rules that do not hold on every site. */
  export const hidingData: import("./hide-match.ts").HidingData;
}
