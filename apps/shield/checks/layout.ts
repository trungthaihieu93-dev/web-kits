// Opens the built popup in each of its variants, light and dark, and fails on
// text that is cut off or runs out of the popup. The browser calls the popup
// makes are stood in for, so that each variant can be brought about.
//
//   node checks/layout.ts [--browser chrome|edge] [--shots <folder>]
//
// It needs a build, and opens the browsers without a window, each with a new
// profile that it removes.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Browser, BrowserName, Page } from "../rules/browser.ts";
import { app, pause, server, start, textOf, until } from "./drive.ts";

type Scene = {
  url?: string;
  stored?: Record<string, unknown>;
  blocking?: boolean;
  /** The browser holds no access to the page. */
  noAccess?: boolean;
  /** Sites the browser still holds a rule for. */
  ruled?: string[];
  count?: number;
  hangs?: boolean;
  rejects?: string[];
  /** When the page was loaded; without it the page does not say. */
  loadedAt?: number;
  /** What was in force before the popup opened, kept in memory. */
  history?: object[];
};

/** Runs in the popup before its own code, in place of the browser. */
function standIn(scene: Scene): void {
  const state = {
    stored: { ...scene.stored },
    blocking: scene.blocking ?? true,
    reloaded: 0,
    closed: 0,
    opened: [] as string[],
    alarm: undefined as number | undefined,
    dynamic: (scene.ruled ?? []).map((site, at) => ({
      id: at + 1,
      condition: { requestDomains: [site] },
    })),
    session: [] as object[],
    scripts: [] as object[],
    memory: { history: scene.history } as Record<string, unknown>,
  };
  type Update = { addRules?: object[] };
  const call = <T>(name: string, answer: () => T): Promise<T> => {
    if (scene.hangs) return new Promise<T>(() => undefined);
    return scene.rejects?.includes(name)
      ? Promise.reject(new Error(name))
      : Promise.resolve(answer());
  };
  const api = (globalThis as unknown as { chrome: Record<string, object> })
    .chrome;
  const put = (target: object, values: object) => {
    for (const [name, value] of Object.entries(values)) {
      Object.defineProperty(target, name, { configurable: true, value });
    }
  };
  put(api.declarativeNetRequest as object, {
    getEnabledRulesets: () =>
      call("getEnabledRulesets", () => (state.blocking ? ["ads"] : [])),
    updateEnabledRulesets: (options: { enableRulesetIds?: string[] }) =>
      call("updateEnabledRulesets", () => {
        state.blocking = options.enableRulesetIds !== undefined;
      }),
    setExtensionActionOptions: () => call("badge", () => undefined),
    getDynamicRules: () => call("getDynamicRules", () => state.dynamic),
    updateDynamicRules: ({ addRules }: Update) =>
      call("updateDynamicRules", () => {
        state.dynamic = (addRules ?? []) as typeof state.dynamic;
      }),
    getSessionRules: () => call("getSessionRules", () => state.session),
    updateSessionRules: ({ addRules }: Update) =>
      call("updateSessionRules", () => {
        state.session = addRules ?? [];
      }),
    getMatchedRules: () =>
      call("getMatchedRules", () => ({
        rulesMatchedInfo: Array.from({ length: scene.count ?? 0 }, () => ({
          // Id 0 is no rule of the ruleset, so it counts as a blocked ad.
          rule: { ruleId: 0, rulesetId: "ads" },
        })),
      })),
  });
  put(api.storage as object, {
    local: {
      get: () => call("get", () => ({ ...state.stored })),
      set: (patch: object) =>
        call("set", () => Object.assign(state.stored, patch)),
    },
    session: {
      get: () => call("getSession", () => ({ ...state.memory })),
      set: (patch: object) =>
        call("setSession", () => Object.assign(state.memory, patch)),
    },
  });
  put(api.scripting as object, {
    executeScript: () =>
      call("executeScript", () => [{ result: scene.loadedAt }]),
    getRegisteredContentScripts: () =>
      call("getRegisteredContentScripts", () => state.scripts),
    registerContentScripts: (scripts: object[]) =>
      call("registerContentScripts", () => {
        state.scripts = scripts;
      }),
    updateContentScripts: (scripts: object[]) =>
      call("updateContentScripts", () => {
        state.scripts = scripts;
      }),
    unregisterContentScripts: () =>
      call("unregisterContentScripts", () => {
        state.scripts = [];
      }),
  });
  put(api.tabs as object, {
    query: async () => [
      { id: 1, url: scene.url ?? "https://news.example.com/article" },
    ],
    reload: async () => {
      state.reloaded += 1;
    },
    create: ({ url }: { url: string }) =>
      call("create", () => {
        state.opened.push(url);
      }),
  });
  put(api.action as object, {
    setBadgeText: () => call("setBadgeText", () => undefined),
  });
  put(api.alarms as object, {
    get: () =>
      call("getAlarm", () =>
        state.alarm === undefined ? undefined : { scheduledTime: state.alarm },
      ),
    create: (_name: string, { when }: { when: number }) =>
      call("createAlarm", () => {
        state.alarm = when;
      }),
    clear: () => call("clearAlarm", () => undefined),
  });
  put(api.permissions as object, {
    contains: () => call("contains", () => !scene.noAccess),
  });
  window.close = () => {
    state.closed += 1;
  };
  Object.assign(globalThis, { standIn: state });
}

