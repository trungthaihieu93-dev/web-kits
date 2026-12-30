// Turns filter lists into one declarativeNetRequest ruleset and accounts for
// every rule of the lists: converted, joined, kept for the pop-up guard, used
// to hide ad boxes, or skipped with a type.
import {
  type DeclarativeRule,
  Filter,
  FilterConverter,
  Rule,
} from "@adguard/dnr-converter";
import { RE2 } from "@adguard/re2-wasm";
import type { PageException } from "../extension/hide-match.ts";
import {
  badException,
  convertHiding,
  type Hiding,
  pageException,
} from "./hiding.ts";
import { joinByHost, type SourcedRule } from "./join.ts";

export type List = { id: string; text: string };

/** One rule of a list, where it is in that list. */
export type ListRule = { list: string; line: number; text: string };

export type Skipped = ListRule & { type: string };

export type Conversion = {
  rules: DeclarativeRule[];
  /** For each entry of `rules`, the list lines it was made from. */
  sources: ListRule[][];
  popupRules: ListRule[];
  hiding: Hiding;
  /** Exceptions that turn hiding off, also those that are request rules. */
  pageExceptionRules: ListRule[];
  /** Request rules whose part about hiding cannot be followed. */
  unfollowed: ListRule[];
  skipped: Skipped[];
  counts: {
    input: number;
    converted: number;
    joined: number;
    popupGuard: number;
    /** Hiding rules and their exceptions that are used. */
    hiding: number;
    /** Exceptions that only turn hiding off. */
    pageExceptions: number;
    skipped: number;
  };
};

export const notCountable = "action the icon would count as a blocked ad";

// The browser counts on the icon every match but an exception, and the popup
// counts blocks. A rule of any other action would make the two differ.
const countable = new Set(["block", "allow", "allowAllRequests"]);

