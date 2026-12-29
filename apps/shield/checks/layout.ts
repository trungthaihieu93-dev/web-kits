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
  stored?: Record<string, boolean>;
  blocking?: boolean;
  count?: number;
  hangs?: boolean;
  rejects?: string[];
};

/** Runs in the popup before its own code, in place of the browser. */
function standIn(scene: Scene): void {
  const state = {
    stored: { ...scene.stored },
    blocking: scene.blocking ?? true,
    reloaded: 0,
    closed: 0,
  };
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
  });
  put(api.tabs as object, {
    query: async () => [
      { id: 1, url: scene.url ?? "https://news.example.com/article" },
    ],
    reload: async () => {
      state.reloaded += 1;
    },
  });
  window.close = () => {
    state.closed += 1;
  };
  Object.assign(globalThis, { standIn: state });
}

const longSite = `https://${"a-very-long-name-of-a-news-site".repeat(2)}.${"and-its-section".repeat(3)}.example.com.vn/`;

type Variant = {
  name: string;
  scene: Scene;
  title: string;
  /** Switches to press before looking. */
  press?: string[];
};

const variants: Variant[] = [
  { name: "checking", scene: { hangs: true }, title: "Checking this page…" },
  { name: "on", scene: { count: 10 }, title: "Blocking ads only" },
  { name: "on-one", scene: { count: 1 }, title: "Blocking ads only" },
  { name: "on-zero", scene: {}, title: "Blocking ads only" },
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

let failures = 0;
function expect(what: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  if (!ok) console.log(`  FAIL ${what} ${detail}`);
}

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
  await send("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 600,
    deviceScaleFactor: 1,
    mobile: false,
  });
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
          (t) => t === variant.title,
        ).catch(async () => expect(what, false, `title: ${await title(page)}`));
        await pause(150);
        const problems = await page.evaluate<string[]>(`(${clipped})()`);
        expect(what, problems.length === 0, problems.join("; "));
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

    // Each control, one after the other in one popup.
    const page = await show(browser, address, { count: 2 }, "light");
    const step = async (label: string, then: string) => {
      await press(page, label);
      await until(
        label,
        () => title(page),
        (t) => t === then,
      );
      console.log(`  pressed "${label}": ${then}`);
    };
    await until(
      "on",
      () => title(page),
      (t) => t === "Blocking ads only",
    );
    await step("Block ads", "Nothing is being blocked");
    await step("Block ads", "Blocking ads only");
    await step("Shield on everywhere", "Off everywhere");
    await step("Turn on everywhere", "Blocking ads only");
    expect(
      "focus moves to the title when its button is gone",
      await until(
        "focus",
        () => page.evaluate<string>("document.activeElement.className"),
        (c) => c === "status-title",
      ).then(Boolean),
    );
    await press(page, "Reload page");
    await pause(200);
    const after = await page.evaluate<{ reloaded: number; closed: number }>(
      "globalThis.standIn",
    );
    expect("Reload page", after.reloaded === 1 && after.closed === 1);
    console.log(`  pressed "Reload page": the tab was reloaded once`);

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
