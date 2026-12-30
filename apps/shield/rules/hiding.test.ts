import { describe, expect, it } from "vitest";
import { report } from "./build.ts";
import { type Conversion, convertLists } from "./convert.ts";
import {
  badDomain,
  badException,
  badSelector,
  cancelledRule,
  extendedSyntax,
  selectorProblem,
  stylingRule,
} from "./hiding.ts";

const convert = (...lines: string[]) =>
  convertLists([{ id: "a", text: ["/x.js", ...lines].join("\n") }]);
const rule = (selector: string) => `${selector}{display:none!important}\n`;

/** Every line of the lists ends up in one place. */
function accounted({ counts, hiding }: Conversion): void {
  const { input, converted, joined, popupGuard, pageExceptions } = counts;
  expect(
    converted +
      joined +
      popupGuard +
      pageExceptions +
      counts.hiding +
      counts.skipped,
  ).toBe(input);
  const { everywhere, some, exceptions } = hiding.counts;
  expect(everywhere + some + exceptions + hiding.counts.joined).toBe(
    counts.hiding,
  );
}

describe("the hiding rules", () => {
  it("puts what holds on every site in the sheet, a rule for each selector", async () => {
    const result = await convert("##.ad", "###banner", "example.com##.own");
    expect(result.hiding.sheet).toBe(rule(".ad") + rule("#banner"));
    expect(result.hiding.data.selectors).toEqual([".own"]);
    expect(result.hiding.data.rules).toEqual([[0, ["example.com"], []]]);
    accounted(result);
  });

  it("keeps out of the sheet what does not hold everywhere", async () => {
    const result = await convert(
      "~a.example.com##.ad",
      "##.banner",
      "b.example.com#@#.banner",
    );
    expect(result.hiding.sheet).toBe("");
    expect(result.hiding.data).toMatchObject({
      selectors: [".ad", ".banner"],
      rules: [
        [0, [], ["a.example.com"]],
        [1, [], []],
      ],
      exceptions: [[1, ["b.example.com"], []]],
    });
    accounted(result);
  });

  it("drops a rule that an exception without a domain cancels", async () => {
    const result = await convert("##.ad", "a.example##.ad", "#@#.ad");
    expect(result.hiding.sheet).toBe("");
    expect(result.hiding.data.rules).toEqual([]);
    expect(result.skipped.map((skipped) => skipped.type)).toEqual([
      cancelledRule,
      cancelledRule,
    ]);
    accounted(result);
  });

  it("counts a rule that says what another says, across lists", async () => {
    const result = await convertLists([
      { id: "a", text: "##.ad\nb.example,a.example##.own" },
      { id: "b", text: "##.ad\na.example,b.example##.own" },
    ]);
    expect(result.hiding.sheet).toBe(rule(".ad"));
    expect(result.hiding.counts).toEqual({
      everywhere: 1,
      some: 1,
      exceptions: 0,
      joined: 2,
    });
    accounted(result);
  });

  it("names a host as the browser does", async () => {
    const result = await convert("Thử.Example,~Tin.thử.example,shop.*##.ad");
    expect(result.hiding.data.rules).toEqual([
      [0, ["shop.*", "xn--th-yct.example"], ["tin.xn--th-yct.example"]],
    ]);
  });

  it.each([
    ["a procedural rule", "a.example#?#.ad:has-text(Ad)", extendedSyntax],
    ["a style injection", "a.example#$#.ad { height: 0 }", extendedSyntax],
    [
      "another blocker's pseudo-class",
      "a.example##:-abp-has(.ad)",
      extendedSyntax,
    ],
    ["a rule that sets a style", "a.example##.ad {top:0}", stylingRule],
    ["a selector that does not end", 'a.example##.ad[x="1]', badSelector],
    ["a domain with a path", "a.example/page##.ad", badDomain],
    ["a domain with a wildcard inside", "a*.example##.ad", badDomain],
    [
      "only excluded domains that are not names",
      "~a.example/x##.ad",
      badDomain,
    ],
  ])("skips %s and counts it", async (_name, line, type) => {
    const result = await convert(line, "##.kept");
    expect(result.skipped.map((skipped) => skipped.type)).toEqual([type]);
    // Nothing of a skipped rule reaches the output, and the rest stays.
    expect(result.hiding.sheet).toBe(rule(".kept"));
    expect(result.hiding.data.rules).toEqual([]);
    expect(report([], result)).toContain(`1  ${type}`);
    accounted(result);
  });
});

