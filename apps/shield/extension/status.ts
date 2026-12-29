// What the popup shows. The first state that applies wins.
import {
  type Api,
  isBlocking,
  readSettings,
  reconcile,
  ruleset,
  type Settings,
  shouldBlock,
} from "./settings.ts";

export type Status =
  | { kind: "cannotRun"; settings: Settings }
  | { kind: "problem"; fault: "notBlocking" | "stillBlocking" | "unknown" }
  | { kind: "off" }
  | { kind: "adsOff"; site: string }
  /** `ads` is undefined when the browser does not give the count. */
  | { kind: "on"; site: string; ads: number | undefined };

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

const stores = [
  /^chromewebstore\.google\.com\//,
  /^chrome\.google\.com\/webstore(\/|$)/,
  /^microsoftedge\.microsoft\.com\/addons(\/|$)/,
];

/** The name of the site of a page the extension can run on. */
export function siteOf(address: string | undefined): string | undefined {
  if (!address || !URL.canParse(address)) return undefined;
  const { protocol, hostname, pathname } = new URL(address);
  if (protocol !== "http:" && protocol !== "https:") return undefined;
  return stores.some((store) => store.test(`${hostname}${pathname}`))
    ? undefined
    : hostname;
}

export async function readStatus(
  api: Api,
  notBlockRules: ReadonlySet<number>,
): Promise<Status> {
  // A failure shows below as a difference between the choice and the browser.
  await reconcile(api).catch(console.error);
  let settings: Settings;
  let blocking: boolean;
  let tab: { id?: number | undefined; url?: string | undefined } | undefined;
  try {
    settings = await readSettings(api);
    blocking = await isBlocking(api);
    [tab] = await api.tabs.query({ active: true, currentWindow: true });
  } catch (error) {
    console.error(error);
    return { kind: "problem", fault: "unknown" };
  }
  const site = siteOf(tab?.url);
  if (site === undefined) return { kind: "cannotRun", settings };
  if (blocking !== shouldBlock(settings)) {
    return {
      kind: "problem",
      fault: blocking ? "stillBlocking" : "notBlocking",
    };
  }
  if (!settings.enabled) return { kind: "off" };
  if (!settings.ads) return { kind: "adsOff", site };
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
  return { kind: "on", site, ads };
}
