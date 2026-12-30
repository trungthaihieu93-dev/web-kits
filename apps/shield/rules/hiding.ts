// Turns the hiding rules of the lists, and the exceptions that turn hiding off
// on a page, into a sheet for every site and the data for the rest. Every line
// is used or skipped with a type.
import { parse, type Selector } from "css-what";
import {
  type HidingData,
  hidden,
  type PageException,
  type Scope,
} from "../extension/hide-match.ts";
import type { ListRule, Skipped } from "./convert.ts";

export const extendedSyntax = "hiding rule in extended syntax";
export const stylingRule = "hiding rule that sets a style";
export const badSelector = "hiding selector the browser does not take";
export const badDomain = "hiding rule for a domain that is not a host name";
export const cancelledRule = "hiding rule cancelled by an exception";
export const badException =
  "exception for element hiding with an unsupported option";

export type Hiding = {
  /** The sheet for every site. */
  sheet: string;
  data: HidingData;
  skipped: Skipped[];
  counts: {
    /** Rules in the sheet for every site. */
    everywhere: number;
    /** Rules that hold on some sites only. */
    some: number;
    exceptions: number;
    /** Rules that say what another rule says. */
    joined: number;
  };
};

// Pseudo-classes of other blockers, which a browser does not have.
const extended =
  /^(?:-abp-.*|has-text|contains|matches-css(?:-before|-after)?|matches-attr|matches-path|matches-media|matches-prop|min-text-length|others|upward|remove|remove-attr|remove-class|style|watch-attr|xpath|nth-ancestor|if|if-not)$/;
// Those of the browser that a hiding rule has a use for. A new one in a list is
// skipped and counted, until it is added here.
const known = new Set(
  "active any-link checked disabled empty enabled first-child first-of-type focus focus-visible focus-within has hover is last-child last-of-type link not nth-child nth-last-child nth-last-of-type nth-of-type only-child only-of-type root target visited where".split(
    " ",
  ),
);
const knownElements = new Set(["before", "after"]);
const identifier =
  /^(?:--|-?(?:[_a-z]|[^\x20-\x7e]|\\.))(?:[-_a-z0-9]|[^\x20-\x7e]|\\.)*$/i;

/**
 * Whether quotes and brackets close and nothing opens a block or a comment, so
 * the text cannot reach past the rule it is put in.
 */
function closed(selector: string): "closed" | "block" | "open" {
  const open: string[] = [];
  let quote = "";
  for (let at = 0; at < selector.length; at += 1) {
    const sign = selector.charAt(at);
    if (sign === "\\") {
      if (at === selector.length - 1) return "open";
      at += 1;
    } else if (sign === "\n" || sign === "\f") {
      return "open";
    } else if (quote) {
      if (sign === quote) quote = "";
    } else if (sign === '"' || sign === "'") {
      quote = sign;
    } else if (sign === "{" || sign === "}") {
      return "block";
    } else if (sign === "/" && selector.charAt(at + 1) === "*") {
      return "open";
    } else if (sign === "[" || sign === "(") {
      open.push(sign === "[" ? "]" : ")");
    } else if (sign === "]" || sign === ")") {
      if (open.pop() !== sign) return "open";
    }
  }
  return quote || open.length > 0 ? "open" : "closed";
}