describe("a selector", () => {
  it.each([
    ".ad",
    "#ad > .box + span ~ a",
    'a[href^="//ads."]',
    'a[data-x="{}"]',
    "[id*=banner i]",
    "div:has(> a[href*='/ad']):not(.kept)",
    "div:not(:has(.a)) li:nth-child(2n+1)",
    ".dark\\:ad",
    "ins.ad::before",
    ".a, .b",
  ])("can be %s", (selector) => {
    expect(selectorProblem(selector)).toBeUndefined();
  });

  // Each of these would take rules after it along, or is dropped by a browser.
  it.each([
    ['.ad[x="1]', badSelector],
    ['.ad[x=a"b]', badSelector],
    [".ad:not(.a", badSelector],
    [".ad)", badSelector],
    [".ad /* note", badSelector],
    [".ad\\", badSelector],
    ["a[href=//ads]", badSelector],
    ["a..ad", badSelector],
    ["div >", badSelector],
    ["> div", badSelector],
    ["a < b", badSelector],
    ["a[x!=y]", badSelector],
    ["@media", badSelector],
    ["a:nowhere", badSelector],
    ["a::part(x)", badSelector],
    ["a:has(b:has(c))", badSelector],
    ["a:not(:has(b:has(c)))", badSelector],
    ["a:has(b:not(:has(c)))", badSelector],
    ["a:not(b:matches-css(x:1))", extendedSyntax],
    [".ad:style(height:0)", extendedSyntax],
    // An unfinished comment where the parser keeps the text as it is.
    [".ad:nth-child(2/*)", badSelector],
    ["body } html { display:none", stylingRule],
  ])("cannot be %s", (selector, type) => {
    expect(selectorProblem(selector)).toBe(type);
  });
});

describe("an exception that turns hiding off", () => {
  it.each([
    ["generichide", true, false],
    ["ghide", true, false],
    ["specifichide", false, true],
    ["shide", false, true],
    ["elemhide", true, true],
    ["ehide", true, true],
  ])("$%s", async (option, generic, specific) => {
    const result = await convert(`@@||a.example^$${option}`);
    expect(result.hiding.data.pageExceptions).toEqual([
      { filter: "||a.example^", domains: [[], []], generic, specific },
    ]);
    expect(result.counts).toMatchObject({ pageExceptions: 1, skipped: 0 });
    accounted(result);
  });

  it("is also a request rule with $document, and counted once", async () => {
    const result = await convert("@@||a.example^$document");
    expect(result.hiding.data.pageExceptions).toHaveLength(1);
    expect(result.rules.map((r) => r.action.type)).toContain(
      "allowAllRequests",
    );
    expect(result.counts).toMatchObject({ converted: 2, pageExceptions: 0 });
    expect(result.pageExceptionRules).toHaveLength(1);
    accounted(result);
  });

  it("can name domains and no address", async () => {
    const result = await convert(
      "@@$generichide,domain=b.example|~x.b.example",
    );
    expect(result.hiding.data.pageExceptions).toEqual([
      {
        domains: [["b.example"], ["x.b.example"]],
        generic: true,
        specific: false,
      },
    ]);
  });

  it("is named when it cannot be followed and its line is a request rule", async () => {
    const line = "@@||a.example^$generichide,third-party";
    const result = await convert(line);
    expect(result.hiding.data.pageExceptions).toEqual([]);
    expect(result.unfollowed.map((r) => r.text)).toEqual([line]);
    expect(report([], result)).toContain(
      "1  request rules counted above whose exception for hiding is not followed",
    );
    accounted(result);
  });

  it.each([
    "@@||a.example^$elemhide,domain=a.example/x",
    "@@$generichide",
    "@@*$generichide",
    "@@/banner[0-9]/$generichide",
  ])("is skipped and counted when it cannot be followed: %s", async (line) => {
    const result = await convert(line);
    expect(result.hiding.data.pageExceptions).toEqual([]);
    expect(result.skipped.map((skipped) => skipped.type)).toEqual([
      badException,
    ]);
    accounted(result);
  });

  it("is not followed once $badfilter cancels it", async () => {
    const result = await convert(
      "@@||a.example^$generichide",
      "@@||a.example^$generichide,badfilter",
    );
    expect(result.hiding.data.pageExceptions).toEqual([]);
    accounted(result);
  });
});
