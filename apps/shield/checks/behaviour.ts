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
import { parseArgs } from "node:util";
import type { Browser, BrowserName, Page } from "../rules/browser.ts";
import {
  app,
  clickButton,
  clickSwitch,
  closePopup,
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
    count: /Blocked on this page: ([\d,]+) ads?\./.exec(text)?.[1],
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

const rulesets = async (browser: Browser, id: string) =>
  (await worker(browser, id)).evaluate<string[]>(
    "chrome.declarativeNetRequest.getEnabledRulesets()",
  );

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
    // Asked from a page: a worker that stops in between would never answer.
    const extra = await exceptedRequest(
      await browser.open(`chrome-extension://${id}/manifest.json`),
    );
    excepted = extra;

    console.log(" count");
    const tab = await browser.open(testPage);
    expect("test page", await loaded(tab), "10 ad blocked, 10 ordinary loaded");
    const on = ["Block ads: on", "Shield on everywhere: on"];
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
      switches: ["Block ads: off", "Shield on everywhere: on"],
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

    console.log(" browser restart, with ads off");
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
      const later = await browser.open(testPage);
      expect(
        "nothing blocked",
        await loaded(later),
        "10 ad loaded, 10 ordinary loaded",
      );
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
  } finally {
    await browser.close();
    web.close();
  }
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
