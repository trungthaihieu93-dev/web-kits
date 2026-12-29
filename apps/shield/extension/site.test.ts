import { describe, expect, it } from "vitest";
import { pageOf, sameSites, siteOf, siteRules } from "./site.ts";

describe("the name of a site", () => {
  it.each([
    ["https://example.com/a", "example.com"],
    ["http://a.example.com.vn/", "example.com.vn"],
    ["http://b.example.com.vn:8080/x", "example.com.vn"],
    ["http://other.com.vn/", "other.com.vn"],
    ["https://24h.com.vn/", "24h.com.vn"],
    ["https://someone.github.io/", "someone.github.io"],
    ["https://news.example.com./", "example.com"],
    ["http://com.vn/", "com.vn"],
    ["http://192.168.1.20:3000/", "192.168.1.20"],
    ["http://[::1]:3000/", "[::1]"],
    ["http://localhost:5173/", "localhost"],
    ["http://intranet/", "intranet"],
  ])("%s is %s", (address, site) => {
    expect(siteOf(address)).toBe(site);
  });

  it("goes with the access its page needs", () => {
    expect(pageOf("http://a.example.com.vn:81/x?y")).toEqual({
      host: "a.example.com.vn",
      site: "example.com.vn",
      origin: "http://a.example.com.vn/*",
    });
  });
});

describe("the rules for sites that are off", () => {
  const condition = (site: string) => siteRules([site]).dynamic[0]?.condition;

  it("cover a domain with its subdomains, service workers included", () => {
    const rules = siteRules(["example.com.vn"]);
    expect(rules.dynamic).toEqual([
      expect.objectContaining({
        action: { type: "allowAllRequests" },
        condition: {
          requestDomains: ["example.com.vn"],
          resourceTypes: ["main_frame"],
        },
      }),
    ]);
    expect(rules.session[0]?.condition).toEqual({
      initiatorDomains: ["example.com.vn"],
      tabIds: [-1],
    });
  });

  it.each(["192.168.1.20", "localhost"])("name %s as a host", (site) => {
    expect(condition(site)?.requestDomains).toEqual([site]);
  });

  it.each([
    ["com.vn", "http://com.vn/x", "http://example.com.vn/"],
    ["github.io", "https://github.io:8443/", "https://someone.github.io/"],
    ["[::1]", "http://[::1]:3000/a", "http://[::2]/"],
  ])("take %s as that host only", (site, own, other) => {
    const { regexFilter } = condition(site) ?? {};
    const filter = new RegExp(regexFilter as string);
    expect(filter.test(own)).toBe(true);
    expect(filter.test(other)).toBe(false);
    expect(siteRules([site]).session).toEqual([]);
  });

  it("are told apart by the sites they cover, in any order", () => {
    const { dynamic } = siteRules(["a.com", "com.vn"]);
    expect(sameSites(dynamic, siteRules(["com.vn", "a.com"]).dynamic)).toBe(
      true,
    );
    expect(sameSites(dynamic, siteRules(["a.com", "b.com"]).dynamic)).toBe(
      false,
    );
    expect(sameSites(dynamic, siteRules(["a.com"]).dynamic)).toBe(false);
  });
});
