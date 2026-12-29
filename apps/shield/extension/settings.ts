// The two choices of this version, and the one place that puts them in force.
// The browser keeps enabled rulesets across restarts but not across extension
// updates, so the stored choice is the truth and the browser is brought to it.
import type { browser } from "wxt/browser";

export const ruleset = "ads";

export type Settings = {
  /** The master switch. */
  enabled: boolean;
  /** The ads switch. */
  ads: boolean;
};

/** What became of a change the user asked for. */
export type Change = "failed" | "same" | "switched";

export type Api = {
  declarativeNetRequest: Pick<
    (typeof browser)["declarativeNetRequest"],
    | "getEnabledRulesets"
    | "updateEnabledRulesets"
    | "setExtensionActionOptions"
    | "getMatchedRules"
  >;
  storage: { local: Pick<(typeof browser)["storage"]["local"], "get" | "set"> };
  tabs: Pick<(typeof browser)["tabs"], "query" | "reload">;
};

export const shouldBlock = ({ enabled, ads }: Settings): boolean =>
  enabled && ads;

export async function readSettings(api: Api): Promise<Settings> {
  const stored = await api.storage.local.get(["enabled", "ads"]);
  // On, with ads enabled, until the user says otherwise.
  return { enabled: stored.enabled !== false, ads: stored.ads !== false };
}

export async function isBlocking(api: Api): Promise<boolean> {
  const enabled = await api.declarativeNetRequest.getEnabledRulesets();
  return enabled.includes(ruleset);
}

// The number on the icon is the browser's own count, so it is shown only while
// the rules are wanted and in force.
async function apply(api: Api, settings: Settings): Promise<void> {
  const wanted = shouldBlock(settings);
  try {
    if ((await isBlocking(api)) !== wanted) {
      await api.declarativeNetRequest.updateEnabledRulesets(
        wanted
          ? { enableRulesetIds: [ruleset] }
          : { disableRulesetIds: [ruleset] },
      );
    }
  } finally {
    await api.declarativeNetRequest.setExtensionActionOptions({
      displayActionCountAsBadgeText: wanted && (await isBlocking(api)),
    });
  }
}

// The popup and the background worker change the same things.
const oneAtATime = <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks.request("settings", task) as Promise<T>;

/** Brings the browser to the stored choice. */
export function reconcile(api: Api): Promise<void> {
  return oneAtATime(async () => apply(api, await readSettings(api)));
}

/**
 * Puts a change in force and stores it, and says whether that turned blocking
 * on or off. When either step fails, the earlier choice stays.
 */
export function change(api: Api, patch: Partial<Settings>): Promise<Change> {
  return oneAtATime(async () => {
    let before: Settings | undefined;
    try {
      before = await readSettings(api);
      const after = { ...before, ...patch };
      await apply(api, after);
      await api.storage.local.set(patch);
      return shouldBlock(before) === shouldBlock(after) ? "same" : "switched";
    } catch (error) {
      console.error(error);
      if (before) await apply(api, before).catch(console.error);
      return "failed";
    }
  });
}
