import { describe, expect, it } from "vitest";
import { type LoadResult, loadProblems, sampleKinds } from "./load-verdict.ts";

const lists = ["a", "b"];
const good: LoadResult = {
  warnings: [],
  enabledRulesets: ["ads"],
  inFile: 3,
  loaded: 3,
  refused: null,
  samples: sampleKinds(lists).map((kind) => ({
    kind,
    url: "http://example.com/",
    arrives: false,
    arrived: false,
  })),
};

describe("the verdict on a load", () => {
  it("passes when everything was seen", () => {
    expect(loadProblems(good, lists)).toEqual([]);
  });

  it.each<[string, Partial<LoadResult>, string]>([
    ["a warning", { warnings: ["Rule 2 is invalid"] }, "Rule 2 is invalid"],
    ["a ruleset that is off", { enabledRulesets: [] }, "is not enabled"],
    ["an empty ruleset", { inFile: 0, loaded: 0 }, "is empty"],
    ["a rule the browser dropped", { loaded: 2 }, "holds 2 of 3"],
    ["a refused rule", { refused: "bad regex" }, "bad regex"],
  ])("fails on %s", (_, change, message) => {
    expect(loadProblems({ ...good, ...change }, lists)).toEqual([
      expect.stringContaining(message),
    ]);
  });

  it.each(sampleKinds(lists))("fails without a sample of %s", (kind) => {
    const samples = good.samples.filter((sample) => sample.kind !== kind);
    expect(loadProblems({ ...good, samples }, lists)).toEqual([
      `no sample of: ${kind}`,
    ]);
  });

  it.each([
    [false, "was not blocked"],
    [true, "was blocked"],
  ])("fails when a request that should arrive: %s", (arrives, message) => {
    const [first, ...rest] = good.samples;
    const samples = [
      ...rest,
      {
        ...(first as LoadResult["samples"][number]),
        arrives,
        arrived: !arrives,
      },
    ];
    expect(loadProblems({ ...good, samples }, lists)).toEqual([
      expect.stringContaining(message),
    ]);
  });
});
