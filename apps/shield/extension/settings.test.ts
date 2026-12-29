import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Fault, fakeApi } from "./fake-api.ts";
import {
  change,
  pauseNow,
  readSettings,
  reconcile,
  resumeNow,
  turnSite,
} from "./settings.ts";

// What the user chose, without the record of when blocking switched.
const choice = ({ lastSwitch, ...chosen }: Record<string, unknown>) => chosen;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

it("is on, with ads enabled, until told otherwise", async () => {
  const { api } = fakeApi();
  expect(await readSettings(api)).toEqual({
    enabled: true,
    ads: true,
    offSites: [],
    pausedUntil: 0,
  });
});

describe("after an update the browser has the manifest's ruleset again", () => {
  it.each([
    ["ads off", { ads: false }],
    ["everything off", { enabled: false }],
  ])("keeps %s", async (_name, stored) => {
    const { api, state } = fakeApi({ stored, enabled: true });
    await reconcile(api);
    expect(state).toMatchObject({ enabled: false, badge: false });
  });

  it("leaves blocking on and shows the number", async () => {
    const { api, state } = fakeApi();
    await reconcile(api);
    expect(state).toMatchObject({ enabled: true, badge: true });
  });
});

it("turns the rules on when they are wanted and off in the browser", async () => {
  const { api, state } = fakeApi({ enabled: false });
  await reconcile(api);
  expect(state).toMatchObject({ enabled: true, badge: true });
});

it("shows no number when the rules cannot be turned on", async () => {
  const { api, state } = fakeApi({ enabled: false });
  state.faults.add("updateEnabledRulesets");
  await expect(reconcile(api)).rejects.toThrow("rejects");
  expect(state).toMatchObject({ enabled: false, badge: false });
});

it("keeps the ads choice through off and on again", async () => {
  const { api, state } = fakeApi();
  expect(await change(api, { ads: false })).toBe("switched");
  expect(await change(api, { enabled: false })).toBe("same");
  expect(await change(api, { enabled: true })).toBe("same");
  expect(choice(state.stored)).toEqual({
    ads: false,
    enabled: true,
    pausedUntil: 0,
  });
  expect(state.enabled).toBe(false);
});

// A page is worth reloading only when blocking itself was turned on or off.
it.each([
  [{}, { enabled: false }, "switched"],
  [{}, { ads: false }, "switched"],
  [{ enabled: false }, { enabled: true }, "switched"],
  [{ ads: false }, { ads: true }, "switched"],
  [{ ads: false }, { enabled: false }, "same"],
  [{ ads: false, enabled: false }, { enabled: true }, "same"],
])("from %o, the change %o leaves blocking %s", async (stored, patch, told) => {
  const { api } = fakeApi({ stored });
  expect(await change(api, patch)).toBe(told);
});

describe("a change the browser rejects", () => {
  it.each<Fault>([
    "updateEnabledRulesets",
    "setExtensionActionOptions",
    "set",
    "get",
    "getEnabledRulesets",
  ])("keeps the earlier choice when %s fails", async (fault) => {
    const { api, state } = fakeApi();
    state.faults.add(fault);
    expect(await change(api, { ads: false })).toBe("failed");
    expect(choice(state.stored)).toEqual({});
    expect(state.enabled).toBe(true);
  });
});

it("does one change at a time", async () => {
  const { api, state } = fakeApi();
  await Promise.all([
    change(api, { ads: false }),
    change(api, { enabled: false }),
    change(api, { ads: true }),
  ]);
  expect(state.stored).toMatchObject({ ads: true, enabled: false });
  expect(state.enabled).toBe(false);
});

const minute = 60_000;

describe("a pause", () => {
  it("takes the rules and the number away for 30 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_000_000);
    const { api, state } = fakeApi();
    expect(await change(api, pauseNow())).toBe("switched");
    expect(state).toMatchObject({
      enabled: false,
      badge: false,
      alarm: 1_000_000 + 30 * minute,
    });
    vi.setSystemTime(1_000_000 + 30 * minute - 1);
    await reconcile(api);
    expect(state.enabled).toBe(false);
    vi.setSystemTime(1_000_000 + 30 * minute);
    await reconcile(api);
    expect(state).toMatchObject({ enabled: true, badge: true });
    expect(state.alarm).toBeUndefined();
    vi.useRealTimers();
  });

  it("gets its alarm again after the browser dropped it", async () => {
    const pausedUntil = Date.now() + 10 * minute;
    const { api, state } = fakeApi({ stored: { pausedUntil }, enabled: true });
    await reconcile(api);
    expect(state).toMatchObject({ enabled: false, alarm: pausedUntil });
  });

  it("ends with Resume now", async () => {
    const { api, state } = fakeApi();
    await change(api, pauseNow());
    expect(await change(api, resumeNow)).toBe("switched");
    expect(state).toMatchObject({ enabled: true, badge: true });
    expect(state.alarm).toBeUndefined();
  });

  it("ends when everything is turned off, so on again means on", async () => {
    const { api, state } = fakeApi();
    await change(api, pauseNow());
    await change(api, { enabled: false });
    expect(state.stored.pausedUntil).toBe(0);
    await change(api, { enabled: true });
    expect(state.enabled).toBe(true);
  });

  it.each<Fault>(["createAlarm", "getAlarm", "set"])(
    "is taken back when %s fails",
    async (fault) => {
      const { api, state } = fakeApi();
      state.faults.add(fault);
      expect(await change(api, pauseNow())).toBe("failed");
      expect(state).toMatchObject({ enabled: true, badge: true });
      expect(state.alarm).toBeUndefined();
      expect(choice(state.stored)).toEqual({});
    },
  );
});

