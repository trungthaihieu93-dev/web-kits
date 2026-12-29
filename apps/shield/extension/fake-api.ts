// A browser for the tests: it holds the rulesets and the storage the way Chrome
// does, and can be told to reject a call.
import type { Api } from "./settings.ts";
import type { Match } from "./status.ts";

export type Fault =
  | "getEnabledRulesets"
  | "updateEnabledRulesets"
  | "setExtensionActionOptions"
  | "getMatchedRules"
  | "get"
  | "set";

export function fakeApi({
  stored = {},
  enabled = true,
  url = "https://news.example.com/article",
  tabId = 7,
  matches = [],
}: {
  stored?: Record<string, boolean>;
  enabled?: boolean;
  url?: string | undefined;
  tabId?: number | null;
  matches?: Match[];
} = {}) {
  const state = {
    stored: { ...stored },
    enabled,
    badge: undefined as boolean | undefined,
    askedTabs: [] as unknown[],
    faults: new Set<Fault>(),
  };
  const call = async <T>(name: Fault, answer: () => T): Promise<T> => {
    await null;
    if (state.faults.has(name)) throw new Error(`${name} rejects`);
    return answer();
  };
  const api = {
    declarativeNetRequest: {
      getEnabledRulesets: () =>
        call("getEnabledRulesets", () => (state.enabled ? ["ads"] : [])),
      updateEnabledRulesets: (options: { enableRulesetIds?: string[] }) =>
        call("updateEnabledRulesets", () => {
          state.enabled = options.enableRulesetIds?.includes("ads") ?? false;
        }),
      setExtensionActionOptions: (options: {
        displayActionCountAsBadgeText: boolean;
      }) =>
        call("setExtensionActionOptions", () => {
          state.badge = options.displayActionCountAsBadgeText;
        }),
      getMatchedRules: (filter: unknown) =>
        call("getMatchedRules", () => {
          state.askedTabs.push(filter);
          return { rulesMatchedInfo: matches };
        }),
    },
    storage: {
      local: {
        get: () => call("get", () => ({ ...state.stored })),
        set: (patch: Record<string, boolean>) =>
          call("set", () => {
            Object.assign(state.stored, patch);
          }),
      },
    },
    tabs: {
      query: async () => [
        {
          ...(tabId !== null && { id: tabId }),
          ...(url !== undefined && { url }),
        },
      ],
    },
  };
  return { api: api as unknown as Api, state };
}
