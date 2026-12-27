import { describe, expect, it } from "vitest";
import { convertLists, elementHiding } from "./convert.ts";

const list = (...lines: string[]) => [{ id: "a", text: lines.join("\n") }];
const skippedTypes = async (...lines: string[]) =>
  (await convertLists(list(...lines))).skipped.map((rule) => rule.type);

describe("the conversion", () => {
  it("accounts for every rule, and not for comments", async () => {
    const result = await convertLists(
      list(
        "[Adblock Plus 2.0]",
        "! a comment about ##.ad",
        "",
        "||a.example.com^",
        "||b.example.com^",
        "/banner.js",
        "||c.example.com^$popup",
        "example.com##.ad",
        "##.banner",
      ),
    );
    expect(result.counts).toEqual({
      input: 6,
      converted: 1,
      joined: 2,
      popupGuard: 1,
      skipped: 2,
    });
    expect(result.skipped).toEqual([
      { list: "a", line: 8, text: "example.com##.ad", type: elementHiding },
      { list: "a", line: 9, text: "##.banner", type: elementHiding },
    ]);
  });

  it("names the list lines of each rule, across lists", async () => {
    const result = await convertLists([
      { id: "a", text: "||a.example.com^\r\n" },
      { id: "b", text: "! b\r\n||b.example.com^" },
    ]);
    expect(result.rules).toHaveLength(1);
    expect(result.sources).toEqual([
      [
        { list: "a", line: 1, text: "||a.example.com^" },
        { list: "b", line: 2, text: "||b.example.com^" },
      ],
    ]);
  });

  it("keeps a pop-up rule and its exception for the guard", async () => {
    const result = await convertLists(
      list("/x.js", "||a.example.com^$popup", "@@||b.example.com^$popup"),
    );
    expect(result.popupRules.map((rule) => rule.text)).toEqual([
      "||a.example.com^$popup",
      "@@||b.example.com^$popup",
    ]);
    expect(result.rules).toHaveLength(1);
  });

  it("also gives a rule for all requests to the guard", async () => {
    const result = await convertLists(list("||a.example.com^$all"));
    expect(result.popupRules).toHaveLength(1);
    expect(result.counts).toMatchObject({ converted: 1, popupGuard: 0 });
  });

  it.each([
    [
      "a regular expression RE2 cannot compile small enough",
      "/a\\.example\\.com\\/.{100,}/",
      "unsupported regular expression",
    ],
    [
      "a redirect to a file the extension does not hold",
      "||a.example.com^$rewrite=abp-resource:blank-js,domain=example.org",
      "redirect to a bundled file",
    ],
    [
      "an exception for hiding",
      "@@||a.example.com^$generichide",
      "exception for element hiding",
    ],
    [
      "a modifier the converter does not know",
      "||a.example.com^$csp=x,badfilter",
      "$badfilter",
    ],
  ])("skips %s and says so", async (_, rule, type) => {
    expect(await skippedTypes("/x.js", rule)).toEqual([type]);
  });

  it("converts a regular expression RE2 takes", async () => {
    const result = await convertLists(list("/banner[0-9]+\\.js/"));
    expect(result.rules[0]?.condition.regexFilter).toBe("banner[0-9]+\\.js");
  });

  it("counts a rule that $badfilter cancels", async () => {
    const result = await convertLists(
      list("||a.example.com^", "||a.example.com^$badfilter", "/x.js"),
    );
    expect(result.counts.input).toBe(3);
    expect(result.skipped.map((rule) => rule.type).sort()).toEqual([
      "$badfilter",
      "cancelled by $badfilter",
    ]);
  });

  it.each([
    ["no list", []],
    ["an empty list", [{ id: "a", text: "" }]],
    ["a list of comments", [{ id: "a", text: "! only\n[Adblock]" }]],
    [
      "an empty list after a full one",
      [
        { id: "a", text: "/x.js" },
        { id: "b", text: "" },
      ],
    ],
  ])("fails on %s", async (_, lists) => {
    await expect(convertLists(lists)).rejects.toThrow(/no (list|rule)/);
  });

  it("puts back what was in place of the browser", async () => {
    await convertLists(list("/x.js"));
    expect("chrome" in globalThis).toBe(false);
  });
});
