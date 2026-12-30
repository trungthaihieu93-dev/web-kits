// What "a site" is, and the rules that leave one alone. A site is the registrable
// domain with its subdomains, from the public suffix list that ships in the
// build. A host without one, such as an IP address or `localhost`, is its own
// site.
import { getDomain } from "tldts";
import type { browser } from "wxt/browser";

type Rule = NonNullable<
  Parameters<
    (typeof browser)["declarativeNetRequest"]["updateSessionRules"]
  >[0]["addRules"]
>[number];

const stores = [
  /^chromewebstore\.google\.com\//,
  /^chrome\.google\.com\/webstore(\/|$)/,
  /^microsoftedge\.microsoft\.com\/addons(\/|$)/,
];

export type PageAddress = {
  /** The name of the site. */
  site: string;
  /** The host, without a closing dot. */
  host: string;
  /** The match pattern of the access the extension needs on the page. */
  origin: string;
};

/** Where a page is, if the extension can run on it. */
export function pageOf(address: string | undefined): PageAddress | undefined {
  if (!address || !URL.canParse(address)) return undefined;
  const { protocol, hostname, pathname } = new URL(address);
  if (protocol !== "http:" && protocol !== "https:") return undefined;
  if (stores.some((store) => store.test(`${hostname}${pathname}`))) {
    return undefined;
  }
  const host = hostname.replace(/\.$/, "");
  return {
    host,
    site: getDomain(host, { allowPrivateDomains: true }) ?? host,
    origin: `${protocol}//${hostname}/*`,
  };
}

export const siteOf = (address: string | undefined): string | undefined =>
  pageOf(address)?.site;

/**
 * A name that other sites are under, such as `com.vn` seen as a page of its
 * own, or an IPv6 address: a rule must not take it for a domain.
 */
export const exactOnly = (site: string): boolean =>
  site.startsWith("[") ||
  (site.includes(".") &&
    !/^[\d.]+$/.test(site) &&
    getDomain(site, { allowPrivateDomains: true }) === null);

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Above every priority the converter gives the rules of the lists.
const priority = 1_000_000_000;
// The tab id the browser gives a request that no tab made.
const noTab = -1;

/**
 * For each site that is off: a rule that lets everything on its pages through,
 * and one for the requests of its service worker, which belong to no page.
 */
export function siteRules(sites: readonly string[]): {
  dynamic: Rule[];
  session: Rule[];
} {
  return {
    dynamic: sites.map((site, at) => ({
      id: at + 1,
      priority,
      action: { type: "allowAllRequests" },
      condition: {
        ...(exactOnly(site)
          ? { regexFilter: `^https?://([^/]*@)?${escaped(site)}\\.?(:\\d+)?/` }
          : { requestDomains: [site] }),
        resourceTypes: ["main_frame"],
      },
    })),
    session: sites
      .filter((site) => !exactOnly(site))
      .map((site, at) => ({
        id: at + 1,
        priority,
        action: { type: "allow" },
        condition: { initiatorDomains: [site], tabIds: [noTab] },
      })),
  };
}

/**
 * The sites of a list that leave a host alone, the widest first. A rule for a
 * domain covers every name under it, which can be a site of its own name, such
 * as `app.localhost` under `localhost`.
 */
export function covering(sites: readonly string[], host: string): string[] {
  return sites
    .filter(
      (site) =>
        host === site || (!exactOnly(site) && host.endsWith(`.${site}`)),
    )
    .sort((a, b) => a.length - b.length);
}

/** Whether rules in the browser leave a host alone, by what they match. */
export function ruleCovers(
  rules: readonly { condition: Condition }[],
  host: string,
): boolean {
  return rules.some(({ condition: { requestDomains, regexFilter } }) =>
    regexFilter
      ? new RegExp(regexFilter).test(`http://${host}/`)
      : covering(requestDomains ?? [], host).length > 0,
  );
}

type Condition = {
  requestDomains?: string[] | undefined;
  initiatorDomains?: string[] | undefined;
  regexFilter?: string | undefined;
};

/** Whether two sets of these rules cover the same sites. */
export function sameSites(
  a: readonly { condition: Condition }[],
  b: readonly { condition: Condition }[],
): boolean {
  const names = (rules: typeof a) =>
    rules
      .map(
        ({ condition: c }) =>
          c.requestDomains?.[0] ?? c.initiatorDomains?.[0] ?? c.regexFilter,
      )
      .sort()
      .join(" ");
  return a.length === b.length && names(a) === names(b);
}
