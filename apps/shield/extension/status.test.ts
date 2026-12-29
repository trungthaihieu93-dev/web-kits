import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi } from "./fake-api.ts";
import { siteOf } from "./site.ts";
import { type Match, readStatus } from "./status.ts";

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
    site: "example.com",
    ads: 2,
    load: "unknown",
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
    load: "unknown",
  });
  expect(await status({ stored: { ads: false } })).toEqual({
    kind: "adsOff",
    site: "example.com",
    load: "unknown",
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
      settings: {
        enabled: false,
        ads: true,
        offSites: [],
        pausedUntil: 0,
      },
    });
  });

  it("does not take in the rest of those hosts", () => {
    expect(siteOf("https://chrome.google.com/")).toBe("google.com");
    expect(siteOf("http://example.com:8080/addons")).toBe("example.com");
  });
});

const soon = () => Date.now() + 60_000;
const off = { offSites: ["example.com"] };

// The state still says what it is when the ads switch is off, and carries that.
it.each<[string, Record<string, unknown>, object]>([
  ["off for a site", off, { kind: "siteOff" }],
  ["paused", { pausedUntil: Number.MAX_SAFE_INTEGER }, { kind: "paused" }],
  [
    "paused and off for the site",
    { ...off, pausedUntil: Number.MAX_SAFE_INTEGER },
    { kind: "paused" },
  ],
])("with ads off and %s, says that ads are off", async (_name, more, kind) => {
  expect(await status({ stored: { ...more, ads: false } })).toMatchObject({
    ...kind,
    ads: false,
  });
  expect(await status({ stored: more })).toMatchObject({ ...kind, ads: true });
});

describe("a site that is off above another name", () => {
  it.each([
    ["https://bucket.s3.amazonaws.com/x", "amazonaws.com"],
    ["http://app.localhost:3000/", "localhost"],
    ["https://someone.github.io./", "github.io"],
  ])("%s is off under %s, which covers it", async (url, name) => {
    const stored = { offSites: [name] };
    // `github.io` seen as a page is that host only, so it covers nothing else.
    const wanted = name === "github.io" ? "on" : "siteOff";
    expect(await status({ stored, url })).toMatchObject({ kind: wanted });
    if (wanted === "siteOff") {
      expect(await status({ stored, url })).toMatchObject({
        site: name,
        covering: [name],
      });
    }
  });

  it("names the widest of the sites that cover it", async () => {
    const stored = {
      offSites: ["bucket.s3.amazonaws.com", "amazonaws.com", "other.org"],
    };
    expect(
      await status({ stored, url: "https://bucket.s3.amazonaws.com/" }),
    ).toMatchObject({
      kind: "siteOff",
      site: "amazonaws.com",
      covering: ["amazonaws.com", "bucket.s3.amazonaws.com"],
    });
  });

  it("is not covered by a name that only ends the same", async () => {
    const stored = { offSites: ["localhost"] };
    expect(await status({ stored, url: "http://notlocalhost/" })).toMatchObject(
      { kind: "on" },
    );
  });
});

// The master switch, the pause and the site switch in every combination.
it.each<[string, boolean, boolean, boolean, string]>([
  ["nothing", false, false, false, "on"],
  ["site", false, false, true, "siteOff"],
  ["pause", false, true, false, "paused"],
  ["pause and site", false, true, true, "paused"],
  ["master", true, false, false, "off"],
  ["master and site", true, false, true, "off"],
  ["master and a pause left over", true, true, false, "off"],
  ["all three", true, true, true, "off"],
])("with %s off says %s", async (_name, master, paused, site, kind) => {
  const stored = {
    enabled: !master,
    pausedUntil: paused ? soon() : 0,
    offSites: site ? ["example.com"] : [],
  };
  expect(await status({ stored })).toMatchObject({ kind });
});

it("says when the pause ends", async () => {
  const pausedUntil = soon();
  expect(await status({ stored: { pausedUntil } })).toEqual({
    kind: "paused",
    until: pausedUntil,
    ads: true,
    load: "unknown",
  });
});

it("says nothing of a pause that has ended", async () => {
  expect(
    await status({ stored: { pausedUntil: Date.now() - 1 } }),
  ).toMatchObject({ kind: "on" });
});

it("is off for a site on each of its hosts and nowhere else", async () => {
  expect(await status({ stored: off })).toEqual({
    kind: "siteOff",
    site: "example.com",
    covering: ["example.com"],
    ads: true,
    load: "unknown",
  });
  expect(
    await status({ stored: off, url: "https://other.example.org/" }),
  ).toMatchObject({ kind: "on" });
});

describe("limited access to a site", () => {
  const access = (origin: string) => !origin.includes("example.com");

  it.each([
    ["on", {}],
    ["off", { enabled: false }],
    ["paused", { pausedUntil: Number.MAX_SAFE_INTEGER }],
    ["off for the site", off],
  ])("is a problem, also when %s", async (_name, stored) => {
    expect(await status({ stored, access })).toEqual({
      kind: "problem",
      fault: "noAccess",
      site: "example.com",
    });
  });

  it("is asked for the host of the page", async () => {
    const asked: string[] = [];
    await status({
      url: "http://news.example.com:81/x",
      access: (origin) => asked.push(origin) > 0,
    });
    expect(asked).toContain("http://news.example.com/*");
  });

  it("is unknown when the browser cannot say", async () => {
    const { api, state } = fakeApi();
    state.faults.add("contains");
    expect(await readStatus(api, notBlock)).toEqual({
      kind: "problem",
      fault: "unknown",
    });
  });
});

describe("a site rule that is not what was chosen", () => {
  it("is missing: the site is still blocked, and that is said", async () => {
    const { api, state } = fakeApi({ stored: off });
    state.faults.add("updateDynamicRules");
    expect(await readStatus(api, notBlock)).toEqual({
      kind: "problem",
      fault: "stillBlocking",
    });
  });

  it("is left over: the site is not blocked, and that is said", async () => {
    const { api, state } = fakeApi();
    state.dynamic = [{ id: 1, condition: { requestDomains: ["example.com"] } }];
    state.faults.add("updateDynamicRules");
    expect(await readStatus(api, notBlock)).toEqual({
      kind: "problem",
      fault: "notApplied",
    });
  });
});

it.each<[string, Record<string, unknown>]>([
  ["on", {}],
  ["adsOff", { ads: false }],
  ["off", { enabled: false }],
  ["paused", { pausedUntil: Number.MAX_SAFE_INTEGER }],
  ["siteOff", off],
])(
  "says of a page that is %s whether it was loaded so",
  async (kind, stored) => {
    // Loaded while everything was blocked, before anything was chosen.
    const history = [{ at: 1, blocking: true, offSites: [] }];
    expect(
      await status({ stored, session: { history }, loadedAt: 2 }),
    ).toMatchObject({ kind, load: kind === "on" ? "current" : "stale" });
  },
);
