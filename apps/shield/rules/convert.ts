// Turns filter lists into one declarativeNetRequest ruleset and accounts for
// every rule of the lists: converted, joined, kept for the pop-up guard, or
// skipped with a type.
import {
  type DeclarativeRule,
  Filter,
  FilterConverter,
  Rule,
} from "@adguard/dnr-converter";
import { RE2 } from "@adguard/re2-wasm";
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
  skipped: Skipped[];
  counts: {
    input: number;
    converted: number;
    joined: number;
    popupGuard: number;
    skipped: number;
  };
};

export const elementHiding = "element hiding";

const hidingRule = /#[@?$%]*#/;
const comment = /^(?:!|\[|# |#$)/;
const popupOption = /[$,]popup(?:,|$)/;
// Blocks every request type, the opening of a window among them.
const allOption = /[$,]all(?:,|$)/;
const hidingException =
  /[$,](?:elemhide|ehide|generichide|ghide|specifichide|shide)(?:,|$)/;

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

/** Why a network rule gave neither a ruleset rule nor an error. */
function silentType(
  list: number,
  offset: number,
  text: string,
  badFilters: Rule[],
): string | undefined {
  if (hidingException.test(text)) return "exception for element hiding";
  if (/[$,]badfilter(?:,|$)/.test(text)) return "$badfilter";
  if (badFilters.length === 0) return undefined;
  const parsed = [Rule.createFromText(list, offset, text)].flat();
  const cancelled = parsed.some(
    (rule) => rule && badFilters.some((bad) => bad.negatesBadfilter(rule)),
  );
  return cancelled ? "cancelled by $badfilter" : undefined;
}

export async function convertLists(lists: List[]): Promise<Conversion> {
  if (lists.length === 0) throw new Error("There is no list to convert.");
  const texts = lists.map((list) => list.text.replace(/\r\n?/g, "\n"));

  // The converter names a line by its list and its character offset.
  const network = new Map<string, ListRule>();
  const skipped: Skipped[] = [];
  let input = 0;
  texts.forEach((text, at) => {
    const list = lists[at]?.id ?? "";
    let offset = 0;
    let rules = 0;
    text.split("\n").forEach((line, index) => {
      const rule = { list, line: index + 1, text: line };
      const start = offset;
      offset += line.length + 1;
      const trimmed = line.trim();
      if (trimmed === "" || comment.test(trimmed)) return;
      if (hidingRule.test(trimmed)) {
        skipped.push({ ...rule, type: elementHiding });
      } else {
        network.set(`${at + 1}:${start}`, rule);
      }
      rules += 1;
    });
    if (rules === 0) throw new Error(`The list ${list} holds no rule.`);
    input += rules;
  });

  const [result] = await withRegexCheck(() =>
    new FilterConverter().convert(
      texts.map((text, at) => new Filter(at + 1, text)),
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
    const rule = network.get(at);
    if (!rule) throw new Error(`The converter named an unknown line: ${at}`);
    return rule;
  };

  const converted: SourcedRule[] = [];
  const used = new Set<string>();
  for (const rule of await ruleset.getDeclarativeRules()) {
    const sources = (await ruleset.getSourceRuleIndexes(rule.id)).map(
      ({ filterId, sourceRuleIndex }) => key(filterId, sourceRuleIndex),
    );
    if (sources.length === 0) {
      throw new Error(
        `A converted rule has no source: ${JSON.stringify(rule)}`,
      );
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
  let popupGuard = 0;
  const badFilters = ruleset.getBadFilterRules();
  for (const [at, rule] of network) {
    const [list = 0, offset = 0] = at.split(":").map(Number);
    if (popupOption.test(rule.text)) {
      if (used.has(at)) {
        throw new Error(`A pop-up rule became a request rule: ${rule.text}`);
      }
      popupRules.push(rule);
      popupGuard += 1;
      continue;
    }
    if (allOption.test(rule.text)) popupRules.push(rule);
    if (used.has(at)) continue;
    const type =
      refused.get(at) ?? silentType(list, offset, rule.text, badFilters);
    if (!type) {
      throw new Error(`${rule.list}:${rule.line} is unaccounted: ${rule.text}`);
    }
    skipped.push({ ...rule, type });
  }
  // A line the converter reports but that is not a rule here would be lost.
  for (const at of refused.keys()) lineOf(at);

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
    skipped,
    counts: {
      input,
      converted: alone,
      joined,
      popupGuard,
      skipped: skipped.length,
    },
  };
}
