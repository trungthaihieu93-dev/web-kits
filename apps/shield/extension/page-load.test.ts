import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Fault, fakeApi } from "./fake-api.ts";
import {
  type InForce,
  pageLoad,
  recordInForce,
  recordInstall,
} from "./page-load.ts";
import {
  change,
  isPaused,
  type Patch,
  pauseNow,
  readSettings,
  reconcile,
  resumeNow,
  type Settings,
  turnSite,
} from "./settings.ts";
import { covering } from "./site.ts";

const host = "news.example.com";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1_000);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

const entry = (at: number, blocking: boolean, offSites: string[] = []) => ({
  at,
  blocking,
  offSites,
});

/** What a page loaded at `loadedAt` is, after the given record. */
const judged = (
  history: InForce[],
  loadedAt: number,
  stored: Record<string, unknown> = {},
) => pageLoad(fakeApi({ session: { history }, stored, loadedAt }).api, 7, host);

describe("a page is judged by what was in force since it was loaded", () => {
  it.each<[string, InForce[], number, string]>([
    ["blocked all along", [entry(10, true)], 20, "current"],
    ["left alone all along", [entry(10, false)], 20, "current"],
    [
      "loaded as it switched",
      [entry(10, false), entry(20, true)],
      20,
      "current",
    ],
    [
      "loaded before ads went off",
      [entry(10, true), entry(30, false)],
      20,
      "stale",
    ],
    [
      "loaded before ads went on",
      [entry(10, false), entry(30, true)],
      20,
      "stale",
    ],
    [
      "switched and switched back",
      [entry(10, true), entry(30, false), entry(40, true)],
      20,
      "switchedBack",
    ],
    [
      "its site turned off since",
      [entry(10, true), entry(30, true, ["example.com"])],
      20,
      "stale",
    ],
    [
      "another site turned off since",
      [entry(10, true), entry(30, true, ["other.com"])],
      20,
      "current",
    ],
    ["older than the record", [entry(30, true)], 20, "unknown"],
    ["without a record", [], 20, "unknown"],
  ])("%s", async (_name, history, loadedAt, wanted) => {
    expect(await judged(history, loadedAt)).toBe(wanted);
  });

  it.each([
    ["to be blocked now", true, "early"],
    ["to be left alone now", false, "current"],
  ])("open before installation and %s", async (_name, blocking, wanted) => {
    const history = [entry(50, blocking)];
    expect(await judged(history, 20, { installedAt: 40 })).toBe(wanted);
  });

  it("is not open before installation when loaded after it", async () => {
    expect(await judged([entry(10, true)], 60, { installedAt: 40 })).toBe(
      "current",
    );
  });
});

describe("the load time is not known", () => {
  const session = { history: [entry(10, true)] };

  it.each<Fault>(["executeScript", "getSession", "get"])(
    "when %s rejects",
    async (fault) => {
      const { api, state } = fakeApi({ session, loadedAt: 20 });
      state.faults.add(fault);
      expect(await pageLoad(api, 7, host)).toBe("unknown");
    },
  );

  it("when the page does not say", async () => {
    expect(await pageLoad(fakeApi({ session }).api, 7, host)).toBe("unknown");
  });

  it("when the page is stuck", async () => {
    const { api } = fakeApi({ session, loadedAt: "never" });
    expect(await pageLoad(api, 7, host)).toBe("unknown");
  });

  it("when there is no tab", async () => {
    const { api } = fakeApi({ session, loadedAt: 20 });
    expect(await pageLoad(api, undefined, host)).toBe("unknown");
  });
});