const longSite = `https://${"a-very-long-name-of-a-news-site".repeat(2)}.${"and-its-section".repeat(3)}.example.com.vn/`;

// The popup shows the registrable name only, so this is what makes it long.
const longName = `https://${"averyverylongregistrablename".repeat(2)}.com.vn/`;

const later = Date.now() + 20 * 60_000;
const paused = { stored: { pausedUntil: later }, blocking: false };
const offSite = { stored: { offSites: ["example.com"] } };

type Variant = {
  name: string;
  scene: Scene;
  title: string;
  /** Switches to press before looking. */
  press?: string[];
};

// Ads have been blocked since the start of the record, or were not.
const blocked = [{ at: 1, blocking: true, offSites: [] }];
const unblocked = [{ at: 1, blocking: false, offSites: [] }];
const current = { history: blocked, loadedAt: 2 };
// Open before installation, and ads are blocked now.
const early = { stored: { installedAt: 3 }, history: blocked, loadedAt: 2 };

const variants: Variant[] = [
  { name: "checking", scene: { hangs: true }, title: "Checking this page…" },
  { name: "on", scene: { count: 10 }, title: "Blocking ads only" },
  { name: "on-one", scene: { count: 1 }, title: "Blocking ads only" },
  { name: "on-zero", scene: current, title: "Blocking ads only" },
  { name: "on-zero-unknown", scene: {}, title: "Blocking ads only" },
  { name: "open-before-install", scene: early, title: "Blocking ads only" },
  {
    name: "open-before-install-counted",
    scene: { ...early, count: 3, url: longSite },
    title: "Blocking ads only",
  },
  {
    name: "loaded-with-ads-off",
    scene: { history: unblocked, loadedAt: 2 },
    title: "Blocking ads only",
  },
  {
    name: "off-stale",
    scene: {
      stored: { enabled: false },
      blocking: false,
      history: blocked,
      loadedAt: 2,
    },
    title: "Off everywhere",
  },
  {
    name: "on-long",
    scene: { count: 9_999_999, url: longSite },
    title: "Blocking ads only",
  },
  {
    name: "on-no-count",
    scene: { rejects: ["getMatchedRules"] },
    title: "Blocking ads only",
  },
  {
    name: "ads-off",
    scene: { stored: { ads: false }, blocking: false },
    title: "Nothing is being blocked",
  },
  {
    name: "off",
    scene: { stored: { enabled: false }, blocking: false },
    title: "Off everywhere",
  },
  { name: "paused", scene: paused, title: "Paused until" },
  { name: "site-off", scene: offSite, title: "Off on example.com" },
  {
    name: "site-off-ads-off",
    scene: {
      stored: { offSites: ["example.com"], ads: false },
      blocking: false,
    },
    title: "Off on example.com",
  },
  {
    name: "paused-ads-off",
    scene: { stored: { pausedUntil: later, ads: false }, blocking: false },
    title: "Paused until",
  },
  {
    name: "site-off-long",
    scene: { url: longSite, stored: { offSites: ["example.com.vn"] } },
    title: "Off on example.com.vn",
  },
  {
    name: "on-long-site",
    scene: { url: longName },
    title: "Blocking ads only",
  },
  {
    name: "not-hiding",
    scene: { rejects: ["registerContentScripts"] },
    title: "Empty ad boxes are not being hidden",
  },
  {
    name: "not-hiding-long",
    scene: { rejects: ["registerContentScripts"], url: longName },
    title: "Empty ad boxes are not being hidden",
  },
  // The tallest of this state: both reload offers, on the longest site name.
  {
    name: "not-hiding-long-early",
    scene: { ...early, rejects: ["registerContentScripts"], url: longName },
    title: "Empty ad boxes are not being hidden",
  },
  {
    name: "not-hiding-long-stale",
    scene: {
      history: unblocked,
      loadedAt: 2,
      rejects: ["registerContentScripts"],
      url: longName,
    },
    title: "Empty ad boxes are not being hidden",
  },
  {
    name: "no-access",
    scene: { noAccess: true },
    title: "Limited on example.com",
  },
  {
    name: "no-access-long",
    scene: {
      noAccess: true,
      url: `https://${"averyverylongregistrablename".repeat(2)}.com.vn/`,
    },
    title: "Limited on averyvery",
  },
  {
    name: "details-not-opened",
    scene: { noAccess: true, rejects: ["create"] },
    title: "Limited on example.com",
    press: ["Open extension details"],
  },
  {
    name: "site-rule-missing",
    scene: { ...offSite, rejects: ["updateDynamicRules"] },
    title: "Ads are still being blocked",
  },
  {
    name: "site-rule-left",
    scene: { ruled: ["example.com"], rejects: ["updateDynamicRules"] },
    title: "Ads are not being blocked",
  },
  {
    name: "cannot-run-paused",
    scene: { ...paused, url: "chrome://newtab/" },
    title: "Cannot run on this page",
  },
  {
    name: "paused-reload-offer",
    scene: { count: 10 },
    title: "Paused until",
    press: ["Pause for"],
  },
  {
    name: "site-off-reload-offer",
    scene: { count: 10 },
    title: "Off on example.com",
    press: ["Block on"],
  },
  {
    name: "pause-not-saved",
    scene: { count: 10, rejects: ["createAlarm"] },
    title: "Blocking ads only",
    press: ["Pause for"],
  },
  {
    name: "cannot-run",
    scene: { url: "chrome://newtab/" },
    title: "Cannot run on this page",
  },
  {
    name: "not-blocking",
    scene: { blocking: false, rejects: ["updateEnabledRulesets"] },
    title: "Ads are not being blocked",
  },
  {
    name: "still-blocking",
    scene: { stored: { ads: false }, rejects: ["updateEnabledRulesets"] },
    title: "Ads are still being blocked",
  },
  {
    name: "unknown",
    scene: { rejects: ["getEnabledRulesets"] },
    title: "Shield could not check its state",
  },
  {
    name: "reload-offer",
    scene: { count: 10 },
    title: "Nothing is being blocked",
    press: ["Block ads"],
  },
  {
    name: "not-saved",
    scene: { count: 10, rejects: ["set"] },
    title: "Blocking ads only",
    press: ["Block ads"],
  },
  {
    name: "not-saved-everywhere",
    scene: { url: "chrome://newtab/", rejects: ["set"] },
    title: "Cannot run on this page",
    press: ["Shield on everywhere"],
  },
];

