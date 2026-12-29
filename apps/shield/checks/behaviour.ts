// Runs the built extension in Chrome and in Edge and checks what a person would
// see: what is blocked, the number in the popup and on the icon, the switches,
// a browser restart and an extension update.
//
//   node checks/behaviour.ts [--browser chrome|edge]
//
// It needs a build and both browsers, and opens them without a window, each
// with a new profile that it removes.
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { Browser, BrowserName, Page } from "../rules/browser.ts";
import {
  app,
  clickButton,
  clickSwitch,
  closePopup,
  fromServiceWorker,
  loaded,
  openPopup,
  pause,
  server,
  start,
  textOf,
  until,
  worker,
} from "./drive.ts";

const testPage = "http://news.test/ads.html";
// Two hosts of one site, and a host of another under the same suffix.
const hostA = "http://a.example.com.vn/ads.html?ads=3";
const hostB = "http://b.example.com.vn/ads.html?ads=2";
const otherSite = "http://other.com.vn/ads.html?ads=4";
// The test page lists its outcomes in the order of their text.
const outcomes = (ads: string) => [ads, "10 ordinary loaded"].sort().join(", ");
const allLoaded = (ads: number) => outcomes(`${ads} ad loaded`);
const allBlocked = (ads: number) => outcomes(`${ads} ad blocked`);
let failures = 0;

