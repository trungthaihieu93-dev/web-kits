// Runs the built extension in Chrome and in Edge on the page of ad boxes, and
// checks which boxes take space: per site, after each switch, and after what can
// drop the registered script.
//
//   node checks/hiding.ts [--browser chrome|edge]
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
  openPopup,
  pause,
  server,
  start,
  textOf,
  until,
  worker,
} from "./drive.ts";

const boxes = [
  "ad300x250",
  "banner-ads",
  "sponsored-ad",
  "ad-wrapper",
  "banner_top",
  "section_ads",
  "own-ad",
  "late",
];
const kept = ["advice", "title", "adventure", "form", "signin", "pay"];
// What no rule for every site names.
const ownOnly = ["banner_top", "section_ads", "own-ad"];
const everySite = boxes.filter((box) => !ownOnly.includes(box));

type Report = { page: string[]; frame: string[]; blank: boolean };

const sorted = (report: Report): Report => ({
  page: [...report.page].sort(),
  frame: [...report.frame].sort(),
  blank: report.blank,
});
/** What takes space when these boxes are hidden. */
const without = (
  hidden: string[],
  frameHidden: string[],
  blankHidden: boolean,
): Report =>
  sorted({
    page: [...boxes, ...kept].filter((part) => !hidden.includes(part)),
    // The frame holds the boxes of the page, without the one added later.
    frame: boxes.filter((b) => b !== "late" && !frameHidden.includes(b)),
    blank: !blankHidden,
  });
const allShown = without([], [], false);
const usual = without(everySite, everySite, true);

let failures = 0;

function expect(what: string, got: unknown, wanted: unknown): void {
  const ok = JSON.stringify(got) === JSON.stringify(wanted);
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `: ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`}`,
  );
}

const read = (tab: Page) =>
  tab.evaluate<Report>("window.report()").then(sorted);
const done = (tab: Page) =>
  until(
    "the page of boxes",
    () => tab.evaluate<string>("document.body.dataset.done ?? ''"),
    Boolean,
  );

/** Waits for what is wanted, and then a moment for anything that comes late. */
async function shows(what: string, tab: Page, wanted: Report) {
  await done(tab);
  await until(
    what,
    () => read(tab),
    (got) => JSON.stringify(got) === JSON.stringify(wanted),
  ).catch(() => undefined);
  await pause(700);
  expect(what, await read(tab), wanted);
}

async function open(browser: Browser, what: string, url: string, w: Report) {
  const tab = await browser.open(url);
  await shows(what, tab, w);
  return tab;
}

async function reload(tab: Page) {
  await tab.evaluate("window.old = true; location.reload()");
  await until(
    "the reload",
    () => tab.evaluate<boolean>("!window.old && !!document.body"),
    Boolean,
  );
}

const load = async (browser: Browser, path: string) =>
  (await browser.send<{ id: string }>("Extensions.loadUnpacked", { path })).id;

/** Presses one control in the popup of a tab and says what the popup offers. */
async function press(
  browser: Browser,
  id: string,
  tab: Page,
  label: string,
  then: string,
) {
  const popup = await openPopup(browser, id, tab);
  const isButton = await popup.evaluate<boolean>(
    `[...document.querySelectorAll("button")].some((b) =>
       b.innerText.includes(${JSON.stringify(label)}))`,
  );
  await (isButton ? clickButton : clickSwitch)(popup, label);
  const text = await until(
    then,
    () => textOf(popup),
    (t) => t.includes(then),
  );
  await closePopup(browser, popup);
  return text.includes("Reload page");
}

const registered = async (browser: Browser, id: string) =>
  (await worker(browser, id)).evaluate<string[][]>(
    `chrome.scripting.getRegisteredContentScripts().then((all) =>
       all.map((script) => [...(script.excludeMatches ?? [])].sort()))`,
  );

const site = "http://news.test/boxes.html";
const other = "http://pages.test/boxes.html";

/** Every selector of the build, read by the browser itself. */
async function selectors(browser: Browser, id: string) {
  const page = await browser.open(`chrome-extension://${id}/manifest.json`);
  const data = JSON.parse(
    readFileSync(join(app, ".output/shield-rules/hiding.json"), "utf8"),
  ) as { selectors: string[] };
  const sheet = await page.evaluate<{ lines: number; rules: number }>(
    `fetch("/hiding/generic.css").then((r) => r.text()).then((text) => {
       const sheet = new CSSStyleSheet();
       sheet.replaceSync(text);
       return { lines: text.trimEnd().split("\\n").length, rules: sheet.cssRules.length };
     })`,
  );
  console.log(
    `  ${sheet.lines} selectors in the sheet, ${data.selectors.length} beside it`,
  );
  expect("the browser takes a rule for each line", sheet.rules, sheet.lines);
  expect(
    "and every selector beside the sheet",
    await page.evaluate<string[]>(
      `${JSON.stringify(data.selectors)}.filter((selector) => {
         try { document.querySelector(selector); return false; } catch { return true; }
       })`,
    ),
    [],
  );
}

