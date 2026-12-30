import { describe, expect, it } from "vitest";
import { convertLists } from "../rules/convert.ts";
import { filterPattern, matcher, names } from "./hide-match.ts";

/** What a document gets from these list lines, as selectors. */
async function got(
  lines: string[],
  address: string,
  page: string = address,
): Promise<{ sheet: boolean; own: string[] }> {
  const { hiding } = await convertLists([
    { id: "a", text: ["/x.js", ...lines].join("\n") },
  ]);
  const { generic, css } = matcher(hiding.data)(new URL(address).hostname, [
    address,
    page,
  ]);
  return {
    sheet: generic,
    own: [...css.matchAll(/^(.*)\{display:none!important\}$/gm)].map(
      (found) => found[1] as string,
    ),
  };
}
const own = async (lines: string[], host: string) =>
  (await got(lines, `https://${host}/`)).own;

it("lists the names of a host, the most specific first", () => {
  expect(names("a.shop.co.uk")).toEqual([
    "a.shop.co.uk",
    "a.shop.*",
    "shop.co.uk",
    "shop.*",
    "co.uk",
    "uk",
  ]);
  expect(names("localhost")).toEqual(["localhost"]);
});

describe("a rule for some sites", () => {
  it.each([
    ["its domain", "example.com##.ad", "example.com", true],
    ["a subdomain", "example.com##.ad", "a.b.example.com", true],
    [
      "a name that only ends alike",
      "example.com##.ad",
      "badexample.com",
      false,
    ],
    ["another domain", "example.com##.ad", "example.org", false],
    ["a two-part suffix", "tin.com.vn##.ad", "moi.tin.com.vn", true],
    ["its neighbour there", "tin.com.vn##.ad", "khac.com.vn", false],
    ["an excluded subdomain", "a.test,~b.a.test##.ad", "b.a.test", false],
    ["under the excluded one", "a.test,~b.a.test##.ad", "c.b.a.test", false],
    ["its sibling", "a.test,~b.a.test##.ad", "c.a.test", true],
    ["included again", "~a.test,b.a.test##.ad", "b.a.test", true],
    ["any suffix", "shop.*##.ad", "www.shop.co.uk", true],
    ["any suffix, another name", "shop.*##.ad", "shop.other.com", false],
    ["a rule but not there", "~a.test##.ad", "x.a.test", false],
    ["a rule but not there, elsewhere", "~a.test##.ad", "b.test", true],
  ])("%s", async (_name, line, host, holds) => {
    expect(await own([line], host)).toEqual(holds ? [".ad"] : []);
  });
});

describe("an exception for a selector", () => {
  it.each([
    ["wins over a rule for every site", "##.ad", "a.test"],
    ["wins over a rule for the site itself", "x.a.test##.ad", "x.a.test"],
    ["covers the subdomains", "##.ad", "y.a.test"],
  ])("%s", async (_name, line, host) => {
    expect(await own([line, "a.test#@#.ad"], host)).toEqual([]);
  });

  it("leaves other sites and other selectors", async () => {
    const lines = ["##.ad", "##.box", "~z.test##.box", "a.test#@#.ad"];
    expect(await own(lines, "b.test")).toEqual([".ad", ".box"]);
    expect(await own(lines, "a.test")).toEqual([".box"]);
    expect((await got(lines, "https://b.test/")).sheet).toBe(true);
  });

  it("does not reach a subdomain it excludes", async () => {
    const lines = ["##.ad", "a.test,~b.a.test#@#.ad"];
    expect(await own(lines, "b.a.test")).toEqual([".ad"]);
    expect(await own(lines, "a.test")).toEqual([]);
  });

  it("counts, whichever of several says so", async () => {
    const lines = ["##.ad", "a.test#@#.ad", "b.test#@#.ad"];
    expect(await own(lines, "a.test")).toEqual([]);
    expect(await own(lines, "b.test")).toEqual([]);
  });
});

describe("an exception for a page", () => {
  const rules = ["~z.test##.every", "a.test##.own"];
  const asked = (exception: string, address: string, page?: string) =>
    got([...rules, exception], address, page);
  const both = { sheet: true, own: [".every", ".own"] };
  const nothing = { sheet: false, own: [] };

  it.each([
    ["$generichide", { sheet: false, own: [".own"] }],
    ["$specifichide", { sheet: true, own: [".every"] }],
    ["$elemhide", nothing],
    ["$document", nothing],
  ])("%s", async (option, wanted) => {
    const line = `@@||a.test^${option}`;
    expect(await asked(line, "https://www.a.test/x")).toEqual(wanted);
  });

  it.each([
    ["another site", "@@||b.test^$elemhide", "https://a.test/", both],
    [
      "a path",
      "@@||a.test/search?$elemhide",
      "https://a.test/search?q=1",
      nothing,
    ],
    [
      "another path",
      "@@||a.test/search?$elemhide",
      "https://a.test/news",
      both,
    ],
    [
      "a domain option",
      "@@$elemhide,domain=a.test",
      "https://a.test/",
      nothing,
    ],
    ["another domain", "@@$elemhide,domain=b.test", "https://a.test/", both],
  ])("holds by %s", async (_name, line, address, wanted) => {
    expect(await asked(line, address)).toEqual(wanted);
  });

  it("covers the frames of the page it names", async () => {
    expect(
      await asked(
        "@@||b.test^$elemhide",
        "https://a.test/f",
        "https://b.test/",
      ),
    ).toEqual(nothing);
  });

  it("covers a frame it names inside any page", async () => {
    expect(
      await asked(
        "@@||a.test^$elemhide",
        "https://a.test/f",
        "https://b.test/",
      ),
    ).toEqual(nothing);
  });
});

describe("a URL filter", () => {
  it.each([
    ["||a.test^", "https://a.test/", true],
    ["||a.test^", "http://x.a.test:8080/", true],
    ["||a.test^", "https://a.testing/", false],
    ["||a.test^", "https://b.test/?u=a.test/", false],
    ["||www.search.*/find?", "https://www.search.de/find?q=1", true],
    ["||a.test/x|", "https://a.test/x", true],
    ["||a.test/x|", "https://a.test/xy", false],
    ["|https://a.test", "https://a.test/", true],
    ["|a.test", "https://a.test/", false],
    ["://localhost/", "http://localhost/", true],
    ["://10.0.0.", "http://10.0.0.7/", true],
    ["://10.0.0.", "http://10.010.7/", false],
    ["||a.test^path", "https://a.test/path", true],
  ])("%s on %s", (filter, address, wanted) => {
    expect(filterPattern(filter).test(address)).toBe(wanted);
  });
});
