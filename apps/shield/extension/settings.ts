// The choices of the user, and the one place that puts them in force. The
// browser keeps enabled rulesets across restarts but not across extension
// updates, and drops alarms and session rules, so the stored choice is the
// truth and the browser is brought to it.
import type { browser } from "wxt/browser";
import { applyHiding, isHidingAdded } from "./hide-register.ts";
import { recordInForce } from "./page-load.ts";
import { covering, pageOf, sameSites, siteRules } from "./site.ts";

export const ruleset = "ads";
export const pauseAlarm = "pause";
export const pauseMinutes = 30;

export type Settings = {
  /** The master switch. */
  enabled: boolean;
  /** The ads switch. */
  ads: boolean;
  /** Sites that are off. */
  offSites: string[];
  /** When the pause ends, in milliseconds since 1970; 0 without a pause. */
  pausedUntil: number;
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
    | "getDynamicRules"
    | "updateDynamicRules"
    | "getSessionRules"
    | "updateSessionRules"
  >;
  storage: {
    local: Pick<(typeof browser)["storage"]["local"], "get" | "set">;
    session: Pick<(typeof browser)["storage"]["session"], "get" | "set">;
  };
  scripting: Pick<
    (typeof browser)["scripting"],
    | "executeScript"
    | "insertCSS"
    | "getRegisteredContentScripts"
    | "registerContentScripts"
    | "updateContentScripts"
    | "unregisterContentScripts"
  >;
  tabs: Pick<(typeof browser)["tabs"], "query" | "reload" | "create">;
  action: Pick<(typeof browser)["action"], "setBadgeText">;
  alarms: Pick<(typeof browser)["alarms"], "get" | "create" | "clear">;
  permissions: Pick<(typeof browser)["permissions"], "contains">;
};

export const isPaused = ({ pausedUntil }: Settings): boolean =>
  pausedUntil > Date.now();

/** Whether the rules of the lists are wanted at all. */
export const shouldBlock = (settings: Settings): boolean =>
  settings.enabled && settings.ads && !isPaused(settings);

/** Whether they are wanted on the pages of one host. */
export const blocksOn = (
  settings: Settings,
  host: string | undefined,
): boolean =>
  shouldBlock(settings) &&
  !(host && covering(settings.offSites, host).length > 0);

export async function readSettings(api: Api): Promise<Settings> {
  const stored: Record<string, unknown> = await api.storage.local.get([
    "enabled",
    "ads",
    "offSites",
    "pausedUntil",
  ]);
  const { offSites, pausedUntil } = stored;
  return {
    // On, with ads enabled, until the user says otherwise.
    enabled: stored.enabled !== false,
    ads: stored.ads !== false,
    offSites: Array.isArray(offSites)
      ? offSites.filter((site) => typeof site === "string")
      : [],
    pausedUntil: typeof pausedUntil === "number" ? pausedUntil : 0,
  };
}

export async function isBlocking(api: Api): Promise<boolean> {
  const enabled = await api.declarativeNetRequest.getEnabledRulesets();
  return enabled.includes(ruleset);
}

/** Whether the browser lets the extension work on an address. */
export async function hasAccess(api: Api, origin: string): Promise<boolean> {
  return api.permissions.contains({ origins: [origin] });
}

async function applySites(api: Api, sites: string[]): Promise<void> {
  const rules = siteRules(sites);
  const dnr = api.declarativeNetRequest;
  const dynamic = await dnr.getDynamicRules();
  if (!sameSites(dynamic, rules.dynamic)) {
    await dnr.updateDynamicRules({
      removeRuleIds: dynamic.map((rule) => rule.id),
      addRules: rules.dynamic,
    });
  }
  const session = await dnr.getSessionRules();
  if (!sameSites(session, rules.session)) {
    await dnr.updateSessionRules({
      removeRuleIds: session.map((rule) => rule.id),
      addRules: rules.session,
    });
  }
}

async function applyAlarm(api: Api, settings: Settings): Promise<void> {
  if (!isPaused(settings)) {
    await api.alarms.clear(pauseAlarm);
    return;
  }
  const set = await api.alarms.get(pauseAlarm);
  if (set?.scheduledTime !== settings.pausedUntil) {
    await api.alarms.create(pauseAlarm, { when: settings.pausedUntil });
  }
}