/** Text that the popup does not show in full. Runs in the popup. */
function clipped(): string[] {
  const found: string[] = [];
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) found.push("scrolls sideways");
  for (const element of document.querySelectorAll("body *")) {
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") continue;
    for (const node of element.childNodes) {
      const words = node.textContent?.trim();
      if (node.nodeType !== Node.TEXT_NODE || !words) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const line of range.getClientRects()) {
        if (line.left < -0.5 || line.right > root.clientWidth + 0.5) {
          found.push(`outside the popup: ${words}`);
        }
        for (
          let box: Element | null = element;
          box && box !== document.body && box !== root;
          box = box.parentElement
        ) {
          const { overflowX, overflowY } = getComputedStyle(box);
          if (overflowX === "visible" && overflowY === "visible") continue;
          const bounds = box.getBoundingClientRect();
          // Text for screen readers only is kept in a box of one pixel.
          if (bounds.width <= 1) break;
          if (
            line.left < bounds.left - 0.5 ||
            line.right > bounds.right + 0.5 ||
            line.top < bounds.top - 1.5 ||
            line.bottom > bounds.bottom + 1.5
          ) {
            found.push(`cut off: ${words}`);
          }
        }
      }
    }
  }
  return [...new Set(found)];
}

/**
 * How tall the popup is, and the controls that cannot be brought into its
 * height, which a browser limits to 600 px. Runs in the popup.
 */