function expect(what: string, got: unknown, wanted: unknown): void {
  const ok = JSON.stringify(got) === JSON.stringify(wanted);
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? "ok  " : "FAIL"} ${what}: ${JSON.stringify(got)}${ok ? "" : `, wanted ${JSON.stringify(wanted)}`}`,
  );
}

/** What the popup says, as a few facts. */
async function facts(popup: Page) {
  const text = await textOf(popup);
  return {
    title:
      (await popup.evaluate<string>(
        "document.querySelector('.status-title').innerText",
      )) ?? "",
    count: /Blocked on this page: ([\d,]+) ad requests?\./.exec(text)?.[1],
    switches: await popup.evaluate<string[]>(
      `[...document.querySelectorAll('[role="switch"]')].map((input) =>
         [...input.labels].map((l) => l.innerText).join("").trim()
         + (input.checked ? ": on" : ": off"))`,
    ),
    reload: text.includes("Reload page"),
    failed: text.includes("The change was not saved"),
  };
}

/**
 * A request from the test page that only an exception lets through: it matches
 * the exception, and is blocked once that rule is switched off.
 */
async function exceptedRequest(page: Page): Promise<string> {
  const found = await page.evaluate<string | null>(`(async () => {
    const api = chrome.declarativeNetRequest;
    const rules = await (await fetch("/rules/ads.json")).json();
    for (const { id, action, condition } of rules) {
      const { urlFilter, requestDomains, resourceTypes, excludedResourceTypes } = condition;
      if (action.type !== "allow") continue;
      if (condition.initiatorDomains || condition.domainType === "firstParty") continue;
      if (resourceTypes ? !resourceTypes.includes("image") : excludedResourceTypes?.includes("image")) continue;
      const named = /^\\|\\|([a-z0-9.-]+)(\\/[A-Za-z0-9._\\/-]*)?/.exec(urlFilter ?? "");
      const addresses = [
        ...(requestDomains ?? []).map((host) => host + "/allowed.png"),
        ...(named ? [named[1] + (named[2] ?? "/") + (named[2]?.endsWith(".png") ? "" : "x.png")] : []),
      ];
      for (const address of addresses) {
        if (/\\.(app|dev|page)\\//.test(address)) continue;
        const request = { url: "http://" + address, initiator: "http://news.test", type: "image", tabId: 1 };
        const matches = async () => (await api.testMatchOutcome(request)).matchedRules.map((r) => r.ruleId);
        if (!(await matches()).includes(id)) continue;
        await api.updateStaticRules({ rulesetId: "ads", disableRuleIds: [id] });
        const without = await matches();
        await api.updateStaticRules({ rulesetId: "ads", enableRuleIds: [id] });
        if (without.some((other) => rules.find((r) => r.id === other)?.action.type === "block")) {
          return request.url;
        }
      }
    }
    return null;
  })()`);
  if (!found) throw new Error("No excepted request was found in the ruleset.");
  return found;
}

const load = async (browser: Browser, path: string) =>
  (await browser.send<{ id: string }>("Extensions.loadUnpacked", { path })).id;

// The browser runs the hook that notes the installation a moment after it, and
// a page loaded in between counts as open before it.
const installNoted = async (browser: Browser, id: string) => {
  const background = await worker(browser, id);
  await until(
    "the time of installation",
    () =>
      background.evaluate<boolean>(
        "chrome.storage.local.get('installedAt').then((s) => 'installedAt' in s)",
      ),
    Boolean,
  );
};

const rulesets = async (browser: Browser, id: string) =>
  (await worker(browser, id)).evaluate<string[]>(
    "chrome.declarativeNetRequest.getEnabledRulesets()",
  );

/** Presses a control of the popup and waits for what it says then. */
async function press(popup: Page, label: string, then: string): Promise<void> {
  const isSwitch = await popup.evaluate<boolean>(
    `![...document.querySelectorAll("button")].some((b) =>
       b.innerText.includes(${JSON.stringify(label)}))`,
  );
  await (isSwitch ? clickSwitch : clickButton)(popup, label);
  await until(
    then,
    () => textOf(popup),
    (text) => text.includes(then),
  );
}

async function reloadTab(tab: Page, url: string): Promise<string> {
  await tab.evaluate(
    `document.body.dataset.done = ""; location.assign(${JSON.stringify(url)})`,
  );
  await pause(300);
  return loaded(tab);
}

/** The number on the icon needs a permission the extension must not have. */
async function icon(
  name: BrowserName,
  built: string,
  folder: string,
  extra: string,
) {
  const probe = join(folder, "with-feedback");
  cpSync(built, probe, { recursive: true });
  const file = join(probe, "manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.permissions.push("declarativeNetRequestFeedback");
  writeFileSync(file, JSON.stringify(manifest));
  const web = await server();
  const browser = start(name, web.port, {});
  try {
    const id = await load(browser, probe);
    const background = await worker(browser, id);
    const tab = await browser.open(`${testPage}?extra=${extra}`);
    // Says whether a missing number is the icon or the blocking.
    expect(
      "what the first tab loaded",
      await loaded(tab),
      "1 extra loaded, 10 ad blocked, 10 ordinary loaded",
    );
    const second = await browser.open(`${testPage}?ads=3`);
    await loaded(second);
    const badge = (address: string) =>
      background.evaluate<string>(
        `chrome.tabs.query({}).then((tabs) => chrome.action.getBadgeText(
           { tabId: tabs.find((t) => t.url?.startsWith(${JSON.stringify(address)})).id }))`,
      );
    const reads = async (what: string, address: string, wanted: string) =>
      expect(
        what,
        await until(
          what,
          () => badge(address),
          (text) => text === wanted,
        ).catch(() => badge(address)),
        wanted,
      );
    await reads(
      "icon, 10 ads and one excepted request",
      `${testPage}?extra`,
      "10",
    );
    await reads("icon, second tab", `${testPage}?ads=3`, "3");
    await reloadTab(tab, `${testPage}?extra=${extra}`);
    await reads("icon after a reload", `${testPage}?extra`, "10");
    // A list rule for this site adds a header instead of blocking. Its matches
    // would raise the icon above the popup, so the ruleset leaves it out.
    const own = [1, 2, 3].map((n) => `extra=http://baomoi.com/${n}.png`);
    const listed = `http://baomoi.com/ads.html?ads=3&${own.join("&")}`;
    const site = await browser.open(listed);
    await loaded(site);
    await reads("icon on a site with a header rule, 3 ads", listed, "3");
    const itsPopup = await openPopup(browser, id, site);
    expect("popup there", (await facts(itsPopup)).count, "3");
    await closePopup(browser, itsPopup);
    const a = await browser.open(hostA);
    await loaded(a);
    const b = await browser.open(hostB);
    await loaded(b);
    const other = await browser.open(otherSite);
    await loaded(other);
    await reads("icon on a host of the site, 3 ads", hostA, "3");
    let control = await openPopup(browser, id, a);
    await press(control, "Block on example.com.vn", "Off on example.com.vn");
    await reads("icon with the site off, before a reload", hostA, "");
    await reads("icon on its other host, not reloaded", hostB, "");
    await reads("icon on another site", otherSite, "4");
    await press(control, "Turn on for this site", "Blocking ads only");
    await reads("icon once the site is on again", hostA, "3");
    await reads("and on its other host", hostB, "2");
    await press(control, "Block on example.com.vn", "Off on example.com.vn");
    await closePopup(browser, control);
    await reloadTab(a, hostA);
    await reads(
      "icon after a reload with the site off: nothing let through is counted",
      hostA,
      "",
    );
    control = await openPopup(browser, id, other);
    await press(control, "Pause for", "Paused until");
    await reads("icon on another site during a pause", otherSite, "");
    await press(control, "Resume now", "Blocking ads only");
    await reads("icon once resumed", otherSite, "4");
    await reads("icon of the site that is off, still none", hostA, "");
    await closePopup(browser, control);
    await tab.evaluate("location.assign('http://news.test/plain')");
    await reads("icon on a page without ads", "http://news.test/plain", "");
    const popup = await openPopup(browser, id, second);
    await clickSwitch(popup, "Block ads");
    await until(
      "off",
      () => textOf(popup),
      (t) => t.includes("Nothing is being"),
    );
    await reads("icon once ads are off", `${testPage}?ads=3`, "");
  } finally {
    await browser.close();
    web.close();
  }
}

/** What is stored and held for the site switch and the pause. */
const choices = (page: Page) =>
  page.evaluate<{
    sites: string[];
    rules: number;
    workerRules: number;
    pausedUntil: number;
    alarm: number | null;
  }>(`(async () => {
    const stored = await chrome.storage.local.get(["offSites", "pausedUntil"]);
    const api = chrome.declarativeNetRequest;
    return {
      sites: stored.offSites ?? [],
      rules: (await api.getDynamicRules()).length,
      workerRules: (await api.getSessionRules()).length,
      pausedUntil: stored.pausedUntil ?? 0,
      alarm: (await chrome.alarms.get("pause"))?.scheduledTime ?? null,
    };
  })()`);