// The browser keeps the count of a page until it is loaded again, so a page
// where nothing is to be blocked now would keep showing its old number. A tab
// with an empty badge of its own shows none; taking that away shows the count.
async function applyBadges(api: Api, settings: Settings): Promise<void> {
  const tabs = await api.tabs.query({});
  await Promise.all(
    tabs.map(async ({ id, url }) => {
      if (id === undefined) return;
      try {
        const page = pageOf(url);
        const quiet =
          !page ||
          covering(settings.offSites, page.host).length > 0 ||
          !(await hasAccess(api, page.origin));
        await api.action.setBadgeText(
          quiet ? { tabId: id, text: "" } : { tabId: id },
        );
      } catch (error) {
        // A tab can be closed while it is looked at.
        console.error(error);
      }
    }),
  );
}

// The number on the icon is the browser's own count, so it is shown only while
// the rules are wanted and in force.
// `pauseEnd` is given only where a pause can have run out unnoticed, not for a
// change the user makes: the record must not take that for the end of a pause.
async function apply(
  api: Api,
  settings: Settings,
  pauseEnd = 0,
): Promise<void> {
  const wanted = shouldBlock(settings);
  try {
    // Before the rules of the lists go on, so a site that is off stays off.
    await applySites(api, settings.offSites);
    if ((await isBlocking(api)) !== wanted) {
      await api.declarativeNetRequest.updateEnabledRulesets(
        wanted
          ? { enableRulesetIds: [ruleset] }
          : { disableRulesetIds: [ruleset] },
      );
    }
    await applyAlarm(api, settings);
    // Hiding alone does not stop a change: ads are blocked without it, and the
    // popup says what is missing.
    await applyHiding(api, wanted, settings.offSites).catch(console.error);
    // Without the record the popup knows less, and the choice still applies.
    await recordInForce(api, wanted, settings.offSites, pauseEnd).catch(
      console.error,
    );
  } finally {
    // A problem has no number on the icon, also the one with hiding alone.
    const counted =
      wanted &&
      (await isBlocking(api)) &&
      (await isHidingAdded(api, settings.offSites).catch(() => false));
    await api.declarativeNetRequest.setExtensionActionOptions({
      displayActionCountAsBadgeText: counted,
    });
    await applyBadges(api, settings);
  }
}

// The popup and the background worker change the same things.
const oneAtATime = <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks.request("settings", task) as Promise<T>;

/** The stored choice, once no change is under way. */
export const readSettled = (api: Api): Promise<Settings> =>
  navigator.locks.request("settings", { mode: "shared" }, () =>
    readSettings(api),
  ) as Promise<Settings>;

/** Brings the browser to the stored choice. */
export function reconcile(api: Api): Promise<void> {
  return oneAtATime(async () => {
    const settings = await readSettings(api);
    await apply(api, settings, settings.pausedUntil);
  });
}

export type Patch =
  Partial<Settings> | ((before: Settings) => Partial<Settings>);

/**
 * Puts a change in force and stores it, and says whether that turned blocking
 * on or off for the pages of `host`. When either step fails, the earlier choice
 * stays.
 */
export function change(api: Api, patch: Patch, host?: string): Promise<Change> {
  return oneAtATime(async () => {
    let before: Settings | undefined;
    try {
      before = await readSettings(api);
      const asked = typeof patch === "function" ? patch(before) : patch;
      // Turning off ends a pause, so turning on again means on.
      const stored =
        asked.enabled === false ? { ...asked, pausedUntil: 0 } : asked;
      const after = { ...before, ...stored };
      const was = blocksOn(before, host);
      await apply(api, after);
      await api.storage.local.set(stored);
      return was === blocksOn(after, host) ? "same" : "switched";
    } catch (error) {
      console.error(error);
      if (before) await apply(api, before).catch(console.error);
      return "failed";
    }
  });
}

export const pauseNow = (): Partial<Settings> => ({
  pausedUntil: Date.now() + pauseMinutes * 60_000,
});

export const resumeNow: Partial<Settings> = { pausedUntil: 0 };

/** Turns sites on or off; on, every one named is taken off the list. */
export const turnSite =
  (sites: string | readonly string[], on: boolean): Patch =>
  ({ offSites }) => {
    const named = [sites].flat();
    const others = offSites.filter((other) => !named.includes(other));
    return { offSites: on ? others : [...others, ...named] };
  };
