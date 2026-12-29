// Whether the page of a tab was loaded under the choice that holds now. The
// browser does not say what it did to a loaded page, so what was in force is
// recorded at each switch and compared with the time the page was loaded.
//
// The record names sites that were turned off, so it is kept in memory only.
// The disk holds the time of the last switch and whether ads were blocked from
// then on, which covers the pages the browser brings back after a restart.
//
// A record that starts anew does not tell what was in force before it started:
// the extension may have been turned off in the browser's list. A page loaded
// before then is never said to have been blocked as chosen.
import type { Api } from "./settings.ts";
import { covering } from "./site.ts";

/** What was in force from `at` until the next entry. */
export type InForce = {
  at: number;
  blocking: boolean;
  offSites: string[];
  /** It came into force because a pause ran out, not by a change. */
  pauseRanOut?: true;
};

export type PageLoad =
  /** Blocked, or left alone, as chosen now ever since it was loaded. */
  | "current"
  /** Loaded under the other choice. */
  | "stale"
  /** Loaded before the extension was installed, and to be blocked now. */
  | "early"
  /** As chosen now when it was loaded, with a time in between that was not. */
  | "switchedBack"
  | "unknown";

const kept = 50;

async function readHistory(api: Api): Promise<InForce[] | undefined> {
  const { history } = await api.storage.session.get("history");
  return history as InForce[] | undefined;
}

/** Adds what is in force now to the record, if it differs from its end. */
export async function recordInForce(
  api: Api,
  blocking: boolean,
  offSites: string[],
  pausedUntil = 0,
): Promise<void> {
  const stored = await readHistory(api);
  let history = stored;
  if (!history) {
    const { lastSwitch } = await api.storage.local.get("lastSwitch");
    // Nothing switched since then, so the sites that are off now were off.
    history = lastSwitch
      ? [{ ...(lastSwitch as Omit<InForce, "offSites">), offSites }]
      : [];
  }
  const last = history.at(-1);
  if (
    last?.blocking !== blocking ||
    [...last.offSites].sort().join() !== [...offSites].sort().join()
  ) {
    const at = Date.now();
    const ranOut =
      blocking && !!last && last.at < pausedUntil && pausedUntil <= at;
    const entry: InForce = {
      at,
      blocking,
      offSites,
      ...(ranOut && { pauseRanOut: true }),
    };
    history = [...history, entry].slice(-kept);
    await api.storage.local.set({ lastSwitch: { at, blocking } });
  }
  if (history !== stored) {
    await api.storage.session.set({
      history,
      ...(!stored && { since: Date.now() }),
    });
  }
}

// What a page older than the record is compared with: what was in force when the
// record started, so that a change made from then on is judged as for any page.
// A pause that was running then and ran out before any change is not one: what
// the page got before the pause is not known.
function startOf(history: InForce[], since: number): number {
  const found = Math.max(
    history.findLastIndex((entry) => entry.at <= since),
    0,
  );
  return history[found + 1]?.pauseRanOut ? found + 1 : found;
}

/** Notes the time of installation, once. */
export async function recordInstall(api: Api, reason: string): Promise<void> {
  if (reason !== "install") return;
  const { installedAt } = await api.storage.local.get("installedAt");
  if (installedAt === undefined) {
    await api.storage.local.set({ installedAt: Date.now() });
  }
}

/** How long a page may take to say when it was loaded. */
const answerWithin = 500;

// `performance.timeOrigin` runs on a clock that can drift from `Date.now()`,
// which the record is written with. This one does not.
const navigationStart = () => performance.timing.navigationStart;

async function loadedAt(api: Api, tabId: number): Promise<number | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const frames = await Promise.race([
      api.scripting.executeScript({
        target: { tabId },
        // A page that is still loading answers at once.
        injectImmediately: true,
        func: navigationStart,
      }),
      // A page that is stuck must not hold the popup back.
      new Promise<[]>((done) => {
        timer = setTimeout(() => done([]), answerWithin);
      }),
    ]);
    return frames[0]?.result || undefined;
  } catch (error) {
    // An error page, among others, takes no script.
    console.error(error);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export async function pageLoad(
  api: Api,
  tabId: number | undefined,
  host: string,
): Promise<PageLoad> {
  if (tabId === undefined) return "unknown";
  try {
    const history = await readHistory(api);
    const now = history?.at(-1);
    const loaded = await loadedAt(api, tabId);
    if (!history || !now || loaded === undefined) return "unknown";
    const blocks = (entry: InForce) =>
      entry.blocking && covering(entry.offSites, host).length === 0;
    const wanted = blocks(now);
    const { since } = await api.storage.session.get("since");
    const vouched =
      typeof since === "number" && loaded < since ? "unknown" : "current";
    const { installedAt } = await api.storage.local.get("installedAt");
    if (typeof installedAt === "number" && loaded < installedAt) {
      // It loaded unblocked, however new the record is.
      return wanted ? "early" : "current";
    }
    const from = history.findLastIndex((entry) => entry.at <= loaded);
    const first =
      from < 0 && vouched === "unknown"
        ? startOf(history, since as number)
        : from;
    const then = history[first];
    if (!then) return "unknown";
    if (blocks(then) !== wanted) return "stale";
    return history.slice(first).every((entry) => blocks(entry) === wanted)
      ? vouched
      : "switchedBack";
  } catch (error) {
    console.error(error);
    return "unknown";
  }
}