const hidingRule = /#[@?$%]*#/;
const comment = /^(?:!|\[|# |#$)/;
const popupOption = /[$,]popup(?:,|$)/;
// Blocks every request type, the opening of a window among them.
const allOption = /[$,]all(?:,|$)/;
const hidingException =
  /[$,](?:elemhide|ehide|generichide|ghide|specifichide|shide)(?:,|$)/;
const badFilterOption = /[$,]badfilter(?:,|$)/;

// Chrome takes a regular expression only if RE2 compiles it into 2 KB. The
// converter asks the browser, so outside one the same question goes to RE2,
// with the limit the converter's own command line tool uses.
const regexMemory = 1979;

function isRegexSupported(
  { regex }: { regex: string },
  answer: (result: { isSupported: boolean; reason?: string }) => void,
): void {
  try {
    new RE2(regex, "u", regexMemory).delete();
    answer({ isSupported: true });
  } catch (error) {
    answer({ isSupported: false, reason: String(error) });
  }
}

async function withRegexCheck<T>(run: () => Promise<T>): Promise<T> {
  const host = globalThis as { chrome?: unknown };
  const before = Object.getOwnPropertyDescriptor(host, "chrome");
  host.chrome = {
    runtime: {},
    declarativeNetRequest: { isRegexSupported },
  };
  try {
    return await run();
  } finally {
    if (before) Object.defineProperty(host, "chrome", before);
    else Reflect.deleteProperty(host, "chrome");
  }
}

type RuleError = Error & {
  rule?: { filterListId: number; index: number };
};

/** A name for why the converter refused a rule, without the rule in it. */
function errorType(error: RuleError): string {
  if (error.name === "UnsupportedRegexpError") {
    return "unsupported regular expression";
  }
  const cause = error.cause instanceof Error ? error.cause.message : "";
  if (cause.includes("web accessible resources")) {
    return "redirect to a bundled file";
  }
  const reason = (cause || error.message)
    .replace(/"[^"]*"/g, "")
    .replace(/\(index[^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${error.name}: ${reason}`;
}

const parse = (list: number, offset: number, text: string): Rule[] =>
  [Rule.createFromText(list, offset, text)].flat();

/** Whether a `$badfilter` rule of the lists takes this rule out. */
function isCancelled(text: string, badFilters: Rule[]): boolean {
  if (badFilters.length === 0 || badFilterOption.test(text)) return false;
  return parse(0, 0, text).some((rule) =>
    badFilters.some((bad) => bad.negatesBadfilter(rule)),
  );
}

/**
 * The request rule inside a pop-up rule that also names request types, such as
 * `$document,popup`: the line without `popup`. A pop-up rule with no other
 * type has none, and without `popup` it would block far more than it says.
 */
function requestPart(text: string): string | undefined {
  if (hidingException.test(text)) return undefined;
  const without = text.replace(
    /([$,])popup(,|$)/,
    (_, before: string, after: string) => {
      if (after === "") return "";
      return before;
    },
  );
  const named = parse(0, 0, without).some(
    (rule) => rule.permittedResourceTypes.length > 0,
  );
  return named ? withoutNegatedTypes(without) : undefined;
}

/**
 * Beside a named type a negated one changes nothing. The converter would read
 * only the negated one, and block every other type.
 */
function withoutNegatedTypes(text: string): string {
  const at = text.lastIndexOf("$");
  const options = text
    .slice(at + 1)
    .split(",")
    .filter(
      (option) =>
        !option.startsWith("~") ||
        parse(0, 0, `||example.com^$${option}`).every(
          (rule) => rule.restrictedResourceTypes.length === 0,
        ),
    );
  return `${text.slice(0, at)}$${options.join()}`;
}

/** Why a network rule gave neither a ruleset rule nor an error. */
function silentType(text: string, badFilters: Rule[]): string | undefined {
  if (badFilterOption.test(text)) return "$badfilter";
  return isCancelled(text, badFilters) ? "cancelled by $badfilter" : undefined;
}

type NetworkRule = {
  rule: ListRule;
  /** The line the converter gets: the list's own, or its request part. */
  given: string;
};

export async function convertLists(lists: List[]): Promise<Conversion> {
  if (lists.length === 0) throw new Error("There is no list to convert.");
  const texts = lists.map((list) => list.text.replace(/\r\n?/g, "\n"));
  const badFilters = texts.flatMap((text, at) =>
    text
      .split("\n")
      .filter((line) => badFilterOption.test(line) && !comment.test(line))
      .filter((line) => !hidingRule.test(line))
      .flatMap((line) => parse(at + 1, 0, line.trim())),
  );

  // The converter names a line by its list and its character offset in the
  // text it gets.
  const network = new Map<string, NetworkRule>();
  const hidingLines: ListRule[] = [];
  const skipped: Skipped[] = [];
  let input = 0;
  const given = texts.map((text, at) => {
    const list = lists[at]?.id ?? "";
    let offset = 0;
    let rules = 0;
    const lines = text.split("\n").map((line, index) => {
      const rule = { list, line: index + 1, text: line };
      const trimmed = line.trim();
      const isRule = trimmed !== "" && !comment.test(trimmed);
      const hiding = isRule && hidingRule.test(trimmed);
      let sent = line;
      if (isRule && !hiding) {
        if (popupOption.test(trimmed) && !isCancelled(trimmed, badFilters)) {
          if (!badFilterOption.test(trimmed)) {
            sent = requestPart(trimmed) ?? line;
          }
        }
        network.set(`${at + 1}:${offset}`, { rule, given: sent });
      }
      // Not for the converter, which gives up on the whole text at a hiding
      // rule it cannot read.
      if (hiding) {
        hidingLines.push(rule);
        sent = "";
      }
      if (isRule) rules += 1;
      offset += sent.length + 1;
      return sent;
    });
    if (rules === 0) throw new Error(`The list ${list} holds no rule.`);
    input += rules;
    return lines.join("\n");
  });

  const [result] = await withRegexCheck(() =>
    new FilterConverter().convert(
      given.map((text, at) => new Filter(at + 1, text)),
      { combine: true, withSourceMap: true },
    ),
  );
  if (!result) throw new Error("The converter gave no result.");
  const { ruleset, errors, limitations } = result;
  if (limitations.length > 0) {
    throw new Error(`The converter cut rules: ${limitations[0]?.message}`);
  }

  const key = (list: number, offset: number) => `${list}:${offset}`;
  const lineOf = (at: string): ListRule => {
    const rule = network.get(at)?.rule;
    if (!rule) throw new Error(`The converter named an unknown line: ${at}`);
    return rule;
  };

  const converted: SourcedRule[] = [];
  const used = new Set<string>();
  const leftOut = new Set<string>();
  for (const rule of await ruleset.getDeclarativeRules()) {
    const sources = (await ruleset.getSourceRuleIndexes(rule.id)).map(
      ({ filterId, sourceRuleIndex }) => key(filterId, sourceRuleIndex),
    );
    if (sources.length === 0) {
      throw new Error(
        `A converted rule has no source: ${JSON.stringify(rule)}`,
      );
    }
    if (!countable.has(rule.action.type)) {
      for (const source of sources) leftOut.add(source);
      continue;
    }
    for (const source of sources) used.add(source);
    converted.push({ rule, sources });
  }

  const refused = new Map<string, string>();
  for (const error of errors as RuleError[]) {
    if (!error.rule) throw error;
    refused.set(
      key(error.rule.filterListId, error.rule.index),
      errorType(error),
    );
  }

  const popupRules: ListRule[] = [];
  const pageExceptions: PageException[] = [];
  const pageExceptionRules: ListRule[] = [];
  const unfollowed: ListRule[] = [];
  let pageExceptionsOnly = 0;
  let popupGuard = 0;
  for (const [at, { rule, given }] of network) {
    const popup = popupOption.test(rule.text);
    const isBadFilter = badFilterOption.test(rule.text);
    const cancelled = isCancelled(rule.text.trim(), badFilters);
    const guarded =
      !isBadFilter && !cancelled && (popup || allOption.test(rule.text.trim()));
    if (guarded) popupRules.push(rule);
    const off = isBadFilter || cancelled ? undefined : pageException(rule.text);
    if (off && off !== badException) {
      pageExceptions.push(off);
      pageExceptionRules.push(rule);
    }
    // Counted once: as a request rule, where there is one.
    if (used.has(at)) {
      if (off === badException) unfollowed.push(rule);
      if (popup && given === rule.text) {
        throw new Error(`A pop-up rule became a request rule: ${rule.text}`);
      }
      continue;
    }
    if (popup && guarded && given === rule.text) {
      popupGuard += 1;
      continue;
    }
    const refusal = leftOut.has(at) ? notCountable : refused.get(at);
    if (off && off !== badException && !refusal) {
      pageExceptionsOnly += 1;
      continue;
    }
    const type = cancelled
      ? "cancelled by $badfilter"
      : (refusal ??
        (off === badException ? off : silentType(given.trim(), badFilters)));
    if (!type) {
      throw new Error(`${rule.list}:${rule.line} is unaccounted: ${rule.text}`);
    }
    skipped.push({ ...rule, type });
  }
  // A line the converter reports but that is not a rule here would be lost.
  for (const at of refused.keys()) lineOf(at);

  const hiding = convertHiding(hidingLines, pageExceptions);
  skipped.push(...hiding.skipped);

  const shared = joinByHost(converted);
  let alone = 0;
  let joined = 0;
  const counted = new Set<string>();
  const sources = shared.map((entry) => {
    for (const source of entry.sources) {
      if (counted.has(source)) continue;
      counted.add(source);
      if (entry.sources.length === 1) alone += 1;
      else joined += 1;
    }
    return entry.sources.map(lineOf);
  });

  return {
    rules: shared.map((entry) => entry.rule),
    sources,
    popupRules,
    hiding,
    pageExceptionRules,
    unfollowed,
    skipped,
    counts: {
      input,
      converted: alone,
      joined,
      popupGuard,
      hiding: hidingLines.length - hiding.skipped.length,
      pageExceptions: pageExceptionsOnly,
      skipped: skipped.length,
    },
  };
}