describe("the record", () => {
  it("grows only when what is in force differs", async () => {
    const { api, state } = fakeApi();
    await recordInForce(api, true, []);
    vi.setSystemTime(2_000);
    await recordInForce(api, true, []);
    vi.setSystemTime(3_000);
    await recordInForce(api, true, ["b.com", "a.com"]);
    vi.setSystemTime(4_000);
    await recordInForce(api, true, ["a.com", "b.com"]);
    expect(state.session.history).toEqual([
      entry(1_000, true),
      entry(3_000, true, ["b.com", "a.com"]),
    ]);
  });

  it("puts no name of a site on the disk", async () => {
    const { api, state } = fakeApi();
    await recordInForce(api, false, ["example.com"]);
    expect(state.stored).toEqual({
      lastSwitch: { at: 1_000, blocking: false },
    });
  });

  it("starts from the last switch after a restart", async () => {
    const lastSwitch = { at: 500, blocking: false };
    const { api, state } = fakeApi({ stored: { lastSwitch } });
    await recordInForce(api, true, ["a.com"]);
    expect(state.session.history).toEqual([
      entry(500, false, ["a.com"]),
      entry(1_000, true, ["a.com"]),
    ]);
  });

  it("keeps that start when nothing has switched", async () => {
    const lastSwitch = { at: 500, blocking: true };
    const { api, state } = fakeApi({ stored: { lastSwitch } });
    await recordInForce(api, true, []);
    expect(state.session.history).toEqual([entry(500, true)]);
  });

  it("holds the last 50 switches", async () => {
    const { api, state } = fakeApi();
    for (let at = 1; at <= 60; at += 1) {
      vi.setSystemTime(at);
      await recordInForce(api, at % 2 === 0, []);
    }
    const history = state.session.history as InForce[];
    expect([history.length, history[0]?.at, history.at(-1)?.at]).toEqual([
      50, 11, 60,
    ]);
  });

  it.each([
    ["install", { installedAt: 1_000 }],
    ["update", {}],
  ])("notes the time of an %s", async (reason, wanted) => {
    const { api, state } = fakeApi();
    await recordInstall(api, reason);
    expect(state.stored).toEqual(wanted);
  });

  it("notes the time of installation once", async () => {
    const { api, state } = fakeApi({ stored: { installedAt: 1 } });
    await recordInstall(api, "install");
    expect(state.stored).toEqual({ installedAt: 1 });
  });
});

// Turning the extension off in the browser's list, a restart and an update all
// clear the memory, and the pages of the time before may not have been blocked.
describe("a record that starts anew", () => {
  async function anew(loadedAt: number, more: Record<string, unknown> = {}) {
    const lastSwitch = { at: 100, blocking: true };
    const fake = fakeApi({ stored: { lastSwitch, ...more }, loadedAt });
    await recordInForce(fake.api, true, []);
    return fake;
  }

  it("does not vouch for a page loaded before it", async () => {
    const { api } = await anew(500);
    expect(await pageLoad(api, 7, host)).toBe("unknown");
  });

  it("vouches for a page loaded from then on", async () => {
    const { api } = await anew(1_000);
    expect(await pageLoad(api, 7, host)).toBe("current");
  });

  it("keeps that start through later switches", async () => {
    const { api } = await anew(500);
    vi.setSystemTime(2_000);
    await recordInForce(api, false, []);
    expect(await pageLoad(api, 7, host)).toBe("stale");
    vi.setSystemTime(3_000);
    await recordInForce(api, true, []);
    expect(await pageLoad(api, 7, host)).toBe("switchedBack");
  });

  it("still offers a page open before installation its reload", async () => {
    const { api } = await anew(500, { installedAt: 600 });
    expect(await pageLoad(api, 7, host)).toBe("early");
  });

  it("knows such a page was left alone once ads are off", async () => {
    const { api } = await anew(500, { installedAt: 600 });
    await recordInForce(api, false, []);
    expect(await pageLoad(api, 7, host)).toBe("current");
  });
});

