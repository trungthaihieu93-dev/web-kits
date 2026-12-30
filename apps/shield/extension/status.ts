// What the popup shows. The first state that applies wins.
import { isHidingOn } from "./hide-register.ts";
import { type PageLoad, pageLoad } from "./page-load.ts";
import {
  type Api,
  blocksOn,
  hasAccess,
  isBlocking,
  isPaused,
  readSettings,
  reconcile,
  ruleset,
  type Settings,
  shouldBlock,
} from "./settings.ts";
import { covering, pageOf, ruleCovers } from "./site.ts";

export type Status =
  | { kind: "cannotRun"; settings: Settings }
  | {
      kind: "problem";
      fault: "notBlocking" | "stillBlocking" | "notApplied" | "unknown";
    }
  | { kind: "problem"; fault: "noAccess"; site: string }
  /** Only given where ads are confirmed to be blocked, so the controls work. */
  | { kind: "problem"; fault: "notHiding"; site: string; load: PageLoad }
  | { kind: "off"; load: PageLoad }
  /** `ads` is the ads switch: off, nothing is blocked after the pause either. */
  | { kind: "paused"; until: number; ads: boolean; load: PageLoad }
  /**
   * `site` is the widest name that leaves the page alone, `covering` all of
   * them. `ads` is the ads switch: off, no other site is blocked either.
   */
  | {
      kind: "siteOff";
      site: string;
      covering: string[];
      ads: boolean;
      load: PageLoad;
    }
  | { kind: "adsOff"; site: string; load: PageLoad }
  /** `ads` is undefined when the browser does not give the count. */
  | { kind: "on"; site: string; ads: number | undefined; load: PageLoad };

export type Match = { rule: { ruleId: number; rulesetId: string } };

/** Blocked ads only: a match of an exception or another action is left out. */
export function countBlocked(
  matches: Match[],
  notBlockRules: ReadonlySet<number>,
): number {
  return matches.filter(
    ({ rule }) => rule.rulesetId === ruleset && !notBlockRules.has(rule.ruleId),
  ).length;
}

/**
 * What the browser does on the pages of a host that differs from the choice.
 */
async function fault(
  api: Api,
  settings: Settings,
  host: string,
): Promise<"notBlocking" | "stillBlocking" | "notApplied" | undefined> {
  const blocking = await isBlocking(api);
  if (blocking !== shouldBlock(settings)) {
    return blocking ? "stillBlocking" : "notBlocking";
  }
  if (!blocking) return undefined;
  const leftAlone = ruleCovers(
    await api.declarativeNetRequest.getDynamicRules(),
    host,
  );
  if (leftAlone === covering(settings.offSites, host).length > 0) {
    return undefined;
  }
  return leftAlone ? "notApplied" : "stillBlocking";
}

export async function readStatus(
  api: Api,
  notBlockRules: ReadonlySet<number>,
): Promise<Status> {
  // A failure shows below as a difference between the choice and the browser.
  await reconcile(api).catch(console.error);
  let settings: Settings;
  let tab: { id?: number | undefined; url?: string | undefined } | undefined;
  let page: ReturnType<typeof pageOf>;
  try {
    settings = await readSettings(api);
    [tab] = await api.tabs.query({ active: true, currentWindow: true });
    page = pageOf(tab?.url);
    if (!page) return { kind: "cannotRun", settings };
    const found = await fault(api, settings, page.host);
    if (found) return { kind: "problem", fault: found };
    if (!(await hasAccess(api, page.origin))) {
      return { kind: "problem", fault: "noAccess", site: page.site };
    }
    // After the problems with ads, which are shown alone.
    // Where the browser cannot say, hiding is taken to be off: the controls
    // stay, and nothing claims that the boxes are hidden.
    const hidden =
      !blocksOn(settings, page.host) ||
      (await isHidingOn(api, page.host).catch(() => false));
    if (!hidden) {
      const load = await pageLoad(api, tab?.id, page.host);
      return { kind: "problem", fault: "notHiding", site: page.site, load };
    }
  } catch (error) {
    console.error(error);
    return { kind: "problem", fault: "unknown" };
  }
  const { site, host } = page;
  const load = await pageLoad(api, tab?.id, host);
  if (!settings.enabled) return { kind: "off", load };
  if (isPaused(settings)) {
    return {
      kind: "paused",
      until: settings.pausedUntil,
      ads: settings.ads,
      load,
    };
  }
  const off = covering(settings.offSites, host);
  if (off[0] !== undefined) {
    return {
      kind: "siteOff",
      site: off[0],
      covering: off,
      ads: settings.ads,
      load,
    };
  }
  if (!settings.ads) return { kind: "adsOff", site, load };
  let ads: number | undefined;
  try {
    const { rulesMatchedInfo } =
      await api.declarativeNetRequest.getMatchedRules(
        tab?.id === undefined ? {} : { tabId: tab.id },
      );
    // Without a tab the answer would cover every tab.
    if (tab?.id !== undefined) {
      ads = countBlocked(rulesMatchedInfo, notBlockRules);
    }
  } catch (error) {
    console.error(error);
  }
  return { kind: "on", site, ads, load };
}