async function check(name: BrowserName): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "shield-hiding-"));
  const extension = join(folder, "extension");
  const profile = join(folder, "profile");
  cpSync(join(app, `.output/${name}-mv3`), extension, { recursive: true });
  const web = await server();
  // Edge keeps an extension from the command line over a restart.
  const args = name === "edge" ? [`--load-extension=${extension}`] : [];
  let browser = start(name, web.port, { profile }, args);
  const installed = async () => {
    const { extensions } = await browser.send<{
      extensions: { id: string; path: string }[];
    }>("Extensions.getExtensions");
    return extensions.find((e) => e.path === extension)?.id;
  };
  try {
    const { product } = await browser.send<{ product: string }>(
      "Browser.getVersion",
    );
    console.log(`\n${product}`);

    console.log(" a page open before the extension");
    // Edge has it from the command line already.
    let id = await installed();
    const early = id ? undefined : await open(browser, "all", site, allShown);
    id ??= await load(browser, extension);
    const background = await worker(browser, id);
    await until(
      "the time of installation",
      () =>
        background.evaluate<boolean>(
          "chrome.storage.local.get('installedAt').then((s) => 'installedAt' in s)",
        ),
      Boolean,
    );
    if (early) {
      expect("nothing is hidden in it", await read(early), allShown);
      const popup = await openPopup(browser, id, early);
      expect(
        "it is offered a reload",
        (await textOf(popup)).includes("Reload to block ads on this page"),
        true,
      );
      await clickButton(popup, "Reload page");
      await pause(500);
      await shows("after Reload page", early, usual);
    }

    await selectors(browser, id);

    console.log(" what each site gets");
    const own = async (host: string, hidden: string[], frame = everySite) =>
      open(
        browser,
        host,
        `http://${host}/boxes.html`,
        without(hidden, frame, true),
      );
    await own("news.test", everySite);
    await own("vnexpress.net", [...everySite, "banner_top", "section_ads"]);
    // An exception for one selector wins over the rule for every site.
    await own(
      "marginalreport.net",
      everySite.filter((box) => box !== "ad-wrapper"),
    );
    // `$generichide`: only what names the site, and also in its frames. The
    // frame of another host has no address of its own there, and the blank one
    // none at all.
    await open(
      browser,
      "soranews24.com",
      "http://soranews24.com/boxes.html",
      without(["own-ad"], [], false),
    );

    console.log(" after each switch");
    const tab = await open(browser, "on", site, usual);
    for (const [what, label, off, back, on] of [
      [
        "everything off",
        "Shield on everywhere",
        "Off everywhere",
        "Turn on everywhere",
        "Blocking ads only",
      ],
      [
        "ads off",
        "Block ads",
        "Nothing is being blocked",
        "Block ads",
        "Blocking ads only",
      ],
      [
        "a pause",
        "Pause for",
        "Paused until",
        "Resume now",
        "Blocking ads only",
      ],
      [
        "the site off",
        "Block on news.test",
        "Off on news.test",
        "Turn on for this site",
        "Blocking ads only",
      ],
    ] as const) {
      expect(
        `${what}: offered`,
        await press(browser, id, tab, label, off),
        true,
      );
      expect(`${what}: the open page is as it was`, await read(tab), usual);
      await reload(tab);
      await shows(`${what}: after a reload`, tab, allShown);
      await open(browser, `${what}: a page loaded then`, site, allShown);
      if (what === "the site off") {
        // Nothing is blocked in any frame there, also one of a site that is on.
        expect(
          "an ad asked for by a frame of another site",
          await tab.evaluate("window.askInFrame()"),
          "loaded",
        );
        await open(browser, `${what}: another site`, other, usual);
        expect("its registration", await registered(browser, id), [
          ["*://*.news.test/*"],
        ]);
      } else {
        expect(`${what}: no registration`, await registered(browser, id), []);
      }
      expect(
        `${what}, back: offered`,
        await press(browser, id, tab, back, on),
        true,
      );
      expect(
        `${what}, back: the open page is as it was`,
        await read(tab),
        allShown,
      );
      await reload(tab);
      await shows(`${what}, back: after a reload`, tab, usual);
      if (what === "the site off") {
        expect(
          "and on again it is blocked",
          await tab.evaluate("window.askInFrame()"),
          "blocked",
        );
      }
    }

    console.log(" names a rule must not take for a domain");
    // A list turns the rules for every site off on `localhost`.
    for (const [host, on] of [
      ["com.vn", usual],
      ["203.0.113.5", usual],
      ["[::1]", usual],
      ["localhost", allShown],
    ] as const) {
      const own = `http://${host}/boxes.html`;
      const page = await open(browser, `${host} on`, own, on);
      await press(browser, id, page, `Block on ${host}`, `Off on ${host}`);
      await reload(page);
      await shows(`${host} off`, page, allShown);
      await open(browser, `${host} off: another site`, other, usual);
      await press(
        browser,
        id,
        page,
        "Turn on for this site",
        "Blocking ads only",
      );
    }

    console.log(" the service worker stopped");
    const stopped = await worker(browser, id);
    await browser.send("Target.closeTarget", { targetId: stopped.targetId });
    await pause(1000);
    await open(browser, "a page loaded then", other, usual);

    console.log(" turned off and on in the list of extensions");
    const list = await browser.open(`${name}://extensions/`);
    await list.evaluate(`chrome.management.setEnabled("${id}", false)`);
    await open(browser, "while off in the list", other, allShown);
    await list.evaluate(`chrome.management.setEnabled("${id}", true)`);
    await pause(3000);
    await open(browser, "on again", other, usual);

    const manifestFile = join(extension, "manifest.json");
    const update = async (version: string) => {
      const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
      writeFileSync(manifestFile, JSON.stringify({ ...manifest, version }));
      id = await load(browser, extension);
      await pause(5000);
      await worker(browser, id);
    };
    const choose = async (label: string, then: string, on: Page) =>
      press(browser, id as string, on, label, then);

    console.log(" an extension update");
    await update("0.0.2");
    await open(browser, "on: hidden", other, usual);
    let page = await open(browser, "the site", site, usual);
    await choose("Block on news.test", "Off on news.test", page);
    await update("0.0.3");
    await open(browser, "site off: shown there", site, allShown);
    await open(browser, "and hidden elsewhere", other, usual);
    page = await open(browser, "the site again", site, allShown);
    await choose("Turn on for this site", "Blocking ads only", page);
    await choose("Block ads", "Nothing is being blocked", page);
    await update("0.0.4");
    await open(browser, "ads off: shown", other, allShown);
    expect("no registration", await registered(browser, id), []);
    page = await open(browser, "the site", site, allShown);
    await choose("Block ads", "Blocking ads only", page);

    console.log(" a pause that ends by itself");
    const look = await browser.open(`chrome-extension://${id}/manifest.json`);
    // An end 40 seconds away instead of 30 minutes; opening the popup sets the
    // alarm for it.
    const end = Date.now() + 40_000;
    await look.evaluate(`chrome.storage.local.set({ pausedUntil: ${end} })`);
    page = await browser.open(other);
    await closePopup(browser, await openPopup(browser, id, page));
    await open(browser, "paused: shown", site, allShown);
    await pause(Math.max(end - Date.now(), 0) + 5000);
    await open(browser, "after its end: hidden", site, usual);

    console.log(" a browser restart");
    await browser.close();
    browser = start(name, web.port, { profile }, args);
    const still = await installed();
    if (still) {
      id = still;
      await pause(3000);
      await open(browser, "after the restart", other, usual);
      page = await open(browser, "the site", site, usual);
      await choose("Shield on everywhere", "Off everywhere", page);
      await browser.close();
      browser = start(name, web.port, { profile }, args);
      await pause(3000);
      await open(browser, "off, after a restart", other, allShown);
    } else {
      console.log(
        "  NOT CHECKED: this browser removes an extension loaded over DevTools",
      );
    }
  } finally {
    await browser.close();
    web.close();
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
