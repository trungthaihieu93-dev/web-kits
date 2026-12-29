// A browser for the tests: it holds the rulesets, the rules, the alarm, the
// badges and the storage the way Chrome does, and can be told to reject a call.
import type { Api } from "./settings.ts";
import type { Match } from "./status.ts";

export type Fault =
  | "getEnabledRulesets"
  | "updateEnabledRulesets"
  | "setExtensionActionOptions"
  | "getMatchedRules"
  | "getDynamicRules"
  | "updateDynamicRules"
  | "getSessionRules"
  | "updateSessionRules"
  | "get"
  | "set"
  | "query"
  | "setBadgeText"
  | "getSession"
  | "setSession"
  | "executeScript"
  | "getAlarm"
  | "createAlarm"
  | "clearAlarm"
  | "contains";

type Rule = { id: number; condition: Record<string, unknown> };
type Update = { removeRuleIds?: number[]; addRules?: Rule[] };

export function fakeApi({
  stored = {},
  enabled = true,
  url = "https://news.example.com/article",
  tabId = 7,
  matches = [],
  otherTabs = [],
  access = () => true,
  session = {},
  loadedAt,
}: {
  stored?: Record<string, unknown>;
  enabled?: boolean;
  url?: string | undefined;
  tabId?: number | null;
  matches?: Match[];
  otherTabs?: { id: number; url?: string }[];
  access?: (origin: string) => boolean;
  session?: Record<string, unknown>;
  /** When the page of the tab was loaded; without it the page does not say. */
  loadedAt?: number | "never";
} = {}) {
  const state = {
    stored: { ...stored },
    session: { ...session } as Record<string, unknown>,
    enabled,
    badge: undefined as boolean | undefined,
    /** The badge text a tab has of its own. */
    tabBadges: new Map<number, string>(),
    dynamic: [] as Rule[],
    sessionRules: [] as Rule[],
    alarm: undefined as number | undefined,
    askedTabs: [] as unknown[],
    ruleWrites: 0,
    faults: new Set<Fault>(),
  };
  const call = async <T>(name: Fault, answer: () => T): Promise<T> => {
    await null;
    if (state.faults.has(name)) throw new Error(`${name} rejects`);
    return answer();
  };
  const updated = (rules: Rule[], { removeRuleIds, addRules }: Update) => {
    state.ruleWrites += 1;
    return [
      ...rules.filter((rule) => !removeRuleIds?.includes(rule.id)),
      ...(addRules ?? []),
    ];
  };
  const tabs = [
    {
      ...(tabId !== null && { id: tabId }),
      ...(url !== undefined && { url }),
    },
    ...otherTabs,
  ];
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
      getDynamicRules: () => call("getDynamicRules", () => state.dynamic),
      updateDynamicRules: (update: Update) =>
        call("updateDynamicRules", () => {
          state.dynamic = updated(state.dynamic, update);
        }),
      getSessionRules: () => call("getSessionRules", () => state.sessionRules),
      updateSessionRules: (update: Update) =>
        call("updateSessionRules", () => {
          state.sessionRules = updated(state.sessionRules, update);
        }),
    },
    storage: {
      local: {
        get: () => call("get", () => ({ ...state.stored })),
        set: (patch: Record<string, unknown>) =>
          call("set", () => {
            Object.assign(state.stored, patch);
          }),
      },
      session: {
        get: () => call("getSession", () => ({ ...state.session })),
        set: (patch: Record<string, unknown>) =>
          call("setSession", () => {
            Object.assign(state.session, patch);
          }),
      },
    },
    scripting: {
      executeScript: () =>
        loadedAt === "never"
          ? new Promise<never>(() => undefined)
          : call("executeScript", () => [{ result: loadedAt }]),
    },
    tabs: { query: () => call("query", () => tabs) },
    action: {
      setBadgeText: ({ tabId: id, text }: { tabId: number; text?: string }) =>
        call("setBadgeText", () => {
          if (text === undefined) state.tabBadges.delete(id);
          else state.tabBadges.set(id, text);
        }),
    },
    alarms: {
      get: () =>
        call("getAlarm", () =>
          state.alarm === undefined
            ? undefined
            : { scheduledTime: state.alarm },
        ),
      create: (_name: string, { when }: { when: number }) =>
        call("createAlarm", () => {
          state.alarm = when;
        }),
      clear: () =>
        call("clearAlarm", () => {
          state.alarm = undefined;
        }),
    },
    permissions: {
      contains: ({ origins }: { origins: string[] }) =>
        call("contains", () => origins.every(access)),
    },
  };
  return { api: api as unknown as Api, state };
}
