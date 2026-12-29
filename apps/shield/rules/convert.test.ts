import { describe, expect, it } from "vitest";
import { report } from "./build.ts";
import { convertLists, elementHiding, notCountable } from "./convert.ts";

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

  it("leaves out a rule the icon would count and the popup would not", async () => {
    const result = await convertLists(
      list(
        "||a.example.com^",
        "||b.example.com^$csp=script-src 'self'",
        "@@||c.example.com^",
      ),
    );
    expect(result.rules.map((rule) => rule.action.type).sort()).toEqual([
      "allow",
      "block",
    ]);
    expect(result.skipped).toEqual([
      {
        list: "a",
        line: 2,
        text: "||b.example.com^$csp=script-src 'self'",
        type: notCountable,
      },
    ]);
    expect(result.counts).toMatchObject({ input: 3, skipped: 1 });
    expect(report([], result)).toContain(
      `Skipped as ${notCountable}\n  a:2  ||b.example.com^$csp=script-src 'self'\n`,
    );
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

  it.each([
    ["last", "||a.example.com^$document,popup", "main_frame"],
    ["first", "||a.example.com^$popup,document", "main_frame"],
    [
      "in the middle",
      "||a.example.com^$third-party,popup,document",
      "main_frame",
    ],
    ["with a frame", "/earn.php?z=$popup,subdocument", "sub_frame"],
    [
      "with a negated type too",
      "||a.example.com^$popup,document,~image",
      "main_frame",
    ],
  ])("keeps the request part, popup %s", async (_, line, type) => {
    const result = await convertLists(list(line));
    expect(result.rules.map((rule) => rule.condition.resourceTypes)).toEqual([
      [type],
    ]);
    expect(result.popupRules.map((rule) => rule.text)).toEqual([line]);
    expect(result.sources).toEqual([[{ list: "a", line: 1, text: line }]]);
    expect(result.counts).toEqual({
      input: 1,
      converted: 1,
      joined: 0,
      popupGuard: 0,
      skipped: 0,
    });
  });

  it("keeps a negated option that is not a type", async () => {
    const result = await convertLists(
      list("||a.example.com^$popup,document,~third-party,~image"),
    );
    expect(result.rules[0]?.condition).toMatchObject({
      domainType: "firstParty",
      resourceTypes: ["main_frame"],
    });
  });

  it("keeps the request part of an exception", async () => {
    const result = await convertLists(
      list("@@||a.example.com^$popup,document"),
    );
    expect(result.rules.map((rule) => rule.action.type)).toEqual([
      "allowAllRequests",
    ]);
    expect(result.popupRules).toHaveLength(1);
  });

  it.each([
    "||a.example.com^$popup",
    "||a.example.com^$popup,third-party",
    "||a.example.com^$popup,~image",
    "||a.example.com^$~third-party,popup",
    "@@||a.example.com^$popup,generichide",
  ])("makes no request rule of %s", async (line) => {
    const result = await convertLists(list("/x.js", line));
    expect(result.rules).toHaveLength(1);
    expect(result.popupRules).toHaveLength(1);
    expect(result.counts).toMatchObject({ popupGuard: 1, skipped: 0 });
  });

  it.each(["$all,popup", "$popup,all"])(
    "gives %s to the guard once",
    async (options) => {
      const result = await convertLists(list(`||a.example.com^${options}`));
      expect(result.popupRules).toHaveLength(1);
      expect(result.counts).toMatchObject({ converted: 1, popupGuard: 0 });
    },
  );

  it("counts the lines after a shortened one where they are", async () => {
    const result = await convertLists(
      list("||a.example.com^$popup,document", "/x.js", "/y.js"),
    );
    expect(result.sources.flat().map((rule) => rule.line)).toEqual([1, 2, 3]);
  });

  it("names a request part that is skipped, and still guards", async () => {
    const result = await convertLists(
      list("/x.js", "/a\\.example\\.com\\/.{100,}/$document,popup"),
    );
    expect(result.skipped.map((rule) => rule.type)).toEqual([
      "unsupported regular expression",
    ]);
    expect(result.popupRules).toHaveLength(1);
    expect(result.counts).toMatchObject({ popupGuard: 0, skipped: 1 });
  });

  it.each(["$popup", "$popup,document", "$all"])(
    "keeps a %s rule that $badfilter cancels from the guard",
    async (options) => {
      const rule = `||a.example.com^${options}`;
      const result = await convertLists(
        list("/x.js", rule, `${rule},badfilter`),
      );
      expect(result.popupRules).toEqual([]);
      expect(result.rules).toHaveLength(1);
      expect(result.skipped.map((skip) => skip.type)).toEqual([
        "cancelled by $badfilter",
        "$badfilter",
      ]);
      expect(result.counts).toMatchObject({ input: 3, popupGuard: 0 });
    },
  );

  it("cancels a pop-up rule of another list", async () => {
    const result = await convertLists([
      { id: "a", text: "/x.js\n||a.example.com^$popup" },
      { id: "b", text: "||a.example.com^$popup,badfilter" },
    ]);
    expect(result.popupRules).toEqual([]);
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