async function siteSwitch(browser: Browser, id: string): Promise<void> {
  console.log(" the site switch");
  // The ads switch was left off above.
  let tab = await browser.open(testPage);
  let popup = await openPopup(browser, id, tab);
  await press(popup, "Block ads", "Blocking ads only");
  await closePopup(browser, popup);
  const a = await browser.open(hostA);
  expect("a.example.com.vn", await loaded(a), allBlocked(3));
  popup = await openPopup(browser, id, a);
  await press(popup, "Block on example.com.vn", "Off on example.com.vn");
  expect("off for the site", await facts(popup), {
    title: "Off on example.com.vn",
    switches: ["Shield on everywhere: on"],
    reload: true,
    failed: false,
  });
  await closePopup(browser, popup);
  expect("a.example.com.vn, reloaded", await reloadTab(a, hostA), allLoaded(3));
  const b = await browser.open(hostB);
  expect("b.example.com.vn", await loaded(b), allLoaded(2));
  tab = await browser.open(otherSite);
  expect("other.com.vn", await loaded(tab), allBlocked(4));
  popup = await openPopup(browser, id, b);
  expect("popup on b", (await facts(popup)).title, "Off on example.com.vn");
  await closePopup(browser, popup);
  const local = await browser.open("http://localhost/plain");
  expect(
    "a service worker, site on",
    await fromServiceWorker(local),
    "blocked",
  );
  popup = await openPopup(browser, id, local);
  await press(popup, "Block on localhost", "Off on localhost");
  expect(
    "a service worker, site off",
    await fromServiceWorker(local),
    "loaded",
  );
  await press(popup, "Turn on for this site", "Blocking ads only");
  expect("and on again", await fromServiceWorker(local), "blocked");

  console.log(" master switch, pause and site off together");
  await closePopup(browser, popup);
  popup = await openPopup(browser, id, a);
  const step = async (label: string, then: string) => {
    await press(popup, label, then);
    expect(`"${label}"`, (await facts(popup)).title.startsWith(then), true);
  };
  await step("Shield on everywhere", "Off everywhere");
  await step("Turn on everywhere", "Off on example.com.vn");
  await step("Pause for", "Paused until");
  await step("Resume now", "Off on example.com.vn");
  await step("Turn on for this site", "Blocking ads only");
  await step("Pause for", "Paused until");
  await step("Resume now", "Blocking ads only");
  await step("Block on example.com.vn", "Off on example.com.vn");
  await step("Shield on everywhere", "Off everywhere");
  await step("Turn on everywhere", "Off on example.com.vn");
  await closePopup(browser, popup);
}

/** The name, or the state, each kind of address gets. */
async function siteNames(
  browser: Browser,
  id: string,
  name: BrowserName,
  folder: string,
): Promise<void> {
  console.log(" names of sites");
  const file = join(folder, "page.html");
  writeFileSync(file, "<!doctype html><title>A file</title>");
  for (const [address, site] of [
    ["http://deep.sub.example.org/plain", "example.org"],
    // A host written with its closing dot is the same site.
    ["http://dotted.example.org./plain", "example.org"],
    ["http://shop.example.com.vn/plain", "example.com.vn"],
    ["http://192.168.1.20/plain", "192.168.1.20"],
    ["http://[::1]/plain", "[::1]"],
    ["http://localhost/plain", "localhost"],
    ["http://com.vn/plain", "com.vn"],
  ] as const) {
    const tab = await browser.open(address);
    const popup = await openPopup(browser, id, tab);
    const { title, switches } = await facts(popup);
    const off = site === "example.com.vn";
    expect(
      address,
      off ? title : switches[0],
      off ? `Off on ${site}` : `Block on ${site}: on`,
    );
    await closePopup(browser, popup);
  }
  // An address that stands for one host only is off for that host only.
  for (const [own, site, other] of [
    ["http://com.vn/", "com.vn", "http://news.com.vn/"],
    ["http://192.168.1.20/", "192.168.1.20", "http://192.168.1.21/"],
    ["http://[::1]/", "[::1]", "http://news.test/"],
  ] as const) {
    const tab = await browser.open(`${own}ads.html?ads=2`);
    await loaded(tab);
    let popup = await openPopup(browser, id, tab);
    await press(popup, `Block on ${site}`, `Off on ${site}`);
    await closePopup(browser, popup);
    expect(
      `${own} off`,
      await reloadTab(tab, `${own}ads.html?ads=2`),
      allLoaded(2),
    );
    const next = await browser.open(`${other}ads.html?ads=2`);
    expect(`${other} still on`, await loaded(next), allBlocked(2));
    popup = await openPopup(browser, id, tab);
    await press(popup, "Turn on for this site", "Blocking ads only");
    await closePopup(browser, popup);
  }
  for (const address of [`${name}://extensions/`, pathToFileURL(file).href]) {
    const tab = await browser.open(address);
    const popup = await openPopup(browser, id, tab);
    expect(
      address.startsWith("file") ? "a file page" : address,
      (await facts(popup)).title,
      "Cannot run on this page",
    );
    await closePopup(browser, popup);
  }
}

const applyTitle = "Reload to apply the change";
const blockTitle = "Reload to block ads on this page";
const normal = "so this is normal";
const soFar = "Nothing blocked on this page so far.";

/** What the popup of a tab says about loading the page again. */
async function offer(browser: Browser, id: string, tab: Page) {
  const popup = await openPopup(browser, id, tab);
  const text = await textOf(popup);
  await closePopup(browser, popup);
  return {
    offer: [applyTitle, blockTitle].find((title) => text.includes(title)),
    button: text.includes("Reload page"),
    normal: text.includes(normal),
  };
}
const none = { offer: undefined, button: false };
const owed = { offer: applyTitle, button: true, normal: false };

