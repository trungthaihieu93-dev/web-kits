import type { DeclarativeRule } from "@adguard/dnr-converter";

/** A rule of the ruleset and the list lines it was made from. */
export type SourcedRule = {
  rule: DeclarativeRule;
  sources: string[];
};

// `||host^` and nothing else. The last label holds a letter, so that an IP
// address stays a URL filter: `requestDomains` matches names, not addresses.
const hostOnly = /^\|\|((?:[a-z0-9_-]+\.)+[a-z0-9-]*[a-z][a-z0-9-]*)\^$/;

/** The host a rule names, when naming it is all its URL filter does. */
export function joinableHost(rule: DeclarativeRule): string | undefined {
  const { urlFilter, requestDomains, isUrlFilterCaseSensitive } =
    rule.condition;
  // A rule that already has `requestDomains` needs both to match; adding a
  // host to them would widen it.
  if (urlFilter === undefined || requestDomains !== undefined) return undefined;
  const written = isUrlFilterCaseSensitive
    ? urlFilter
    : urlFilter.toLowerCase();
  return hostOnly.exec(written)?.[1];
}

/** The same text for the same value, whatever the order of keys and entries. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).sort().join()}]`;
  }
  if (typeof value === "object" && value !== null) {
    return `{${Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, entry]) => `${key}:${canonical(entry)}`)
      .join()}}`;
  }
  return JSON.stringify(value);
}

/** Everything of a rule except the host it names. */
function withoutHost(rule: DeclarativeRule) {
  const { urlFilter, isUrlFilterCaseSensitive, ...condition } = rule.condition;
  const { id, ...rest } = rule;
  return { ...rest, condition };
}

/**
 * Joins the rules that differ only by the host they name into one rule with
 * those hosts in `requestDomains`, and numbers the result from 1. Action,
 * priority and every other condition have to be the same.
 */
export function joinByHost(input: SourcedRule[]): SourcedRule[] {
  type Group = { first: SourcedRule; hosts: Set<string>; sources: string[] };
  const groups = new Map<string, Group>();
  const order: (SourcedRule | Group)[] = [];

  for (const entry of input) {
    const host = joinableHost(entry.rule);
    if (host === undefined) {
      order.push(entry);
      continue;
    }
    const key = canonical(withoutHost(entry.rule));
    const group = groups.get(key);
    if (group) {
      group.hosts.add(host);
      group.sources.push(...entry.sources);
    } else {
      const created = {
        first: entry,
        hosts: new Set([host]),
        sources: [...entry.sources],
      };
      groups.set(key, created);
      order.push(created);
    }
  }

  return order.map((item, at) => {
    const id = at + 1;
    if ("rule" in item) {
      return { rule: { ...item.rule, id }, sources: item.sources };
    }
    // A host on its own keeps the form the converter gave it.
    if (item.sources.length === 1) {
      return { rule: { ...item.first.rule, id }, sources: item.sources };
    }
    const joined = withoutHost(item.first.rule);
    return {
      rule: {
        ...joined,
        id,
        condition: {
          ...joined.condition,
          requestDomains: [...item.hosts].sort(),
        },
      },
      sources: item.sources,
    };
  });
}
