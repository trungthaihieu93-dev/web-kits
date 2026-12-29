import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi } from "./fake-api.ts";
import { type Match, readStatus, siteOf } from "./status.ts";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const match = (ruleId: number, rulesetId = "ads"): Match => ({
  rule: { ruleId, rulesetId },
});
// Rule 2 is an exception.
const notBlock = new Set([2]);
const status = (options?: Parameters<typeof fakeApi>[0]) =>
  readStatus(fakeApi(options).api, notBlock);

it("counts the blocked ads of the page and nothing else", async () => {
  const { api, state } = fakeApi({
    matches: [match(2), match(1), match(1), match(2), match(3, "_dynamic")],
  });
  expect(await readStatus(api, notBlock)).toEqual({
    kind: "on",
    site: "news.example.com",
    ads: 2,
  });
  expect(state.askedTabs).toEqual([{ tabId: 7 }]);
});

it("has no count when the browser does not give one", async () => {
  const { api, state } = fakeApi();
  state.faults.add("getMatchedRules");
  expect(await readStatus(api, notBlock)).toMatchObject({
    kind: "on",
    ads: undefined,
  });
});

it("does not count every tab when the page has no tab id", async () => {
  expect(await status({ tabId: null, matches: [match(1)] })).toMatchObject({
    kind: "on",
    ads: undefined,
  });
});

it("says off, then which part is off", async () => {
  expect(await status({ stored: { enabled: false, ads: false } })).toEqual({
    kind: "off",
  });
  expect(await status({ stored: { ads: false } })).toEqual({
    kind: "adsOff",
    site: "news.example.com",
  });
});

describe("a browser that does not do what was chosen", () => {
  it("is never shown as on", async () => {
    const { api, state } = fakeApi({ enabled: false });
    state.faults.add("updateEnabledRulesets");
    expect(await readStatus(api, notBlock)).toEqual({
      kind: "problem",
      fault: "notBlocking",
    });
  });

  it("is a problem before it is off", async () => {
    const { api, state } = fakeApi({ stored: { enabled: false } });
    state.faults.add("updateEnabledRulesets");
    expect(await readStatus(api, notBlock)).toEqual({
      kind: "problem",
      fault: "stillBlocking",
    });
  });

  it.each(["get", "getEnabledRulesets"] as const)(
    "is unknown when %s fails",
    async (fault) => {
      const { api, state } = fakeApi();
      state.faults.add(fault);
      expect(await readStatus(api, notBlock)).toEqual({
        kind: "problem",
        fault: "unknown",
      });
    },
  );
});

describe("a page the extension cannot run on", () => {
  it.each([
    undefined,
    "not an address",
    "chrome://extensions/",
    "edge://newtab/",
    "about:blank",
    "file:///page.html",
    "chrome-extension://abc/popup.html",
    "https://chromewebstore.google.com/detail/x",
    "https://chrome.google.com/webstore/category/extensions",
    "https://microsoftedge.microsoft.com/addons/detail/x",
  ])("%s", async (url) => {
    expect(siteOf(url)).toBeUndefined();
  });

  it("wins over a problem and off", async () => {
    const { api, state } = fakeApi({
      url: "chrome://newtab/",
      stored: { enabled: false },
    });
    state.faults.add("updateEnabledRulesets");
    expect(await readStatus(api, notBlock)).toEqual({
      kind: "cannotRun",
      settings: { enabled: false, ads: true },
    });
  });

  it("does not take in the rest of those hosts", () => {
    expect(siteOf("https://chrome.google.com/")).toBe("chrome.google.com");
    expect(siteOf("http://example.com:8080/addons")).toBe("example.com");
  });
});