/** Presses controls in the popup of a tab, then closes it. */
async function choose(
  browser: Browser,
  id: string,
  tab: Page,
  ...steps: [label: string, then: string][]
): Promise<void> {
  const popup = await openPopup(browser, id, tab);
  for (const [label, then] of steps) await press(popup, label, then);
  await closePopup(browser, popup);
}

/**
 * A page loaded before the choice of now applied to it, in a browser of its
 * own, where the test page is open before the extension is installed.
 */
async function reloadOffer(
  name: BrowserName,
  extension: string,
): Promise<void> {
  console.log(" the reload offer");
  const web = await server();
  const browser = start(name, web.port, {});
  try {
    const early = await browser.open(testPage);
    expect("open before installation", await loaded(early), allLoaded(10));
    await pause(1000);
    const id = await load(browser, extension);
    await installNoted(browser, id);
    const before = { offer: blockTitle, button: true, normal: false };
    expect("its popup", await offer(browser, id, early), before);
    expect("opened again", await offer(browser, id, early), before);
    let popup = await openPopup(browser, id, early);
    expect(
      "it does not call the page normal",
      (await textOf(popup)).includes(soFar),
      true,
    );
    await closePopup(browser, popup);
    // A request the page makes now is blocked, and the offer is still there.
    await early.evaluate("new Image().src = 'http://adnxs.com/late.png'");
    await pause(500);
    popup = await openPopup(browser, id, early);
    expect(
      "a count beside the offer",
      [(await facts(popup)).count, (await textOf(popup)).includes(blockTitle)],
      ["1", true],
    );
    // It was never filtered, so ads off leaves it nothing to apply. Read in
    // the popup that made the change.
    for (const [label, then, offered] of [
      ["Block ads", "Nothing is being blocked", false],
      ["Block ads", "Blocking ads only", true],
    ] as const) {
      await press(popup, label, then);
      const text = await textOf(popup);
      expect(
        `${then}: offered`,
        [text.includes("Reload page"), text.includes(blockTitle)],
        [offered, offered],
      );
    }
    await early.evaluate("document.body.dataset.done = ''");
    await clickButton(popup, "Reload page");
    await pause(500);
    expect("after Reload page", await loaded(early), allBlocked(10));
    popup = await openPopup(browser, id, early);
    expect("10 counted", (await facts(popup)).count, "10");
    expect("and no offer", (await facts(popup)).reload, false);
    await closePopup(browser, popup);

    console.log("  ads off, reload, ads on");
    const tab = await browser.open(`${testPage}?for=offer`);
    await loaded(tab);
    await choose(browser, id, tab, ["Block ads", "Nothing is being blocked"]);
    expect("off, not yet reloaded", await offer(browser, id, tab), owed);
    expect(
      "reloaded with ads off",
      await reloadTab(tab, `${testPage}?for=offer`),
      allLoaded(10),
    );
    expect("no offer then", await offer(browser, id, tab), {
      ...none,
      normal: false,
    });
    await choose(browser, id, tab, ["Block ads", "Blocking ads only"]);
    expect("on again, opened again", await offer(browser, id, tab), owed);
    popup = await openPopup(browser, id, tab);
    await tab.evaluate("document.body.dataset.done = ''");
    await clickButton(popup, "Reload page");
    await pause(500);
    expect("10 of 10 blocked", await loaded(tab), allBlocked(10));
    expect("and the offer is gone", await offer(browser, id, tab), {
      ...none,
      normal: false,
    });

    console.log("  changed back, two tabs, leaving the page");
    const plain = "http://news.test/plain";
    const first = await browser.open(plain);
    const second = await browser.open(`${plain}?second`);
    expect("a page without ads", await offer(browser, id, first), {
      ...none,
      normal: true,
    });
    for (const [off, then, back, restored] of [
      ["Block ads", "Nothing is being", "Block ads", "Blocking ads only"],
      ["Block on", "Off on", "Turn on for this site", "Blocking ads only"],
      [
        "Shield on everywhere",
        "Off everywhere",
        "Turn on everywhere",
        "Blocking ads only",
      ],
      ["Pause for", "Paused until", "Resume now", "Blocking ads only"],
    ] as const) {
      await choose(browser, id, first, [off, then]);
      expect(`${off}: first tab`, await offer(browser, id, first), owed);
      expect(`${off}: second tab`, await offer(browser, id, second), owed);
      await choose(browser, id, first, [back, restored]);
      // No offer, and not called normal either: it could have asked for ads.
      expect(`${off}: changed back`, await offer(browser, id, first), {
        ...none,
        normal: false,
      });
    }
    await choose(browser, id, first, ["Block ads", "Nothing is being"]);
    await reloadTab(second, `${plain}?second`).catch(() => undefined);
    await second.evaluate("location.reload()");
    await pause(500);
    expect("the reloaded tab owes nothing", await offer(browser, id, second), {
      ...none,
      normal: false,
    });
    expect("the other still does", await offer(browser, id, first), owed);
    await first.evaluate(`history.pushState({}, "", "/plain?inside")`);
    expect(
      "an address changed in place",
      await offer(browser, id, first),
      owed,
    );
    await first.evaluate(`location.assign("${plain}?next")`);
    await pause(500);
    expect("another page", await offer(browser, id, first), {
      ...none,
      normal: false,
    });

    console.log("  the service worker stopped in between");
    const stopped = (
      await browser.send<{
        targetInfos: { targetId: string; url: string; type: string }[];
      }>("Target.getTargets", { filter: [{}] })
    ).targetInfos.find(
      (t) => t.type === "service_worker" && t.url.includes(id),
    );
    if (stopped) {
      await browser.send("Target.closeTarget", { targetId: stopped.targetId });
    }
    expect("there was a worker to stop", !!stopped, true);
    await choose(browser, id, first, ["Block ads", "Blocking ads only"]);
    expect(
      "the offer for the page loaded with ads off",
      await offer(browser, id, first),
      owed,
    );

    console.log("  a page that loads while the change is being applied");
    const busy = await browser.open(`${testPage}?for=meanwhile`);
    await loaded(busy);
    popup = await openPopup(browser, id, busy);
    await popup.evaluate(
      `const real = chrome.declarativeNetRequest.updateEnabledRulesets;
       chrome.declarativeNetRequest.updateEnabledRulesets = (options) =>
         new Promise((done) => setTimeout(done, 3000)).then(() =>
           real.call(chrome.declarativeNetRequest, options))`,
    );
    await clickSwitch(popup, "Block ads");
    expect(
      "it loads under the choice before",
      await reloadTab(busy, `${testPage}?for=meanwhile`),
      allBlocked(10),
    );
    await until(
      "off",
      () => textOf(popup),
      (text) => text.includes("Nothing is being blocked"),
    );
    expect(
      "and is owed a reload",
      (await textOf(popup)).includes(applyTitle),
      true,
    );
    await press(popup, "Block ads", "Blocking ads only");
    await closePopup(browser, popup);

    console.log("  a pause that ends by itself");
    const paused = await browser.open(`chrome-extension://${id}/manifest.json`);
    const end = Date.now() + 6000;
    await paused.evaluate(`chrome.storage.local.set({ pausedUntil: ${end} })`);
    // The popup brings the browser to the stored pause.
    const during = await browser.open(`${testPage}?for=pause-end`);
    await choose(browser, id, during);
    expect(
      "loaded during the pause",
      await reloadTab(during, `${testPage}?for=pause-end`),
      allLoaded(10),
    );
    await pause(Math.max(0, end - Date.now()) + 1000);
    expect("after it ended", await offer(browser, id, during), owed);
  } finally {
    await browser.close();
    web.close();
  }
}