describe("what switches the browser is recorded", () => {
  // The page is loaded at 2000, after the first start and before any change.
  async function started() {
    const fake = fakeApi({ loadedAt: 2_000 });
    await reconcile(fake.api);
    vi.setSystemTime(3_000);
    return { ...fake, load: () => pageLoad(fake.api, 7, host) };
  }

  it.each([
    ["ads off", { ads: false }],
    ["everything off", { enabled: false }],
    ["a pause", pauseNow()],
    ["its site off", turnSite("example.com", false)],
  ])("%s, and back", async (_name, patch) => {
    const { api, load } = await started();
    expect(await load()).toBe("current");
    await change(api, patch);
    expect(await load()).toBe("stale");
    vi.setSystemTime(4_000);
    await change(api, {
      ads: true,
      enabled: true,
      pausedUntil: 0,
      offSites: [],
    });
    expect(await load()).toBe("switchedBack");
  });

  // The record starts after the installation, so the page is older than both.
  it.each([
    ["ads off", { ads: false }],
    ["everything off", { enabled: false }],
    ["a pause", pauseNow()],
    ["its site off", turnSite("example.com", false)],
  ])("open before installation, %s, and back", async (_name, patch) => {
    const fake = fakeApi({ stored: { installedAt: 900 }, loadedAt: 500 });
    await reconcile(fake.api);
    const load = () => pageLoad(fake.api, 7, host);
    expect(await load()).toBe("early");
    vi.setSystemTime(3_000);
    await change(fake.api, patch);
    expect(await load()).toBe("current");
    vi.setSystemTime(4_000);
    await change(fake.api, {
      ads: true,
      enabled: true,
      pausedUntil: 0,
      offSites: [],
    });
    expect(await load()).toBe("early");
  });

  // The page was open across a restart, and loaded before the last switch.
  it.each([
    ["ads off", { ads: false }],
    ["everything off", { enabled: false }],
    ["a pause", pauseNow()],
    ["its site off", turnSite("example.com", false)],
  ])("older than the last switch, %s, and back", async (_name, patch) => {
    const lastSwitch = { at: 900, blocking: true };
    const fake = fakeApi({ stored: { lastSwitch }, loadedAt: 500 });
    await reconcile(fake.api);
    const load = () => pageLoad(fake.api, 7, host);
    expect(await load()).toBe("unknown");
    vi.setSystemTime(3_000);
    await change(fake.api, patch);
    expect(await load()).toBe("stale");
    vi.setSystemTime(4_000);
    await change(fake.api, {
      ads: true,
      enabled: true,
      pausedUntil: 0,
      offSites: [],
    });
    expect(await load()).toBe("switchedBack");
  });

  // The record starts anew from the pause, which ran out or is still running.
  it.each([
    ["while the extension was off", 6_000],
    ["after it is back", 3_000],
  ])("a pause that ends %s", async (_name, back) => {
    const lastSwitch = { at: 900, blocking: false };
    const stored = { lastSwitch, pausedUntil: 5_000 };
    const open = async (loadedAt: number) => {
      vi.setSystemTime(back);
      const { api } = fakeApi({ stored, loadedAt, enabled: false });
      await reconcile(api);
      vi.setSystemTime(6_000);
      await reconcile(api);
      return pageLoad(api, 7, host);
    };
    expect(await open(500)).toBe("unknown");
    // Loaded during the pause, so it is known to have got the ads.
    expect(await open(950)).toBe("stale");
  });

  // A pause made or ended with ads off records nothing, so the next change that
  // turns ads on must not pass for the end of that pause.
  it("turning ads on after a pause ran out with ads off is a change", async () => {
    const lastSwitch = { at: 900, blocking: false };
    const stored = { lastSwitch, pausedUntil: 5_000 };
    vi.setSystemTime(3_000);
    const { api } = fakeApi({ stored, loadedAt: 500, enabled: false });
    await reconcile(api);
    await change(api, { ads: false }, host);
    vi.setSystemTime(6_000);
    await reconcile(api);
    await change(api, { ads: true }, host);
    expect(await pageLoad(api, 7, host)).toBe("stale");
  });

  it("so is one after a pause that began with ads off, and a restart", async () => {
    const { api, state } = fakeApi({ loadedAt: 1_500 });
    await reconcile(api);
    vi.setSystemTime(2_000);
    await change(api, { ads: false }, host);
    await change(api, pauseNow(), host);
    vi.setSystemTime(Number(state.stored.pausedUntil) + 1_000);
    await reconcile(api);
    state.session = {};
    await reconcile(api);
    vi.setSystemTime(Date.now() + 1_000);
    await change(api, { ads: true }, host);
    expect(await pageLoad(api, 7, host)).toBe("stale");
  });

  it.each([
    ["ran out since the last entry", 100, true, 500, true],
    ["ran out before the last entry", 600, true, 500, undefined],
    ["is still running", 100, true, 5_000, undefined],
    ["ran out with blocking still off", 100, false, 500, undefined],
  ])(
    "marks an entry when a pause %s",
    async (_name, at, blocking, end, mark) => {
      const session = { history: [entry(at, false)] };
      const { api, state } = fakeApi({ session });
      await recordInForce(api, blocking, ["a.com"], end);
      const history = state.session.history as InForce[];
      expect(history.at(-1)?.pauseRanOut).toBe(mark);
    },
  );

  // The record keeps 50 entries, so after 51 switches its start is gone.
  it("still judges an older page once the record's start is dropped", async () => {
    const lastSwitch = { at: 900, blocking: true };
    const { api } = fakeApi({ stored: { lastSwitch }, loadedAt: 500 });
    await reconcile(api);
    for (let switched = 1; switched <= 51; switched += 1) {
      vi.setSystemTime(1_000 + switched);
      await change(api, { ads: switched % 2 === 0 }, host);
    }
    expect(await pageLoad(api, 7, host)).toBe("stale");
  });

  it("an older page is compared with what the record started with", async () => {
    const lastSwitch = { at: 900, blocking: false };
    const { api } = fakeApi({ stored: { lastSwitch }, loadedAt: 500 });
    await reconcile(api);
    expect(await pageLoad(api, 7, host)).toBe("unknown");
  });

  it("a pause that ends by itself", async () => {
    const fake = fakeApi({ loadedAt: 4_000 });
    await reconcile(fake.api);
    vi.setSystemTime(2_000);
    await change(fake.api, { pausedUntil: 5_000 });
    vi.setSystemTime(6_000);
    await reconcile(fake.api);
    expect(await pageLoad(fake.api, 7, host)).toBe("stale");
  });

  it("when the browser can record nothing, the choice still applies", async () => {
    const { api, state } = fakeApi();
    state.faults.add("setSession");
    expect(await change(api, { ads: false })).toBe("switched");
    expect(state.enabled).toBe(false);
  });
});

