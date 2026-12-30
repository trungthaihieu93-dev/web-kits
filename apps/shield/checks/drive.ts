// Drives the built extension in a real browser: a server on this computer that
// stands in for every host, and the popup opened the way a click opens it.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import {
  Browser,
  type BrowserName,
  type BrowserOptions,
  findBrowser,
  type Page,
} from "../rules/browser.ts";

export const app = resolve(import.meta.dirname, "..");

export const pause = (ms: number) =>
  new Promise((done) => setTimeout(done, ms));

export async function until<T>(
  what: string,
  read: () => Promise<T>,
  good: (value: T) => boolean,
): Promise<T> {
  let value: T | undefined;
  let failure: unknown;
  for (let tries = 0; tries < 200; tries += 1) {
    try {
      value = await read();
      if (good(value)) return value;
    } catch (error) {
      failure = error;
    }
    await pause(50);
  }
  throw new Error(
    `${what}: not seen; last ${JSON.stringify(value)} ${failure ?? ""}`,
  );
}

const picture =
  '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="teal"/></svg>';

export async function server() {
  const testPage = (name: string) =>
    readFileSync(join(app, "test-pages", name), "utf8");
  const page = testPage("ads.html");
  const boxes = testPage("boxes.html");
  const arrived: string[] = [];
  const listener = createServer((incoming, answer) => {
    const address = `http://${incoming.headers.host}${incoming.url}`;
    arrived.push(address);
    const { pathname } = new URL(address);
    // A service worker that asks for one listed address when told to.
    if (pathname === "/sw.js") {
      answer.writeHead(200, { "Content-Type": "text/javascript" });
      answer.end(
        "onmessage = async (event) => event.source.postMessage(await fetch(" +
          "'http://adnxs.com/sample.png', { mode: 'no-cors', cache: 'no-store' })" +
          ".then(() => 'loaded', () => 'blocked'));",
      );
      return;
    }
    const image = pathname.endsWith(".png");
    answer.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": image ? "image/svg+xml" : "text/html; charset=utf-8",
    });
    answer.end(
      image
        ? picture
        : pathname === "/ads.html"
          ? page
          : pathname === "/boxes.html"
            ? boxes
            : "<!doctype html><title>A page without ads</title><h1>No ads here</h1>",
    );
  });
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  const { port } = listener.address() as AddressInfo;
  return {
    arrived,
    port,
    close() {
      listener.closeAllConnections();
      listener.close();
    },
  };
}

export function start(
  name: BrowserName,
  port: number,
  options: BrowserOptions,
  args: string[] = [],
): Browser {
  return new Browser(
    findBrowser(name),
    [
      `--host-resolver-rules=MAP * 127.0.0.1:${port}`,
      "--no-proxy-server",
      // The last one lets Edge load an extension named on the command line.
      "--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,LocalNetworkAccessChecks,DisableLoadExtensionCommandLineSwitch",
      ...args,
    ],
    options,
  );
}

type Target = { targetId: string; type: string; url: string };

const targets = async (browser: Browser) =>
  (
    await browser.send<{ targetInfos: Target[] }>("Target.getTargets", {
      filter: [{}],
    })
  ).targetInfos;

/** Clicks the extension's button on a tab and returns the popup it opens. */
export async function openPopup(
  browser: Browser,
  id: string,
  tab: Page,
): Promise<Page> {
  await browser.send("Target.activateTarget", { targetId: tab.targetId });
  // The action belongs to the tab as a whole, one level above the page.
  const all = await targets(browser);
  const tabs = all.filter((target) => target.type === "tab");
  const { url } = all.find((t) => t.targetId === tab.targetId) as Target;
  const owner = tabs.find((target) => target.url === url) ?? tabs.at(-1);
  await browser.send("Extensions.triggerAction", {
    id,
    targetId: owner?.targetId,
  });
  const found = await until(
    "the popup",
    async () =>
      (await targets(browser)).find(
        (target) => target.url === `chrome-extension://${id}/popup.html`,
      ),
    (target) => target !== undefined,
  );
  const popup = await browser.attach((found as Target).targetId);
  await until(
    "the popup's answer",
    () => popup.evaluate<string>("document.body.innerText"),
    (text) => !!text && !/^Shield\s*(Checking this page…)?\s*$/.test(text),
  );
  return popup;
}

export async function closePopup(browser: Browser, popup: Page): Promise<void> {
  await popup.evaluate("window.close()").catch(() => undefined);
  await until(
    "the popup to close",
    () => targets(browser),
    (all) => !all.some((t) => t.targetId === popup.targetId),
  );
}

export const textOf = async (popup: Page) =>
  (await popup.evaluate<string>("document.body.innerText")).replace(
    /\s+/g,
    " ",
  );

export const clickSwitch = (popup: Page, label: string) =>
  popup.evaluate(
    `[...document.querySelectorAll('[role="switch"]')].find((input) =>
       [...input.labels].some((l) => l.innerText.includes(${JSON.stringify(label)}))
     ).click()`,
  );

export const clickButton = (popup: Page, label: string) =>
  popup.evaluate(
    `[...document.querySelectorAll("button")]
       .find((b) => b.innerText.includes(${JSON.stringify(label)})).click()`,
  );

/** Waits until the test page has an outcome for every request it makes. */
export const loaded = (tab: Page) =>
  until(
    "the test page",
    () =>
      tab.evaluate<string>(
        "document.body.dataset.done && document.getElementById('total').innerText",
      ),
    Boolean,
  );

/** What the service worker of the page's own site gets for a listed address. */
export const fromServiceWorker = (tab: Page) =>
  tab.evaluate<string>(`navigator.serviceWorker.register("/sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then((ready) => new Promise((done) => {
      navigator.serviceWorker.onmessage = (event) => done(event.data);
      ready.active.postMessage(1);
    }))`);

export async function worker(browser: Browser, id: string): Promise<Page> {
  const found = await until(
    "the service worker",
    async () =>
      (await targets(browser)).find(
        (t) =>
          t.type === "service_worker" &&
          t.url.startsWith(`chrome-extension://${id}/`),
      ),
    (target) => target !== undefined,
  );
  return browser.attach((found as Target).targetId);
}
