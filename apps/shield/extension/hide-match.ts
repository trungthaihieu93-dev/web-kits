// Which hiding rules of the lists hold for one document. The build writes the
// data; `hiding/generic.css` holds the selectors that hold everywhere, and this
// decides whether a document gets that sheet and what it gets besides.
import { getPublicSuffix } from "tldts";

/** Domains a rule is for, and domains it is not for. `name.*` is any suffix. */
export type Scope = [include: string[], exclude: string[]];

/** An exception of a list that turns hiding off on the documents it names. */
export type PageException = {
  /** The URL filter; without one, `domains` alone says where. */
  filter?: string;
  domains: Scope;
  /** Turns off the selectors that are for every site. */
  generic: boolean;
  /** Turns off the selectors that name the site. */
  specific: boolean;
};

export type HidingData = {
  selectors: string[];
  /**
   * A selector, by its place in `selectors`, and where it holds. Without an
   * included domain it is a rule for every site, left out of the generic sheet
   * because it does not hold everywhere.
   */
  rules: [selector: number, include: string[], exclude: string[]][];
  /** Where a selector must not be used, whatever rule names it. */
  exceptions: [selector: number, ...scope: Scope][];
  pageExceptions: PageException[];
};

export type Plan = {
  /** Whether the document gets the generic sheet. */
  generic: boolean;
  /** The rules of its own, a rule for each selector. */
  css: string;
};

export const hidden = "{display:none!important}";

/**
 * The names a host can be listed under, the most specific first: itself, the
 * domains above it, and each of those with any public suffix.
 */
export function names(host: string): string[] {
  const labels = host.split(".");
  const suffix = getPublicSuffix(host);
  const kept = suffix ? labels.length - suffix.split(".").length : 0;
  return labels.flatMap((_, at) => [
    labels.slice(at).join("."),
    ...(at < kept ? [`${labels.slice(at, kept).join(".")}.*`] : []),
  ]);
}

/** The most specific name that a scope says anything about decides. */
export function inScope(
  [include, exclude]: Scope,
  hostNames: string[],
): boolean {
  for (const name of hostNames) {
    if (exclude.includes(name)) return false;
    if (include.includes(name)) return true;
  }
  return include.length === 0;
}

/** A URL filter of a list as a regular expression. */
export function filterPattern(filter: string): RegExp {
  let rest = filter;
  let start = "";
  let end = "";
  if (rest.startsWith("||")) {
    start = "^[a-z][a-z0-9+.-]*://([^/?#]*\\.)?";
    rest = rest.slice(2);
  } else if (rest.startsWith("|")) {
    start = "^";
    rest = rest.slice(1);
  }
  if (rest.endsWith("|")) {
    end = "$";
    rest = rest.slice(0, -1);
  }
  const body = rest
    .replace(/[.+?${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    // A separator: anything an address cannot hold inside a name, or its end.
    .replace(/\^/g, "(?:[^a-zA-Z0-9_.%-]|$)");
  return new RegExp(`${start}${body}${end}`, "i");
}

const hostOf = (address: string) =>
  new URL(address).hostname.replace(/\.$/, "");

export function matcher(data: HidingData) {
  const byName = new Map<string, number[]>();
  const everywhere: number[] = [];
  data.rules.forEach(([, include], at) => {
    if (include.length === 0) everywhere.push(at);
    for (const name of include) {
      const found = byName.get(name);
      if (found) found.push(at);
      else byName.set(name, [at]);
    }
  });
  const excepted = new Map<number, Scope[]>();
  for (const [selector, include, exclude] of data.exceptions) {
    const scopes = excepted.get(selector) ?? [];
    scopes.push([include, exclude]);
    excepted.set(selector, scopes);
  }
  const pages = data.pageExceptions.map((exception) => ({
    ...exception,
    pattern: exception.filter ? filterPattern(exception.filter) : undefined,
  }));

  /**
   * `addresses` are the document's own and that of the page it is in: an
   * exception for a page covers its frames.
   */
  return (host: string, addresses: readonly string[]): Plan => {
    let generic = true;
    let specific = true;
    for (const exception of pages) {
      const applies = addresses.some(
        (address) =>
          (exception.pattern?.test(address) ?? true) &&
          inScope(exception.domains, names(hostOf(address))),
      );
      if (!applies) continue;
      generic &&= !exception.generic;
      specific &&= !exception.specific;
    }
    const hostNames = names(host);
    const candidates = new Set(hostNames.flatMap((n) => byName.get(n) ?? []));
    if (generic) for (const at of everywhere) candidates.add(at);
    const selectors = new Set<number>();
    for (const at of candidates) {
      const [selector, include, exclude] = data.rules[
        at
      ] as HidingData["rules"][number];
      if (include.length > 0 && !specific) continue;
      if (!inScope([include, exclude], hostNames)) continue;
      const scopes = excepted.get(selector);
      if (scopes?.some((scope) => inScope(scope, hostNames))) continue;
      selectors.add(selector);
    }
    return {
      generic,
      css: [...selectors]
        .sort((a, b) => a - b)
        .map((at) => `${data.selectors[at]}${hidden}\n`)
        .join(""),
    };
  };
}
