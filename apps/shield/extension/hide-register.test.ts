import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Fault, fakeApi } from "./fake-api.ts";
import { offPatterns } from "./hide-register.ts";
import {
  change,
  type Patch,
  pauseMinutes,
  pauseNow,
  readSettings,
  reconcile,
  resumeNow,
  turnSite,
} from "./settings.ts";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1_000);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

const script = (excludeMatches: string[] = []) => ({
  id: "hide",
  js: ["hide.js"],
  matches: ["http://*/*", "https://*/*"],
  excludeMatches,
  allFrames: true,
  matchOriginAsFallback: true,
  runAt: "document_start",
  persistAcrossSessions: true,
});

it.each([
  ["example.com", "*://*.example.com/*"],
  ["tin.com.vn", "*://*.tin.com.vn/*"],
  ["localhost", "*://*.localhost/*"],
  // A name others are under, and addresses, are one host only.
  ["com.vn", "*://com.vn/*"],
  ["127.0.0.1", "*://127.0.0.1/*"],
  ["[::1]", "*://[::1]/*"],
])("leaves out the pages of %s as %s", (site, pattern) => {
  expect(offPatterns([site])).toEqual([pattern]);
});

describe("the registration follows the choice", () => {
  it("is there where blocking is on", async () => {
    const { api, state } = fakeApi();
    await reconcile(api);
    expect(state.scripts).toEqual([script()]);
  });

  it.each<[string, () => Patch]>([
    ["the master switch off", () => ({ enabled: false })],
    ["ads off", () => ({ ads: false })],
    ["a pause", pauseNow],
  ])("is gone with %s, and back after it", async (_name, patch) => {
    const { api, state } = fakeApi();
    await reconcile(api);
    await change(api, patch());
    expect(state.scripts).toEqual([]);
    await change(api, { enabled: true, ads: true, pausedUntil: 0 });
    expect(state.scripts).toEqual([script()]);
  });

  it("leaves out a site that is off, and takes it back", async () => {
    const { api, state } = fakeApi();
    await reconcile(api);
    await change(api, turnSite("example.com", false));
    expect(state.scripts).toEqual([script(["*://*.example.com/*"])]);
    await change(api, turnSite("example.com", true));
    expect(state.scripts).toEqual([script()]);
  });

  it("is written only when it differs", async () => {
    const offSites = ["a.example", "b.example"];
    const { api, state } = fakeApi({ stored: { offSites } });
    await reconcile(api);
    // The browser does not keep the order.
    state.scripts[0]?.excludeMatches?.reverse();
    const writes = state.scriptWrites;
    await reconcile(api);
    expect(state.scriptWrites).toBe(writes);
  });

  it.each<[Fault, Patch, Record<string, unknown>]>([
    ["registerContentScripts", { ads: true }, { ads: false }],
    ["updateContentScripts", turnSite("a.example", false), {}],
    ["unregisterContentScripts", { ads: false }, {}],
    ["getRegisteredContentScripts", { ads: false }, {}],
  ])("keeps the change when %s rejects", async (fault, patch, stored) => {
    const { api, state } = fakeApi({ stored, enabled: stored.ads !== false });
    await reconcile(api);
    const before = [...state.scripts];
    state.faults.add(fault);
    expect(await change(api, patch)).not.toBe("failed");
    expect(state.scripts).toEqual(before);
    const chosen = typeof patch === "function" ? {} : patch;
    expect(state.stored).toMatchObject(chosen);
    expect(state.enabled).toBe(state.stored.ads !== false);
  });

  it.each<Fault>(["updateEnabledRulesets", "set"])(
    "still takes the change back when %s rejects too",
    async (fault) => {
      const { api, state } = fakeApi({
        stored: { ads: false },
        enabled: false,
      });
      await reconcile(api);
      state.faults.add("registerContentScripts");
      state.faults.add(fault);
      expect(await change(api, { ads: true })).toBe("failed");
      expect(state.stored.ads).toBe(false);
      expect(state.enabled).toBe(false);
    },
  );

  it("records the rules that went on when the registration fails", async () => {
    const { api, state } = fakeApi({ enabled: false });
    state.faults.add("registerContentScripts");
    await reconcile(api);
    expect(state.enabled).toBe(true);
    expect(state.session.history).toEqual([
      { at: 1_000, blocking: true, offSites: [] },
    ]);
  });
});