/**
 * A page loaded while the extension was turned off in the browser's list, in a
 * browser of its own, so that the browser still gives the popup its counts.
 */
async function turnedOff(name: BrowserName, extension: string): Promise<void> {
  console.log(" turned off in the browser's list of extensions");
  const web = await server();
  const browser = start(name, web.port, {});
  try {
    const id = await load(browser, extension);
    await installNoted(browser, id);
    await pause(1000);
    const list = await browser.open(`${name}://extensions/`);
    const enable = (on: boolean) =>
      list.evaluate(`chrome.management.setEnabled("${id}", ${on})`);
    await enable(false);
    await pause(1000);
    const unguarded = await browser.open(testPage);
    expect("loaded while it is off", await loaded(unguarded), allLoaded(10));
    await enable(true);
    // It starts its record anew by itself, a moment after it is turned on.
    const background = await worker(browser, id);
    await until(
      "the new record",
      () =>
        background.evaluate<boolean>(
          "chrome.storage.session.get('since').then((s) => 'since' in s)",
        ),
      Boolean,
    );
    // Opened before any popup, so that the extension has to see to it alone.
    const back = await browser.open("http://news.test/plain");
    let popup = await openPopup(browser, id, unguarded);
    const text = await textOf(popup);
    expect(
      "that page: nothing blocked so far, not called normal, no offer",
      [soFar, normal, "Reload page"].map((part) => text.includes(part)),
      [true, false, false],
    );
    await closePopup(browser, popup);
    expect("a page loaded once it is back", await offer(browser, id, back), {
      ...none,
      normal: true,
    });
    expect(
      "after the user reloads",
      await reloadTab(unguarded, testPage),
      allBlocked(10),
    );
    popup = await openPopup(browser, id, unguarded);
    expect("10 counted then", (await facts(popup)).count, "10");
    await closePopup(browser, popup);
  } finally {
    await browser.close();
    web.close();
  }
}

/** A name that a wider site which is off covers, and the ads switch off. */
async function coveredAndAdsOff(browser: Browser, id: string): Promise<void> {
  console.log(" a host that a wider site covers");
  for (const [wide, name, narrow] of [
    ["localhost", "localhost", "app.localhost"],
    ["console.aws.amazonaws.com", "amazonaws.com", "bucket.s3.amazonaws.com"],
  ] as const) {
    const above = await browser.open(`http://${wide}/ads.html?ads=2`);
    await loaded(above);
    let popup = await openPopup(browser, id, above);
    await press(popup, `Block on ${name}`, `Off on ${name}`);
    await closePopup(browser, popup);
    const under = `http://${narrow}/ads.html?ads=3`;
    const tab = await browser.open(under);
    expect(`${narrow} is let through`, await loaded(tab), allLoaded(3));
    popup = await openPopup(browser, id, tab);
    expect("and says so", (await facts(popup)).title, `Off on ${name}`);
    await press(popup, "Turn on for this site", "Blocking ads only");
    await closePopup(browser, popup);
    expect(
      `${narrow} turned on there`,
      await reloadTab(tab, under),
      allBlocked(3),
    );
  }

  console.log(" the ads switch off");
  const tab = await browser.open("http://news.test/ads.html?ads=3&for=ads-off");
  await loaded(tab);
  const popup = await openPopup(browser, id, tab);
  await press(popup, "Block ads", "Nothing is being blocked");
  await press(popup, "Block on news.test", "Off on news.test");
  expect(
    "off for a site claims nothing for other sites",
    (await textOf(popup)).includes("nothing is blocked on other sites either"),
    true,
  );
  await press(popup, "Pause for", "Paused until");
  expect(
    "a pause promises no blocking after it",
    (await textOf(popup)).includes("nothing will be blocked then"),
    true,
  );
  await press(popup, "Resume now", "Off on news.test");
  await press(popup, "Turn on for this site", "Nothing is being blocked");
  await press(popup, "Block ads", "Blocking ads only");
  await closePopup(browser, popup);
}

