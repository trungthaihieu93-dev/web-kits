// Builds the ruleset from the pinned lists, checks the budget and reports what
// was skipped. It fails when a list is missing or is not the pinned one.
//
//   node rules/build.ts [--lists <folder>] [--out <folder>]
//
// It writes into the folder `shield-rules` inside `--out`, and touches that
// folder only when it is empty or an earlier build made it.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  budgetProblems,
  maxRegexRules,
  maxStaticRules,
  regexRuleCount,
} from "./budget.ts";
import {
  type Conversion,
  convertLists,
  type List,
  notCountable,
} from "./convert.ts";

export type PinnedList = {
  id: string;
  name: string;
  file: string;
  source: string;
  version: string;
  date: string;
  license: string;
  attribution: string;
  sha256: string;
};

const app = resolve(import.meta.dirname, "..");

export function readLists(folder: string): {
  pinned: PinnedList[];
  lists: List[];
} {
  const { lists: pinned } = JSON.parse(
    readFileSync(join(folder, "lists.json"), "utf8"),
  ) as { lists: PinnedList[] };
  const lists = pinned.map((list) => {
    // A Windows checkout must give the same bytes as any other.
    const text = readFileSync(join(folder, list.file), "utf8").replace(
      /\r\n/g,
      "\n",
    );
    const sha256 = createHash("sha256").update(text).digest("hex");
    if (sha256 !== list.sha256) {
      throw new Error(
        `${list.file}: is not the pinned version; its sha256 is ${sha256}`,
      );
    }
    return { id: list.id, text };
  });
  return { pinned, lists };
}

export function skippedByType(conversion: Conversion): [string, number][] {
  const types = new Map<string, number>();
  for (const { type } of conversion.skipped) {
    types.set(type, (types.get(type) ?? 0) + 1);
  }
  return [...types].sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1));
}

export function report(pinned: PinnedList[], conversion: Conversion): string {
  const { counts, rules, popupRules, hiding } = conversion;
  const { pageExceptionRules, unfollowed } = conversion;
  const number = (value: number) => value.toLocaleString("en-US");
  const line = (value: number, label: string) =>
    `  ${number(value).padStart(7)}  ${label}`;
  return [
    "Lists",
    ...pinned.map(
      (list) =>
        `  ${list.name} ${list.version} (${list.date}), ${list.license}`,
    ),
    "",
    "Input rules",
    line(counts.input, "rules in the lists"),
    line(counts.converted, "converted to a rule of their own"),
    line(counts.joined, "joined with rules that differ only by host"),
    line(counts.popupGuard, "pop-up rules, for the pop-up guard only"),
    line(counts.hiding, "hiding rules and their exceptions, used"),
    line(counts.pageExceptions, "exceptions that only turn hiding off"),
    line(counts.skipped, "skipped"),
    "",
    "Skipped, by type",
    ...skippedByType(conversion).map(([type, count]) => line(count, type)),
    "",
    // Each of these costs some protection, so they are named here too.
    `Skipped as ${notCountable}`,
    ...conversion.skipped
      .filter((rule) => rule.type === notCountable)
      .map((rule) => `  ${rule.list}:${rule.line}  ${rule.text}`),
    "",
    "Hiding, of the rules used",
    line(hiding.counts.everywhere, "hide on every site"),
    line(hiding.counts.some, "hide on some sites only"),
    line(hiding.counts.exceptions, "are exceptions"),
    line(hiding.counts.joined, "say what another rule says"),
    line(
      pageExceptionRules.length,
      "exceptions that turn hiding off on a page, of which request rules are counted above",
    ),
    line(
      unfollowed.length,
      "request rules counted above whose exception for hiding is not followed",
    ),
    "",
    "Ruleset",
    line(rules.length, `static rules, at most ${number(maxStaticRules)}`),
    line(
      regexRuleCount(rules),
      `regular expression rules, at most ${number(maxRegexRules)}`,
    ),
    line(
      popupRules.length - counts.popupGuard,
      "rules counted above, also given to the pop-up guard",
    ),
    "",
  ].join("\n");
}

function notice(pinned: PinnedList[]): string {
  return [
    "The rules in this folder are generated from these filter lists.",
    "",
    ...pinned.flatMap((list) => [
      `${list.name}, version ${list.version} of ${list.date}`,
      `  Source: ${list.source}`,
      `  License: ${list.license}`,
      `  ${list.attribution}`,
      "",
    ]),
    "Converted with @adguard/dnr-converter (GPL-3.0-only, Adguard Software Ltd).",
    "Rules that differ only by host are joined. The hiding rules are written",
    "out as a style sheet and as data. The result is under GPL-3.0; its text is",
    "in LICENSE.",
    "",
  ].join("\n");
}

/** The folder of its own that a build writes into, inside `--out`. */
export const outputFolder = "shield-rules";
// Says that a build made the folder, and so may remove its own files there.
const marker = ".built-by-rules-build";

// What a build writes, and so what it may remove.
const outputs = [
  "ads.json",
  "sources.json",
  "popup-rules.json",
  "generic.css",
  "hiding.json",
  "skipped-rules.txt",
  "report.txt",
  "NOTICE.txt",
  "LICENSE",
] as const;

export async function build(lists: string, out: string): Promise<string[]> {
  const folder = join(out, outputFolder);
  if (
    existsSync(folder) &&
    readdirSync(folder).length > 0 &&
    !existsSync(join(folder, marker))
  ) {
    return [`${folder}: holds files that no build made; nothing was changed`];
  }
  // Nothing of an earlier build may pass for the result of this one.
  for (const name of outputs) rmSync(join(folder, name), { force: true });
  const read = readLists(lists);
  const conversion = await convertLists(read.lists);
  const text = report(read.pinned, conversion);
  console.log(text);
  const problems = budgetProblems(conversion.rules);
  if (problems.length > 0) {
    return problems.map((problem) => `Over budget: ${problem}`);
  }

  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, marker), "");
  const write = (name: (typeof outputs)[number], content: string) =>
    writeFileSync(join(folder, name), content);
  write("ads.json", `${JSON.stringify(conversion.rules)}\n`);
  write("sources.json", `${JSON.stringify(conversion.sources)}\n`);
  write("popup-rules.json", `${JSON.stringify(conversion.popupRules)}\n`);
  write("generic.css", conversion.hiding.sheet);
  write("hiding.json", `${JSON.stringify(conversion.hiding.data)}\n`);
  write(
    "skipped-rules.txt",
    conversion.skipped
      .map((rule) => `${rule.type}\t${rule.list}:${rule.line}\t${rule.text}\n`)
      .join(""),
  );
  write("report.txt", text);
  write("NOTICE.txt", notice(read.pinned));
  copyFileSync(join(app, "LICENSE"), join(folder, "LICENSE"));
  return [];
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { lists: { type: "string" }, out: { type: "string" } },
  });
  const problems = await build(
    resolve(values.lists ?? join(app, "lists")),
    resolve(values.out ?? join(app, ".output")),
  );
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
}