// The registration is state that lasts: the browser keeps it over a restart and
// drops it on an update. A model that knows the choice, and whether the browser
// is refusing to write registrations, says what should be registered after any
// run of switches, pauses and restarts.
describe("after any run of switches, pauses and restarts", () => {
  type Model = {
    enabled: boolean;
    ads: boolean;
    off: Set<string>;
    pausedUntil: number;
    refusing: boolean;
    /** The sites each registered script leaves out. */
    registered: string[][];
  };
  const writes: Fault[] = [
    "registerContentScripts",
    "updateContentScripts",
    "unregisterContentScripts",
  ];
  type Fake = ReturnType<typeof fakeApi>;
  type Step = [
    name: string,
    run: (fake: Fake) => Promise<unknown>,
    model: (model: Model) => void,
  ];
  const sites = {
    "example.com": "*://*.example.com/*",
    "com.vn": "*://com.vn/*",
  };
  const asked = (patch: Patch) => (fake: Fake) => change(fake.api, patch);
  const same = () => undefined;

  const steps: Step[] = [
    [
      "master off",
      asked({ enabled: false }),
      (m) => {
        m.enabled = false;
        m.pausedUntil = 0;
      },
    ],
    [
      "master on",
      asked({ enabled: true }),
      (m) => {
        m.enabled = true;
      },
    ],
    [
      "ads off",
      asked({ ads: false }),
      (m) => {
        m.ads = false;
      },
    ],
    [
      "ads on",
      asked({ ads: true }),
      (m) => {
        m.ads = true;
      },
    ],
    [
      "pause",
      (f) => change(f.api, pauseNow()),
      (m) => {
        m.pausedUntil = Date.now() + pauseMinutes * 60_000;
      },
    ],
    [
      "resume",
      asked(resumeNow),
      (m) => {
        m.pausedUntil = 0;
      },
    ],
    ...Object.keys(sites).flatMap((site): Step[] => [
      [`${site} off`, asked(turnSite(site, false)), (m) => m.off.add(site)],
      [`${site} on`, asked(turnSite(site, true)), (m) => m.off.delete(site)],
    ]),
    // The alarm of a pause wakes the worker.
    [
      "the pause runs out",
      async (f) => {
        vi.setSystemTime(Date.now() + pauseMinutes * 60_000 + 1);
        f.state.alarm = undefined;
        await reconcile(f.api);
      },
      same,
    ],
    [
      "a browser restart",
      async (f) => {
        f.state.session = {};
        f.state.sessionRules = [];
        f.state.alarm = undefined;
        await reconcile(f.api);
      },
      same,
    ],
    // It drops the registration and the alarm and enables the ruleset again.
    [
      "an extension update",
      async (f) => {
        f.state.scripts = [];
        f.state.session = {};
        f.state.alarm = undefined;
        f.state.enabled = true;
        await reconcile(f.api);
      },
      (m) => {
        m.registered = [];
      },
    ],
    [
      "the browser refuses the hiding code",
      async (f) => {
        for (const fault of writes) f.state.faults.add(fault);
      },
      (m) => {
        m.refusing = true;
      },
    ],
    [
      "the browser takes it again, and the popup opens",
      async (f) => {
        f.state.faults.clear();
        await reconcile(f.api);
      },
      (m) => {
        m.refusing = false;
      },
    ],
    ["the popup opens", (f) => reconcile(f.api), same],
  ];

  async function walk(run: Step[]) {
    vi.setSystemTime(1_000);
    const fake = fakeApi();
    await reconcile(fake.api);
    const model: Model = {
      enabled: true,
      ads: true,
      off: new Set(),
      pausedUntil: 0,
      refusing: false,
      registered: [[]],
    };
    const done: string[] = [];
    for (const [name, act, follow] of run) {
      done.push(name);
      await act(fake);
      follow(model);
      const on =
        model.enabled && model.ads && !(model.pausedUntil > Date.now());
      const wanted = on
        ? [[...model.off].map((s) => sites[s as keyof typeof sites]).sort()]
        : [];
      if (!model.refusing) model.registered = wanted;
      const told = done.join(", ");
      expect(
        fake.state.scripts.map((s) => [...(s.excludeMatches ?? [])].sort()),
        told,
      ).toEqual(model.registered);
      // The choice is kept and the rules follow it, refused hiding or not.
      expect(fake.state.enabled, told).toBe(on);
      const { offSites } = await readSettings(fake.api);
      expect([...offSites].sort(), told).toEqual([...model.off].sort());
      // A number only where no page that should be hidden on is left out.
      const [left] = model.registered;
      const off: string[] = wanted[0] ?? [];
      expect(fake.state.badge, told).toBe(
        on && !!left && left.every((pattern) => off.includes(pattern)),
      );
    }
  }

  it("is as the model says, for every run of three steps", async () => {
    for (const a of steps) {
      for (const b of steps) {
        for (const c of steps) await walk([a, b, c]);
      }
    }
  }, 120_000);

  it("is as the model says, for 300 longer runs", async () => {
    // A fixed seed, so a run that fails can be run again.
    let seed = 1;
    const next = () => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed;
    };
    for (let run = 0; run < 300; run += 1) {
      await walk(
        Array.from({ length: 9 }, () => steps[next() % steps.length] as Step),
      );
    }
  }, 120_000);
});