async function pauses(browser: Browser, id: string): Promise<void> {
  const paused = `${otherSite}&for=pause`;
  console.log(" the pause");
  const tab = await browser.open(paused);
  await loaded(tab);
  let popup = await openPopup(browser, id, tab);
  const before = Date.now();
  await press(popup, "Pause for", "Paused until");
  expect("paused", await facts(popup), {
    title: (await facts(popup)).title,
    switches: [],
    reload: true,
    failed: false,
  });
  const held = await choices(popup);
  expect(
    "the end is 30 minutes after the press",
    held.pausedUntil >= before + 1_800_000 &&
      held.pausedUntil <= Date.now() + 1_800_000,
    true,
  );
  expect("the alarm is at the end", held.alarm, held.pausedUntil);
  await closePopup(browser, popup);
  expect("another site", await reloadTab(tab, paused), allLoaded(4));
  const own = await browser.open("chrome://version/");
  popup = await openPopup(browser, id, own);
  expect(
    "on a browser page",
    (await textOf(popup)).includes("Paused until"),
    true,
  );
  await press(popup, "Resume now", "Shield on everywhere");
  await closePopup(browser, popup);
  expect("resumed", await reloadTab(tab, paused), allBlocked(4));
  const a = await browser.open(hostA);
  expect("the site that was off stays off", await loaded(a), allLoaded(3));
}

async function limitedAccess(
  browser: Browser,
  id: string,
  name: BrowserName,
): Promise<void> {
  const limited = `${otherSite}&for=access`;
  console.log(" limited access to sites");
  const settings = await browser.open(`${name}://extensions/`);
  const access = (hostAccess: string) =>
    settings.evaluate(
      `chrome.developerPrivate.updateExtensionConfiguration(
         { extensionId: "${id}", hostAccess: "${hostAccess}" })`,
    );
  const tab = await browser.open(limited);
  await loaded(tab);
  await access("ON_CLICK");
  await pause(1000);
  expect("nothing is blocked", await reloadTab(tab, limited), allLoaded(4));
  const without = await browser.open(`${limited}&tab=2`);
  await loaded(without);
  // With access on "On click", the browser answers the first click on the icon
  // itself, asking for a reload, and opens no popup.
  const first = await openPopup(browser, id, tab).then(
    () => "a popup",
    () => "no popup",
  );
  expect("the first click", first, "no popup");
  // That reload lets the extension work on this tab for as long as it stays on
  // the site, which is why the popup only says that ads may not be blocked.
  expect("after it", await reloadTab(tab, limited), allBlocked(4));
  const popup = await openPopup(browser, id, tab);
  expect("limited access", await facts(popup), {
    title: "Limited on other.com.vn",
    switches: [],
    reload: false,
    failed: false,
  });
  await clickButton(popup, "Open extension details");
  const opened = await until(
    "the page of the extension",
    async () =>
      (
        await browser.send<{ targetInfos: { url: string }[] }>(
          "Target.getTargets",
        )
      ).targetInfos.map((target) => target.url),
    (urls) => urls.some((url) => url.endsWith(`extensions/?id=${id}`)),
  ).then(
    () => true,
    () => false,
  );
  expect("Open extension details opens it", opened, true);
  await access("ON_ALL_SITES");
  await pause(1000);
  // So no popup can call a page that was loaded without access normal.
  expect(
    "a page loaded without access: the click is still the browser's",
    await openPopup(browser, id, without).then(
      () => "a popup",
      () => "no popup",
    ),
    "no popup",
  );
  expect("all sites again", await reloadTab(tab, limited), allBlocked(4));
  const again = await openPopup(browser, id, tab);
  expect("popup then", (await facts(again)).title, "Blocking ads only");
  await closePopup(browser, again);
}