describe("the site switch", () => {
  const rulesOf = (state: ReturnType<typeof fakeApi>["state"]) => [
    state.dynamic.length,
    state.sessionRules.length,
  ];

  it("adds its rules, keeps the rest blocking and takes them away", async () => {
    const { api, state } = fakeApi();
    expect(
      await change(api, turnSite("example.com", false), "example.com"),
    ).toBe("switched");
    expect(state.stored.offSites).toEqual(["example.com"]);
    expect(state.enabled).toBe(true);
    expect(rulesOf(state)).toEqual([1, 1]);
    await change(api, turnSite("other.org", false), "other.org");
    await change(api, turnSite("example.com", true), "example.com");
    expect(state.stored.offSites).toEqual(["other.org"]);
    expect(rulesOf(state)).toEqual([1, 1]);
  });

  it("writes no rule when nothing about the sites changed", async () => {
    const { api, state } = fakeApi({ stored: { offSites: ["example.com"] } });
    await reconcile(api);
    const written = state.ruleWrites;
    await reconcile(api);
    await change(api, { ads: false });
    expect(state.ruleWrites).toBe(written);
  });

  it("puts the rules of service workers back after a browser restart", async () => {
    const { api, state } = fakeApi({ stored: { offSites: ["example.com"] } });
    await reconcile(api);
    state.sessionRules = [];
    await reconcile(api);
    expect(rulesOf(state)).toEqual([1, 1]);
  });

  it.each<Fault>(["updateDynamicRules", "updateSessionRules", "set"])(
    "is taken back when %s fails",
    async (fault) => {
      const { api, state } = fakeApi();
      state.faults.add(fault);
      expect(
        await change(api, turnSite("example.com", false), "example.com"),
      ).toBe("failed");
      expect(choice(state.stored)).toEqual({});
      state.faults.clear();
      await reconcile(api);
      expect(rulesOf(state)).toEqual([0, 0]);
    },
  );
});

it("turns a host on again by removing every site that covers it", async () => {
  const { api, state } = fakeApi({
    stored: { offSites: ["localhost", "app.localhost", "other.org"] },
  });
  await change(
    api,
    turnSite(["localhost", "app.localhost"], true),
    "app.localhost",
  );
  expect(state.stored.offSites).toEqual(["other.org"]);
});

it("offers no reload where a wider site already leaves the host alone", async () => {
  const { api } = fakeApi({ stored: { offSites: ["localhost"] } });
  expect(await change(api, { enabled: false }, "app.localhost")).toBe("same");
});

// What the pages of a site get decides whether a reload is worth offering.
it.each([
  [{ offSites: ["example.com"] }, pauseNow(), "same"],
  [{ offSites: ["example.com"] }, { enabled: false }, "same"],
  [{ offSites: ["other.org"] }, { enabled: false }, "switched"],
  [{ ads: false }, turnSite("example.com", false), "same"],
  [{ ads: false }, pauseNow(), "same"],
])(
  "on example.com, from %o the change %o is %s",
  async (stored, patch, told) => {
    const { api } = fakeApi({ stored });
    expect(await change(api, patch, "example.com")).toBe(told);
  },
);

describe("the number on the icon", () => {
  const otherTabs = [
    { id: 1, url: "https://www.example.com/" },
    { id: 2, url: "https://other.org/" },
    { id: 3 },
    { id: 4, url: "https://limited.net/" },
  ];
  const access = (origin: string) => !origin.includes("limited.net");

  it("is taken from a host that a wider site covers", async () => {
    const { api, state } = fakeApi({
      stored: { offSites: ["localhost"] },
      otherTabs: [{ id: 5, url: "http://app.localhost/" }],
    });
    await reconcile(api);
    expect(state.tabBadges.get(5)).toBe("");
  });

  it("is taken from tabs where nothing is to be blocked", async () => {
    const { api, state } = fakeApi({ otherTabs, access, tabId: null });
    await change(api, turnSite("example.com", false));
    expect(Object.fromEntries(state.tabBadges)).toEqual({
      1: "",
      3: "",
      4: "",
    });
    await change(api, turnSite("example.com", true));
    expect(Object.fromEntries(state.tabBadges)).toEqual({ 3: "", 4: "" });
  });

  it("does not fail a change when a tab is gone", async () => {
    const { api, state } = fakeApi();
    state.faults.add("setBadgeText");
    expect(await change(api, { ads: false })).toBe("switched");
  });
});
