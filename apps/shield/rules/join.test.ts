import type { DeclarativeRule } from "@adguard/dnr-converter";
import { describe, expect, it } from "vitest";
import { joinableHost, joinByHost } from "./join.ts";

const block = (
  urlFilter: string,
  condition: object = {},
  rest: object = {},
): DeclarativeRule =>
  ({
    id: 99,
    priority: 1,
    action: { type: "block" },
    condition: { urlFilter, ...condition },
    ...rest,
  }) as DeclarativeRule;

const join = (...rules: DeclarativeRule[]) =>
  joinByHost(rules.map((rule, at) => ({ rule, sources: [`${at}`] }))).map(
    (entry) => entry.rule,
  );

describe("the host of a rule", () => {
  it.each([
    ["||ads.example.com^", "ads.example.com"],
    ["||ADS.Example.com^", "ads.example.com"],
    ["||a_b.xn--p1ai^", "a_b.xn--p1ai"],
  ])("is read from %s", (filter, host) => {
    expect(joinableHost(block(filter))).toBe(host);
  });

  it.each([
    "||example.com/ads^",
    "||example.com^*ads",
    "||example.com",
    "|https://example.com^",
    "||example^",
    "||192.0.2.1^",
    "||ads.*.com^",
    "/ads.js",
  ])("is not read from %s", (filter) => {
    expect(joinableHost(block(filter))).toBeUndefined();
  });

  it("is not read where the case of the address matters", () => {
    expect(
      joinableHost(
        block("||Ads.example.com^", { isUrlFilterCaseSensitive: true }),
      ),
    ).toBeUndefined();
  });

  it("is not read from a rule that already has request domains", () => {
    expect(
      joinableHost(
        block("||a.example.com^", { requestDomains: ["example.com"] }),
      ),
    ).toBeUndefined();
  });
});

describe("joining by host", () => {
  it("makes one rule of rules that differ only by host", () => {
    expect(
      join(
        block("||b.example.com^", { resourceTypes: ["script", "image"] }),
        block("||a.example.com^", { resourceTypes: ["image", "script"] }),
        block("||b.example.com^", { resourceTypes: ["script", "image"] }),
      ),
    ).toEqual([
      {
        id: 1,
        priority: 1,
        action: { type: "block" },
        condition: {
          resourceTypes: ["script", "image"],
          requestDomains: ["a.example.com", "b.example.com"],
        },
      },
    ]);
  });

  it.each([
    ["an exception", {}, { action: { type: "allow" } }],
    ["another priority", {}, { priority: 2 }],
    ["a resource type", { resourceTypes: ["image"] }, {}],
    ["an excluded resource type", { excludedResourceTypes: ["image"] }, {}],
    ["a domain type", { domainType: "thirdParty" }, {}],
    ["initiator domains", { initiatorDomains: ["example.org"] }, {}],
    ["excluded initiators", { excludedInitiatorDomains: ["example.org"] }, {}],
    ["excluded requests", { excludedRequestDomains: ["example.org"] }, {}],
    ["request methods", { requestMethods: ["post"] }, {}],
  ])("keeps apart rules that differ by %s", (_, condition, rest) => {
    const rules = join(
      block("||a.example.com^"),
      block("||b.example.com^", condition, rest),
    );
    expect(rules.map((rule) => rule.id)).toEqual([1, 2]);
    expect(rules.map((rule) => rule.condition.urlFilter)).toEqual([
      "||a.example.com^",
      "||b.example.com^",
    ]);
  });

  it("keeps the other rules in their order and numbers all from 1", () => {
    const rules = join(
      block("/first"),
      block("||a.example.com^"),
      block("/second"),
      block("||b.example.com^"),
    );
    expect(rules.map((rule) => [rule.id, rule.condition.urlFilter])).toEqual([
      [1, "/first"],
      [2, undefined],
      [3, "/second"],
    ]);
  });

  it("keeps the sources of every rule it joins", () => {
    expect(
      joinByHost([
        { rule: block("||a.example.com^"), sources: ["1:0"] },
        { rule: block("||b.example.com^"), sources: ["2:5"] },
      ]).map((entry) => entry.sources),
    ).toEqual([["1:0", "2:5"]]);
  });
});