function reach(): { height: number; unreached: string[] } {
  const root = document.documentElement;
  const height = root.scrollHeight;
  const fixed = [root, document.body].some(
    (box) => getComputedStyle(box).overflowY === "hidden",
  );
  const unreached: string[] = [];
  for (const control of document.querySelectorAll<HTMLElement>(
    '[role="switch"], button',
  )) {
    control.scrollIntoView({ block: "nearest" });
    const box = control.getBoundingClientRect();
    if (box.top < -0.5 || box.bottom > innerHeight + 0.5 || box.height === 0) {
      unreached.push(control.textContent?.trim() || control.id);
    }
  }
  if (height > innerHeight && fixed) unreached.push("the popup cannot scroll");
  window.scrollTo(0, 0);
  return { height, unreached };
}

let failures = 0;
function expect(what: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  if (!ok) console.log(`  FAIL ${what} ${detail}`);
}

const size = (browser: Browser, page: Page, width: number) =>
  browser.send(
    "Emulation.setDeviceMetricsOverride",
    { width, height: 600, deviceScaleFactor: 1, mobile: false },
    page.sessionId,
  );

async function show(
  browser: Browser,
  address: string,
  scene: Scene,
  scheme: string,
): Promise<Page> {
  const { targetId } = await browser.send<{ targetId: string }>(
    "Target.createTarget",
    { url: "about:blank" },
  );
  const tab = await browser.attach(targetId);
  const send = (method: string, params: object) =>
    browser.send(method, params, tab.sessionId);
  await send("Page.enable", {});
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(${standIn})(${JSON.stringify(scene)})`,
  });
  await size(browser, tab, 360);
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: scheme }],
  });
  await send("Page.navigate", { url: address });
  return tab;
}

const title = (page: Page) =>
  page.evaluate<string>("document.querySelector('.status-title')?.innerText");

const press = (page: Page, label: string) =>
  page.evaluate(
    `[...document.querySelectorAll('[role="switch"], button')].find((c) =>
       (c.labels?.length ? [...c.labels].map((l) => l.innerText).join("") : c.innerText)
         .includes(${JSON.stringify(label)})).click()`,
  );

async function check(name: BrowserName, shots: string | undefined) {
  const web = await server();
  const browser = start(name, web.port, {});
  try {
    const { product } = await browser.send<{ product: string }>(
      "Browser.getVersion",
    );
    console.log(`\n${name}: ${product}, new profile`);
    const { id } = await browser.send<{ id: string }>(
      "Extensions.loadUnpacked",
      { path: join(app, `.output/${name}-mv3`) },
    );
    const address = `chrome-extension://${id}/popup.html`;
    const backgrounds: Record<string, string> = {};

    for (const scheme of ["light", "dark"]) {
      for (const variant of variants) {
        const what = `${variant.name}, ${scheme}`;
        const page = await show(browser, address, variant.scene, scheme);
        for (const label of variant.press ?? []) {
          await until(what, () => title(page), Boolean);
          await press(page, label);
        }
        await until(
          what,
          () => title(page),
          (t) => !!t?.startsWith(variant.title),
        ).catch(async () => expect(what, false, `title: ${await title(page)}`));
        await pause(150);
        // A popup taller than its limit is widened by the browser for the
        // scrollbar. A window of a fixed width has to be widened the same.
        const bar = await page.evaluate<number>(
          "innerWidth - document.documentElement.clientWidth",
        );
        if (bar > 0) await size(browser, page, 360 + bar);
        const problems = await page.evaluate<string[]>(`(${clipped})()`);
        expect(what, problems.length === 0, problems.join("; "));
        const { height, unreached } = await page.evaluate<
          ReturnType<typeof reach>
        >(`(${reach})()`);
        expect(what, unreached.length === 0, `no reach: ${unreached}`);
        if (height > 600 || variant.name.startsWith("not-hiding")) {
          console.log(`  ${what}: ${height} px tall`);
        }
        backgrounds[scheme] = await page.evaluate<string>(
          "getComputedStyle(document.querySelector('.screen')).backgroundColor",
        );
        if (shots) {
          const { data } = await browser.send<{ data: string }>(
            "Page.captureScreenshot",
            { captureBeyondViewport: true },
            page.sessionId,
          );
          writeFileSync(
            join(shots, `${name}-${variant.name}-${scheme}.png`),
            Buffer.from(data, "base64"),
          );
        }
        await browser.send("Target.closeTarget", { targetId: page.targetId });
      }
      console.log(`  ${scheme}: ${variants.length} variants looked at`);
    }
    expect(
      "light and dark differ",
      backgrounds.light !== backgrounds.dark,
      JSON.stringify(backgrounds),
    );

    // Every control by keyboard alone, one after the other in one popup.
    const page = await show(
      browser,
      address,
      { count: 2, ...current },
      "light",
    );
    const key = async (name: "Tab" | "Enter" | " ") => {
      const code = { Tab: 9, Enter: 13, " ": 32 }[name];
      for (const type of ["keyDown", "keyUp"]) {
        await browser.send(
          "Input.dispatchKeyEvent",
          {
            type,
            key: name,
            windowsVirtualKeyCode: code,
            ...(type === "keyDown" &&
              name !== "Tab" && { text: name === "Enter" ? "\r" : " " }),
          },
          page.sessionId,
        );
      }
    };
    const focused = () =>
      page.evaluate<string>(
        `(() => { const c = document.activeElement;
           if (c === document.body) return "";
           return c.labels?.length
             ? [...c.labels].map((l) => l.innerText).join("")
             : c.innerText; })()`,
      );
    const step = async (label: string, then: string) => {
      let found = false;
      for (let tries = 0; tries < 12 && !found; tries += 1) {
        await key("Tab");
        found = (await focused()).includes(label);
      }
      expect(`Tab reaches "${label}"`, found);
      const isSwitch = await page.evaluate<boolean>(
        "document.activeElement.getAttribute('role') === 'switch'",
      );
      const height = await page.evaluate<number>(
        `(document.activeElement.closest(".row") ?? document.activeElement)
           .getBoundingClientRect().height`,
      );
      expect(`"${label}" is at least 44 px high`, height >= 44, `${height}`);
      await key(isSwitch ? " " : "Enter");
      await until(
        label,
        () => title(page),
        (t) => !!t?.startsWith(then),
      );
      await pause(100);
      // The focus stays on the control, or goes to the title when it is gone.
      const now = await page.evaluate<string>(
        "document.activeElement.className + '|' + document.activeElement.tagName",
      );
      expect(`focus after "${label}"`, !now.endsWith("|BODY"), now);
      console.log(
        `  ${isSwitch ? "Space" : "Enter"} on "${label}": ${await title(page)}`,
      );
    };
    await until(
      "on",
      () => title(page),
      (t) => t === "Blocking ads only",
    );
    await step("Block on", "Off on example.com");
    await step("Turn on for this site", "Blocking ads only");
    await step("Block ads", "Nothing is being blocked");
    await step("Block ads", "Blocking ads only");
    await step("Pause for", "Paused until");
    await step("Resume now", "Blocking ads only");
    await step("Shield on everywhere", "Off everywhere");
    await step("Turn on everywhere", "Blocking ads only");
    await step("Block on", "Off on example.com");
    await step("Pause for", "Paused until");
    await step("Resume now", "Off on example.com");
    await step("Shield on everywhere", "Off everywhere");
    await step("Turn on everywhere", "Off on example.com");
    await step("Turn on for this site", "Blocking ads only");
    // Back under the choice the page was loaded with, so nothing is owed.
    expect(
      "no reload once switched back",
      !(await textOf(page)).includes("Reload page"),
    );
    await step("Block ads", "Nothing is being blocked");
    await press(page, "Reload page");
    await pause(200);
    const after = await page.evaluate<{ reloaded: number; closed: number }>(
      "globalThis.standIn",
    );
    expect("Reload page", after.reloaded === 1 && after.closed === 1);
    console.log(`  pressed "Reload page": the tab was reloaded once`);

    const limited = await show(browser, address, { noAccess: true }, "light");
    await until("no access", () => title(limited), Boolean);
    await press(limited, "Open extension details");
    await pause(200);
    const opened = await limited.evaluate<string[]>(
      "globalThis.standIn.opened",
    );
    expect(
      "Open extension details",
      opened[0] === `chrome://extensions/?id=${id}`,
    );

    // Ending a pause or the master switch on a site that is off changes nothing
    // on its pages, so no reload is offered.
    for (const [label, stored] of [
      ["Resume now", { offSites: ["example.com"], pausedUntil: later }],
      ["Turn on everywhere", { offSites: ["example.com"], enabled: false }],
    ] as const) {
      const still = await show(
        browser,
        address,
        { stored, blocking: false },
        "light",
      );
      await until(label, () => title(still), Boolean);
      await press(still, label);
      await until(
        label,
        () => title(still),
        (t) => t === "Off on example.com",
      );
      expect(
        `no reload after "${label}" on a site that is off`,
        !(await textOf(still)).includes("Reload page"),
      );
    }

    // A pause that ends while the popup is open.
    const ending = await show(
      browser,
      address,
      { stored: { pausedUntil: Date.now() + 5000 }, blocking: false },
      "light",
    );
    await until(
      "paused",
      () => title(ending),
      (t) => !!t?.startsWith("Paused until"),
    );
    await until(
      "the pause to end",
      () => title(ending),
      (t) => t === "Blocking ads only",
    );
    console.log("  a pause that ends with the popup open: Blocking ads only");

    // Where the page does not say when it was loaded, the offer follows the
    // changes made in the popup, and goes when the choice is switched back.
    const unsure = await show(browser, address, {}, "light");
    await until("on", () => title(unsure), Boolean);
    for (const [then, offered] of [
      ["Nothing is being blocked", true],
      ["Blocking ads only", false],
    ] as const) {
      await press(unsure, "Block ads");
      await until(
        then,
        () => title(unsure),
        (t) => t === then,
      );
      expect(
        `unknown load time, ${then}: offer ${offered}`,
        (await textOf(unsure)).includes("Reload page") === offered,
      );
    }

    // A click of the mouse on a switch that stays leaves the focus on it, and
    // the title that takes it from a control that is gone has no box.
    const clicked = await show(browser, address, current, "dark");
    await until("on", () => title(clicked), Boolean);
    const click = async (label: string) => {
      const { x, y } = await clicked.evaluate<{ x: number; y: number }>(
        `(() => { const c = [...document.querySelectorAll('[role="switch"], button')]
             .find((c) => (c.labels?.length ? [...c.labels].map((l) => l.innerText).join("") : c.innerText)
               .includes(${JSON.stringify(label)}));
           const box = (c.getAttribute("role") === "switch"
             ? c.closest(".row").querySelector(".astryx-switch") : c).getBoundingClientRect();
           return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`,
      );
      for (const type of ["mousePressed", "mouseReleased"]) {
        await browser.send(
          "Input.dispatchMouseEvent",
          { type, x, y, button: "left", clickCount: 1 },
          clicked.sessionId,
        );
      }
    };
    const holder = () =>
      clicked.evaluate<{ label: string; outline: string }>(
        `(() => { const c = document.activeElement;
           return { label: c.labels?.length
               ? [...c.labels].map((l) => l.innerText).join("") : c.innerText,
             outline: getComputedStyle(c).outlineStyle }; })()`,
      );
    await click("Block ads");
    await until(
      "ads off",
      () => title(clicked),
      (t) => t === "Nothing is being blocked",
    );
    await pause(100);
    const kept = await holder();
    expect(
      "a clicked switch keeps the focus",
      kept.label === "Block ads",
      kept.label,
    );
    await click("Pause for");
    await until(
      "paused",
      () => title(clicked),
      (t) => !!t?.startsWith("Paused until"),
    );
    await pause(100);
    const moved = await holder();
    expect(
      "the title takes the focus from a control that is gone",
      moved.label.startsWith("Paused until"),
      moved.label,
    );
    expect("and shows no box", moved.outline === "none", moved.outline);
    if (shots) {
      const { data } = await browser.send<{ data: string }>(
        "Page.captureScreenshot",
        {},
        clicked.sessionId,
      );
      writeFileSync(
        join(shots, `${name}-title-focused.png`),
        Buffer.from(data, "base64"),
      );
    }

    // The check has to see a fault it is meant to see.
    for (const [fault, style] of [
      [
        "a cut title",
        ".status-title{width:40px;overflow:hidden;white-space:nowrap}",
      ],
      ["a wide row", ".row{min-width:420px}"],
    ]) {
      await page.evaluate(
        `document.head.insertAdjacentHTML("beforeend", "<style id='plant'>${style}</style>")`,
      );
      const seen = await page.evaluate<string[]>(`(${clipped})()`);
      expect(`planted ${fault} is seen`, seen.length > 0);
      console.log(`  planted ${fault}: ${seen[0] ?? "not seen"}`);
      await page.evaluate("document.getElementById('plant').remove()");
    }
    expect("text after the plants", (await textOf(page)).length > 0);
  } finally {
    await browser.close();
    web.close();
  }
}

const { values } = parseArgs({
  options: { browser: { type: "string" }, shots: { type: "string" } },
});
const names: BrowserName[] = ["chrome", "edge"];
const chosen = names.filter((n) => !values.browser || n === values.browser);
if (chosen.length === 0) {
  console.error("--browser is chrome or edge");
  process.exit(1);
}
const shots = values.shots ? resolve(values.shots) : undefined;
if (shots) mkdirSync(shots, { recursive: true });
for (const name of chosen) await check(name, shots);
console.log(failures === 0 ? "\nPASS" : `\nFAIL: ${failures}`);
if (failures > 0) process.exit(1);
