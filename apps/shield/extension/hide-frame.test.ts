import { describe, expect, it, vi } from "vitest";
import { fakeApi } from "./fake-api.ts";
import { hideIn, type Sender } from "./hide-frame.ts";
import type { Plan } from "./hide-match.ts";
import { change } from "./settings.ts";

const page = "https://news.example.com/article";
const sender: Sender = {
  tab: { id: 7, url: page },
  documentId: "D1",
  url: page,
};
const target = { tabId: 7, documentIds: ["D1"] };
const sheet = { target, files: ["hiding/generic.css"], origin: "USER" };
const own = { target, css: ".ad{display:none!important}\n", origin: "USER" };

async function run(
  from: Sender = sender,
  stored: Record<string, unknown> = {},
  plan: Plan = { generic: true, css: own.css },
) {
  const { api, state } = fakeApi({ stored });
  const asked: [string, string[]][] = [];
  await hideIn(
    api,
    (host, addresses) => {
      asked.push([host, addresses]);
      return plan;
    },
    from,
  );
  return { inserted: state.inserted, asked };
}

describe("a document that asks", () => {
  it("gets the sheet and its own rules, as styles of the user", async () => {
    expect(await run()).toEqual({
      inserted: [sheet, own],
      asked: [["news.example.com", [page, page]]],
    });
  });

  it("sends both without waiting for one to be taken", async () => {
    const { api } = fakeApi();
    const sent: unknown[] = [];
    // The browser never answers here.
    api.scripting.insertCSS = ((injection: unknown) => {
      sent.push(injection);
      return new Promise<void>(() => undefined);
    }) as typeof api.scripting.insertCSS;
    void hideIn(api, () => ({ generic: true, css: own.css }), sender);
    await vi.waitFor(() => expect(sent).toEqual([sheet, own]));
  });

  it.each([
    ["without the sheet", { generic: false, css: own.css }, [own]],
    ["without rules of its own", { generic: true, css: "" }, [sheet]],
    ["with nothing", { generic: false, css: "" }, []],
  ])("can be one %s", async (_name, plan, inserted) => {
    expect((await run(sender, {}, plan)).inserted).toEqual(inserted);
  });

  it.each([
    ["everything is off", { enabled: false }],
    ["ads are off", { ads: false }],
    ["Shield is paused", { pausedUntil: Date.now() + 60_000 }],
    ["its site is off", { offSites: ["example.com"] }],
  ])("gets nothing while %s", async (_name, stored) => {
    expect((await run(sender, stored)).inserted).toEqual([]);
  });

  it("gets rules again once the pause is over", async () => {
    const stored = { pausedUntil: Date.now() - 1 };
    expect((await run(sender, stored)).inserted).toHaveLength(2);
  });
});

describe("a frame", () => {
  const frame = (url: string, origin?: string): Sender => ({
    ...sender,
    url,
    ...(origin && { origin }),
  });

  it("is judged by its own address for the rules", async () => {
    const { asked } = await run(frame("https://ads.other.test/box"));
    expect(asked).toEqual([
      ["ads.other.test", ["https://ads.other.test/box", page]],
    ]);
  });

  it("gets nothing on a page of a site that is off", async () => {
    const { inserted } = await run(frame("https://ads.other.test/box"), {
      offSites: ["example.com"],
    });
    expect(inserted).toEqual([]);
  });

  it("of a site that is off, on another page, is judged by the page", async () => {
    const { inserted } = await run(frame("https://ads.other.test/box"), {
      offSites: ["other.test"],
    });
    expect(inserted).toHaveLength(2);
  });

  it("without an address of its own is judged by its origin", async () => {
    const { asked } = await run(frame("about:blank", "https://inner.test"));
    expect(asked[0]?.[0]).toBe("inner.test");
  });

  it("with neither is judged by the page", async () => {
    const { asked } = await run(frame("about:blank", "null"));
    expect(asked[0]?.[0]).toBe("news.example.com");
  });
});

// The tab still shows the page before it, here one of a site that is off.
describe("a document that is prerendered", () => {
  const before = "https://off.test/start";
  const stored = { offSites: ["off.test"] };
  const prerendered = (url: string, origin?: string): Sender => ({
    tab: { id: 7, url: before },
    documentId: "D1",
    documentLifecycle: "prerender",
    url,
    ...(origin && { origin }),
  });

  it.each<[string, Sender]>([
    ["itself", prerendered(page)],
    ["its frame without an address", prerendered("about:blank", page)],
  ])("is judged by its own page: %s", async (_name, from) => {
    const { inserted, asked } = await run(from, stored);
    expect(inserted).toEqual([sheet, own]);
    expect(asked).toEqual([["news.example.com", [page, page]]]);
  });

  it("gets nothing when its own site is off", async () => {
    const { inserted } = await run(
      { ...prerendered(page), tab: { id: 7, url: "https://on.test/" } },
      { offSites: ["example.com"] },
    );
    expect(inserted).toEqual([]);
  });

  it("gets rules after a page that is not of the web", async () => {
    const from = { ...prerendered(page), tab: { id: 7 } };
    expect((await run(from)).inserted).toHaveLength(2);
  });
});

describe("nothing is put anywhere", () => {
  it.each<[string, Sender]>([
    ["without a tab", { documentId: "D1", url: page }],
    ["without a document", { tab: sender.tab, url: page }],
    ["on a page that is not of the web", { ...sender, tab: { id: 7 } }],
  ])("%s", async (_name, from) => {
    expect((await run(from)).inserted).toEqual([]);
  });

  it("while a change that turns blocking off is under way", async () => {
    const { api, state } = fakeApi();
    const changing = change(api, { enabled: false });
    await hideIn(api, () => ({ generic: true, css: own.css }), sender);
    await changing;
    expect(state.inserted).toEqual([]);
  });
});