async function check(name: BrowserName): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "shield-behaviour-"));
  const built = join(app, `.output/${name}-mv3`);
  const extension = join(folder, "extension");
  const profile = join(folder, "profile");
  cpSync(built, extension, { recursive: true });
  const web = await server();
  // An extension loaded over the DevTools protocol is gone after a restart. Edge
  // still takes one from the command line and keeps it; Chrome does not.
  const args = name === "edge" ? [`--load-extension=${extension}`] : [];
  let browser = start(name, web.port, { profile }, args);
  let excepted = "";
  try {
    const { product } = await browser.send<{ product: string }>(
      "Browser.getVersion",
    );
    console.log(`\n${name}: ${product}, new profile`);
    const installed = async () =>
      (await browser.open(`${name}://extensions/`)).evaluate<string[]>(
        "chrome.developerPrivate.getExtensionsInfo().then((all) => all.map((e) => e.id))",
      );
    let id = args.length
      ? ((
          await until("the extension", installed, (all) => all.length === 1)
        )[0] as string)
      : await load(browser, extension);
    let background = await worker(browser, id);
    await installNoted(browser, id);
    // Asked from a page: a worker that stops in between would never answer.
    const extra = await exceptedRequest(
      await browser.open(`chrome-extension://${id}/manifest.json`),
    );
    excepted = extra;

    console.log(" count");
    const tab = await browser.open(testPage);
    expect("test page", await loaded(tab), "10 ad blocked, 10 ordinary loaded");
    const on = [
      "Block on news.test: on",
      "Block ads: on",
      "Shield on everywhere: on",
    ];
    const show = async (what: string, on_: Page, wanted: object) => {
      const popup = await openPopup(browser, id, on_);
      expect(what, await facts(popup), wanted);
      await closePopup(browser, popup);
    };
    const ads = (count: string | undefined) => ({
      title: "Blocking ads only",
      ...(count && { count }),
      switches: on,
      reload: false,
      failed: false,
    });
    await show("popup", tab, ads("10"));
    expect(
      "with an excepted request",
      await reloadTab(tab, `${testPage}?extra=${extra}`),
      "1 extra loaded, 10 ad blocked, 10 ordinary loaded",
    );
    await show("popup leaves the exception out", tab, ads("10"));
    await reloadTab(tab, testPage);
    await show("popup after a reload", tab, ads("10"));
    const second = await browser.open(`${testPage}?ads=3`);
    await loaded(second);
    await show("popup of a second tab", second, ads("3"));
    await show("popup of the first tab", tab, ads("10"));
    await tab.evaluate("location.assign('http://news.test/plain')");
    await until(
      "the plain page",
      () => tab.evaluate<string>("document.title"),
      (title) => title === "A page without ads",
    );
    await show("popup after moving to a page without ads", tab, ads(undefined));

    console.log(" switches");
    await reloadTab(second, `${testPage}?ads=10`).catch(() => undefined);
    let popup = await openPopup(browser, id, second);
    await clickSwitch(popup, "Block ads");
    await until(
      "reload offer",
      () => textOf(popup),
      (t) => t.includes("Reload page"),
    );
    const adsOff = {
      title: "Nothing is being blocked",
      switches: [
        "Block on news.test: on",
        "Block ads: off",
        "Shield on everywhere: on",
      ],
      reload: true,
      failed: false,
    };
    expect("ads off", await facts(popup), adsOff);
    // The page is still owed its reload after a change that switches nothing.
    await clickSwitch(popup, "Shield on everywhere");
    await until(
      "off with the offer",
      () => textOf(popup),
      (t) => t.includes("Off everywhere"),
    );
    expect("the offer stays", (await facts(popup)).reload, true);
    await clickButton(popup, "Turn on everywhere");
    await until(
      "on with the offer",
      () => textOf(popup),
      (t) => !t.includes("Off everywhere"),
    );
    expect("and stays", await facts(popup), adsOff);
    await second.evaluate("document.body.dataset.done = ''");
    await clickButton(popup, "Reload page");
    await pause(500);
    expect(
      "after Reload page",
      await loaded(second),
      "10 ad loaded, 10 ordinary loaded",
    );

    popup = await openPopup(browser, id, second);
    await clickSwitch(popup, "Shield on everywhere");
    await until(
      "off",
      () => textOf(popup),
      (t) => t.includes("Off everywhere"),
    );
    expect("master off", await facts(popup), {
      title: "Off everywhere",
      switches: [],
      reload: false,
      failed: false,
    });
    await clickButton(popup, "Turn on everywhere");
    await until(
      "on again",
      () => textOf(popup),
      (t) => !t.includes("Off everywhere"),
    );
    const stillOff = { ...adsOff, reload: false };
    expect("on again keeps the ads choice", await facts(popup), stillOff);

    await popup.evaluate(
      `window.real = chrome.declarativeNetRequest.updateEnabledRulesets;
       chrome.declarativeNetRequest.updateEnabledRulesets =
         () => Promise.reject(new Error("refused by the check"))`,
    );
    await clickSwitch(popup, "Block ads");
    await until(
      "refusal",
      () => textOf(popup),
      (t) => t.includes("not saved"),
    );
    expect("a rejected change", await facts(popup), {
      ...stillOff,
      failed: true,
    });
    await popup.evaluate(
      "chrome.declarativeNetRequest.updateEnabledRulesets = window.real",
    );
    await clickSwitch(popup, "Block ads");
    await until(
      "on",
      () => textOf(popup),
      (t) => t.includes("Blocking ads only"),
    );
    expect("the next try clears the error", (await facts(popup)).failed, false);
    await clickSwitch(popup, "Block ads");
    await until(
      "off",
      () => textOf(popup),
      (t) => t.includes("Nothing is being"),
    );
    await closePopup(browser, popup);

    console.log(" a page it cannot run on");
    const own = await browser.open(`${name}://version/`);
    popup = await openPopup(browser, id, own);
    expect("browser page", await facts(popup), {
      title: "Cannot run on this page",
      switches: ["Shield on everywhere: on"],
      reload: false,
      failed: false,
    });
    await closePopup(browser, popup);

    await siteSwitch(browser, id);
    await siteNames(browser, id, name, folder);
    await coveredAndAdsOff(browser, id);
    await pauses(browser, id);
    await limitedAccess(browser, id, name);

    console.log(" browser restart, with ads off, a site off and a pause");
    const keep = await browser.open(`chrome-extension://${id}/manifest.json`);
    const pausedUntil = Date.now() + 30 * 60_000;
    await keep.evaluate(
      `chrome.storage.local.set({ ads: false, offSites: ["example.com.vn"],
         pausedUntil: ${pausedUntil} })`,
    );
    await browser.close();
    browser = start(name, web.port, { profile }, args);
    const kept = (await installed()).includes(id);
    if (!kept) id = await load(browser, extension);
    // An extension page that does not bring the browser to the stored choice.
    const look = await browser.open(`chrome-extension://${id}/manifest.json`);
    const enabled = () =>
      look.evaluate<string[]>(
        "chrome.declarativeNetRequest.getEnabledRulesets()",
      );
    if (kept) {
      console.log("  the browser kept the extension through the restart");
      // Edge reinstalls an extension from the command line at each start, so
      // the worker may still be putting the stored choice back.
      expect(
        "rulesets after the restart",
        await until("ads off", enabled, (ids) => ids.length === 0).catch(
          enabled,
        ),
        [],
      );
      // The record follows the rules a moment later, and a page loaded in
      // between is judged by the choice from before.
      await until(
        "the new record",
        () =>
          look.evaluate<boolean>(
            "chrome.storage.session.get('since').then((s) => 'since' in s)",
          ),
        Boolean,
      );
      const later = await browser.open(testPage);
      expect(
        "nothing blocked",
        await loaded(later),
        "10 ad loaded, 10 ordinary loaded",
      );
      expect(
        "no offer on a page loaded after the restart",
        await offer(browser, id, later),
        { offer: undefined, button: false, normal: false },
      );
      expect("the choices after the restart", await choices(look), {
        sites: ["example.com.vn"],
        rules: 1,
        workerRules: 1,
        pausedUntil,
        alarm: pausedUntil,
      });
    } else {
      console.log(
        "  NOT CHECKED: this browser removes an extension loaded over DevTools",
      );
      await look.evaluate(
        `chrome.storage.local.set({ ads: false }).then(() =>
           chrome.declarativeNetRequest.updateEnabledRulesets({ disableRulesetIds: ["ads"] }))`,
      );
    }

    console.log(" extension update, with ads off");
    const manifestFile = join(extension, "manifest.json");
    const update = async (version: string) => {
      const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
      writeFileSync(manifestFile, JSON.stringify({ ...manifest, version }));
      id = await load(browser, extension);
      await pause(5000);
      background = await worker(browser, id);
      return background.evaluate<string>(
        "chrome.runtime.getManifest().version",
      );
    };
    expect("new version", await update("0.0.2"), "0.0.2");
    expect("rulesets after the update", await rulesets(browser, id), []);
    const afterUpdate = await browser.open(
      `chrome-extension://${id}/manifest.json`,
    );
    const carried = await choices(afterUpdate);
    expect("the site after the update", carried.sites, ["example.com.vn"]);
    expect(
      "its rules after the update",
      [carried.rules, carried.workerRules],
      [1, 1],
    );
    if (kept) {
      expect("the pause after the update", carried.pausedUntil, pausedUntil);
      expect("and its alarm", carried.alarm, pausedUntil);
    }
    // The same update without the worker's own code shows what it prevents.
    const script = join(extension, "background.js");
    const code = readFileSync(script, "utf8");
    writeFileSync(script, "chrome.runtime.onInstalled.addListener(() => {});");
    expect("new version without the worker", await update("0.0.3"), "0.0.3");
    expect(
      "rulesets then: the browser is back at the manifest's",
      await rulesets(browser, id),
      ["ads"],
    );
    writeFileSync(script, code);
    await update("0.0.4");
    expect("the worker puts the choice back", await rulesets(browser, id), []);

    console.log(" a pause that ends by itself");
    const page = await browser.open(`chrome-extension://${id}/manifest.json`);
    // An end 45 seconds away instead of 30 minutes: the alarm is the same.
    const end = Date.now() + 45_000;
    await page.evaluate(
      `chrome.storage.local.set({ ads: true, offSites: [], pausedUntil: ${end} })`,
    );
    await update("0.0.5");
    const watch = await browser.open(`chrome-extension://${id}/manifest.json`);
    const now = () =>
      watch.evaluate<string[]>(
        "chrome.declarativeNetRequest.getEnabledRulesets()",
      );
    expect("paused", await now(), []);
    while ((await now()).length === 0 && Date.now() < end + 90_000) {
      await pause(2000);
    }
    const late = Math.round((Date.now() - end) / 1000);
    console.log(`  blocking returned ${late} s after the end, without a click`);
    expect("within a minute after the end", late >= 0 && late <= 60, true);
    const last = await browser.open(testPage);
    expect("test page then", await loaded(last), allBlocked(10));
  } finally {
    await browser.close();
    web.close();
  }
  await reloadOffer(name, extension);
  await turnedOff(name, extension);
  console.log(
    " number on the icon, read through a copy with one permission more",
  );
  try {
    await icon(name, built, folder, excepted);
  } finally {
    rmSync(folder, {
      recursive: true,
      force: true,
      maxRetries: 20,
      retryDelay: 250,
    });
  }
}

const { values } = parseArgs({ options: { browser: { type: "string" } } });
const names: BrowserName[] = ["chrome", "edge"];
const chosen = names.filter((n) => !values.browser || n === values.browser);
if (chosen.length === 0) {
  console.error("--browser is chrome or edge");
  process.exit(1);
}
for (const name of chosen) await check(name);
console.log(failures === 0 ? "\nPASS" : `\nFAIL: ${failures}`);
if (failures > 0) process.exit(1);