// Every sequence of up to five steps, one of them the load of the page, is
// judged against what was really in force when the page loaded:
// - zero is never called normal on a page not filtered as chosen now;
// - a page loaded after the record started is offered a reload exactly when
//   what it got differs from the choice now, and is never "unknown", which would
//   leave the popup to guess from the changes made in it;
// - an older page is offered none unless it got the other choice;
// - switching something and back never adds an offer;
// - the popup shows the same offer when it is closed and opened again, also
//   right after a change made in it.
// One case is left out, an accepted limit: on an older page a change made in the
// popup may offer a reload the page does not need. The moment between the
// extension starting and its record, and the one after installation, are not
// modelled.
describe("what the popup says after any sequence of steps", () => {
  const installed = 10_000;
  const site = "example.com";
  const switches: [string, (before: Settings) => Partial<Settings>][] = [
    ["ads", ({ ads }) => ({ ads: !ads })],
    ["master", ({ enabled }) => ({ enabled: !enabled })],
    [
      "site",
      (before) => {
        const patch = turnSite(site, before.offSites.length > 0) as (
          settings: Settings,
        ) => Partial<Settings>;
        return patch(before);
      },
    ],
    ["pause", (before) => (isPaused(before) ? resumeNow : pauseNow())],
  ];
  const steps = [
    ...switches.map(([name]) => name),
    "pause ends",
    "extension off",
    "extension on",
    "browser restart",
    "load",
  ];

  type World = {
    on: boolean;
    page: { at: number; got: boolean } | undefined;
    /** A change was made in the popup since the record started. */
    changed: boolean;
    /** What was in force then, before any such change. */
    startedWith: boolean;
  };

  it.each([
    ["before", { at: 100, got: false }],
    ["after", undefined],
  ])(
    "page loaded %s installation or later",
    async (_name, page) => {
      vi.setSystemTime(installed);
      const fake = fakeApi({ stored: { installedAt: installed } });
      const { api, state } = fake;
      let world: World = {
        on: true,
        page,
        changed: false,
        startedWith: true,
      };
      api.scripting.executeScript = (async () => [
        { result: world.page?.at },
      ]) as unknown as typeof api.scripting.executeScript;
      await reconcile(api);
      /** What the rules in force do to a page of the host. */
      const filtered = () =>
        state.enabled &&
        covering((state.stored.offSites ?? []) as string[], host).length === 0;
      const later = () => vi.setSystemTime(Date.now() + 1_000);
      const save = () => ({
        now: Date.now(),
        world: { ...world },
        browser: structuredClone({
          stored: state.stored,
          session: state.session,
          enabled: state.enabled,
          dynamic: state.dynamic,
          sessionRules: state.sessionRules,
          alarm: state.alarm,
        }),
      });
      const restore = (saved: ReturnType<typeof save>) => {
        vi.setSystemTime(saved.now);
        world = { ...saved.world };
        Object.assign(state, structuredClone(saved.browser));
      };

      /** Takes one step; false when it cannot be taken now. */
      async function take(step: string): Promise<boolean> {
        later();
        const settings = await readSettings(api);
        const patch: Patch | undefined = switches.find(
          ([name]) => name === step,
        )?.[1];
        if (patch) {
          if (!world.on) return false;
          await change(api, patch, host);
          world.changed = true;
        } else if (step === "pause ends") {
          if (!isPaused(settings)) return false;
          vi.setSystemTime(settings.pausedUntil + 1_000);
          if (!world.on) return true;
          await reconcile(api);
          if (!world.changed) world.startedWith = filtered();
        } else if (step === "extension off") {
          if (!world.on) return false;
          world.on = false;
        } else if (step === "load") {
          if (world.page) return false;
          world.page = { at: Date.now(), got: world.on && filtered() };
        } else {
          if (world.on !== (step === "browser restart")) return false;
          world.on = true;
          state.session = {};
          await reconcile(api);
          world.changed = false;
          world.startedWith = filtered();
        }
        return true;
      }

      const broken: string[] = [];
      const offered = async () =>
        ["stale", "early"].includes(await pageLoad(api, 7, host));
      async function judge(path: string[]) {
        const { page } = world;
        if (!world.on || !page) return;
        const load = await pageLoad(api, 7, host);
        const offer = load === "stale" || load === "early";
        const wanted = filtered();
        const older =
          page.at >= installed && page.at < (state.session.since as number);
        const limit = world.changed && wanted !== world.startedWith;
        const report = (rule: string) =>
          broken.push(`${rule}: ${path.join(", ")} -> ${load}`);
        if (wanted && !page.got && load === "current") report("called normal");
        if (!older && (load === "unknown" || offer !== (page.got !== wanted))) {
          report("wrong offer");
        }
        if (older && offer && page.got === wanted && !limit) {
          report("unneeded offer");
        }
        // Opening the popup brings the browser to the stored choice.
        await reconcile(api);
        if ((await offered()) !== offer) report("offer differs on reopening");
        for (const [name, patch] of switches) {
          const saved = save();
          later();
          const made = await change(api, patch, host);
          // Where the load is not known, the open popup goes by its own change.
          const shown =
            (await offered()) ||
            (made === "switched" &&
              (await pageLoad(api, 7, host)) === "unknown");
          await reconcile(api);
          if ((await offered()) !== shown) {
            report(`offer after ${name} differs on reopening`);
          }
          restore(saved);
        }
        const paused = isPaused(await readSettings(api));
        for (const [name, patch] of switches) {
          // Under a pause, another switch and back does not end where it began.
          if (offer || (paused && name !== "pause")) continue;
          const saved = save();
          later();
          await change(api, patch, host);
          later();
          await change(api, patch, host);
          if (await offered()) report(`offer left by ${name} and back`);
          restore(saved);
        }
      }

      // The same state, whatever the clock reads, is walked once.
      const walked = new Map<string, number>();
      const stateNow = () => {
        const text = JSON.stringify([
          state.stored,
          state.session,
          state.enabled,
          world,
          // A pause that ran out can leave everything else as it was.
          Number(state.stored.pausedUntil) > Date.now(),
        ]);
        const times = [...new Set(text.match(/\d{3,}/g))].sort(
          (a, b) => Number(a) - Number(b),
        );
        return text.replace(/\d{3,}/g, (at) => String(times.indexOf(at)));
      };
      async function walk(path: string[], left: number) {
        await judge(path);
        if (left === 0) return;
        for (const step of steps) {
          const saved = save();
          if (await take(step)) {
            const key = stateNow();
            if ((walked.get(key) ?? -1) < left) {
              walked.set(key, left);
              await walk([...path, step], left - 1);
            }
          }
          restore(saved);
        }
      }
      await walk([], 5);

      expect(broken.slice(0, 5)).toEqual([]);
      expect(walked.size).toBeGreaterThan(500);
    },
    60_000,
  );
});
