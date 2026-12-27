/** What a browser answered about the ruleset. */
export type LoadResult = {
  warnings: string[];
  enabledRulesets: string[];
  /** Rules of the file, and how many of them the browser holds. */
  inFile: number;
  loaded: number;
  /** Why the browser refused the same rules added at run time, if it did. */
  refused: string | null;
  samples: Sample[];
};

export type Sample = {
  kind: string;
  url: string;
  /** Whether the request has to reach the server. */
  arrives: boolean;
  arrived: boolean;
};

/** Each kind of rule that has to be seen matching a real request. */
export const sampleKinds = (lists: string[]): string[] => [
  ...lists.map((list) => `block, joined, host from ${list}`),
  "exception, joined",
  "regular expression",
];

export function loadProblems(result: LoadResult, lists: string[]): string[] {
  const { warnings, enabledRulesets, inFile, loaded, refused, samples } =
    result;
  const problems = warnings.map((warning) => `warning: ${warning}`);
  if (!enabledRulesets.includes("ads")) {
    problems.push('the ruleset "ads" is not enabled');
  }
  if (inFile === 0) problems.push("the ruleset is empty");
  if (loaded !== inFile) {
    problems.push(`the browser holds ${loaded} of ${inFile} rules`);
  }
  if (refused !== null) problems.push(`a rule is refused: ${refused}`);
  for (const kind of sampleKinds(lists)) {
    if (!samples.some((sample) => sample.kind === kind)) {
      problems.push(`no sample of: ${kind}`);
    }
  }
  for (const { kind, url, arrives, arrived } of samples) {
    if (arrives !== arrived) {
      const what = arrived ? "was not blocked" : "was blocked";
      problems.push(`${kind}: ${url} ${what}`);
    }
  }
  return problems;
}