// An attribute value without quotes must be a name.
const unquoted = /\[[^\]="']*=\s*([^\]"'\s][^\]\s]*)(?:\s+[is])?\s*\]/g;

const traversals = new Set(["child", "descendant", "adjacent", "sibling"]);

function problemIn(
  selectors: Selector[][],
  nested: "no" | "has" | "other",
): string | undefined {
  for (const selector of selectors) {
    const first = selector[0];
    const last = selector.at(-1);
    if (!first || !last || traversals.has(last.type)) return badSelector;
    // Only `:has` takes a selector that begins with `>`, `+` or `~`.
    if (traversals.has(first.type) && nested !== "has") return badSelector;
    for (const token of selector) {
      if (token.type === "parent" || token.type === "column-combinator") {
        return badSelector;
      }
      if (token.type === "tag" && !/^(?:[a-z][a-z0-9-]*)$/i.test(token.name)) {
        return badSelector;
      }
      if (token.type === "attribute") {
        if (token.action === "not") return badSelector;
        const { name, value } = token;
        if (name === "class" && value.startsWith(".")) return badSelector;
      }
      if (token.type === "pseudo-element" && !knownElements.has(token.name)) {
        return badSelector;
      }
      if (token.type !== "pseudo") continue;
      if (extended.test(token.name)) return extendedSyntax;
      if (!known.has(token.name)) return badSelector;
      if (!Array.isArray(token.data)) continue;
      // The browser takes no `:has` inside another.
      if (token.name === "has" && nested === "has") return badSelector;
      const found = problemIn(
        token.data,
        token.name === "has" || nested === "has" ? "has" : "other",
      );
      if (found) return found;
    }
  }
  return undefined;
}

/** Why a selector cannot be used, or undefined when it can. */
export function selectorProblem(selector: string): string | undefined {
  const state = closed(selector);
  if (state === "block") return stylingRule;
  if (state === "open") return badSelector;
  let parsed: Selector[][];
  try {
    parsed = parse(selector);
  } catch {
    // The syntax of another blocker may not even parse.
    return /:(?:-abp-|has-text\(|contains\(|matches-|xpath\()/.test(selector)
      ? extendedSyntax
      : badSelector;
  }
  const found = problemIn(parsed, "no");
  if (found) return found;
  for (const [, value] of selector.matchAll(unquoted)) {
    if (!identifier.test(value as string)) return badSelector;
  }
  return undefined;
}

// `domains##selector`, with the marks of the other kinds of rule between.
const line = /^([^"]*?)(#@?[?$%]?#)(.*)$/;

/** A domain of a list as a browser names the host, or `name.*`. */
function domain(written: string): string | undefined {
  const any = written.endsWith(".*");
  const name = any ? written.slice(0, -2) : written;
  if (!name || /[\s/\\?#@:*%]/.test(name) || !URL.canParse(`http://${name}`)) {
    return undefined;
  }
  const host = new URL(`http://${name}`).hostname.replace(/\.$/, "");
  return /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/.test(host)
    ? `${host}${any ? ".*" : ""}`
    : undefined;
}

function scopeOf(written: string, separator: string): Scope | undefined {
  const include = new Set<string>();
  const exclude = new Set<string>();
  for (const part of written.split(separator)) {
    const entry = part.trim();
    if (entry === "" || entry === "*") continue;
    const not = entry.startsWith("~");
    const name = domain((not ? entry.slice(1) : entry).toLowerCase());
    if (!name) return undefined;
    (not ? exclude : include).add(name);
  }
  return [[...include].sort(), [...exclude].sort()];
}

const hidingOptions: Record<string, ["generic" | "specific", ...string[]]> = {
  elemhide: ["generic", "specific"],
  ehide: ["generic", "specific"],
  document: ["generic", "specific"],
  generichide: ["generic"],
  ghide: ["generic"],
  specifichide: ["specific"],
  shide: ["specific"],
};

/**
 * What an exception of a list turns off on a page: undefined when it is not one
 * for that, and a type when it cannot be followed.
 */
export function pageException(
  rule: string,
): PageException | typeof badException | undefined {
  const text = rule.trim();
  const at = text.lastIndexOf("$");
  if (!text.startsWith("@@") || at < 0) return undefined;
  const options = text.slice(at + 1).split(",");
  if (!options.some((option) => option in hidingOptions)) return undefined;
  const turned = new Set<string>();
  let domains: Scope = [[], []];
  for (const option of options) {
    const kinds = hidingOptions[option];
    if (kinds) {
      for (const kind of kinds) turned.add(kind as string);
    } else if (option.startsWith("domain=")) {
      const scope = scopeOf(option.slice("domain=".length), "|");
      if (!scope) return badException;
      domains = scope;
    } else if (option !== "subdocument") {
      return badException;
    }
  }
  const filter = text.slice(2, at);
  const any = filter === "" || filter === "*";
  if (/^\/.*\/$/.test(filter) || (any && domains.flat().length === 0)) {
    return badException;
  }
  return {
    ...(!any && { filter }),
    domains,
    generic: turned.has("generic"),
    specific: turned.has("specific"),
  };
}

type Parsed = { rule: ListRule; selector: string; scope: Scope };

export function convertHiding(
  lines: ListRule[],
  pageExceptions: PageException[],
): Hiding {
  const skipped: Skipped[] = [];
  const rules: Parsed[] = [];
  const exceptions: Parsed[] = [];
  for (const rule of lines) {
    const skip = (type: string) => skipped.push({ ...rule, type });
    const [, domains = "", mark = "", rest = ""] =
      line.exec(rule.text.trim()) ?? [];
    const selector = rest.trim();
    if (mark !== "##" && mark !== "#@#") {
      skip(extendedSyntax);
      continue;
    }
    const problem = selectorProblem(selector);
    if (problem) {
      skip(problem);
      continue;
    }
    const scope = scopeOf(domains, ",");
    if (!scope) {
      skip(badDomain);
      continue;
    }
    (mark === "##" ? rules : exceptions).push({ rule, selector, scope });
  }

  const never = new Set<string>();
  const sometimes = new Map<string, Scope[]>();
  for (const { selector, scope } of exceptions) {
    if (scope.flat().length === 0) never.add(selector);
    else sometimes.set(selector, [...(sometimes.get(selector) ?? []), scope]);
  }

  const counts = {
    everywhere: 0,
    some: 0,
    exceptions: exceptions.length,
    joined: 0,
  };
  const said = new Set<string>();
  const sheet: string[] = [];
  const selectors: string[] = [];
  const places = new Map<string, number>();
  const data: HidingData = {
    selectors,
    rules: [],
    exceptions: [],
    pageExceptions,
  };
  for (const { rule, selector, scope } of rules) {
    if (never.has(selector)) {
      skipped.push({ ...rule, type: cancelledRule });
      continue;
    }
    const key = JSON.stringify([selector, scope]);
    if (said.has(key)) {
      counts.joined += 1;
      continue;
    }
    said.add(key);
    if (scope.flat().length === 0 && !sometimes.has(selector)) {
      counts.everywhere += 1;
      sheet.push(`${selector}${hidden}\n`);
      continue;
    }
    counts.some += 1;
    let place = places.get(selector);
    if (place === undefined) {
      place = selectors.push(selector) - 1;
      places.set(selector, place);
      for (const except of sometimes.get(selector) ?? []) {
        data.exceptions.push([place, ...except]);
      }
    }
    data.rules.push([place, ...scope]);
  }

  return { sheet: sheet.join(""), data, skipped, counts };
}
