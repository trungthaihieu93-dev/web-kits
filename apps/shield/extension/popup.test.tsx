import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Popup,
  type PopupProps,
  type Text,
} from "../entrypoints/popup/view.tsx";
import messages from "../public/_locales/en/messages.json" with {
  type: "json",
};
import { fakeApi } from "./fake-api.ts";
import type { PageLoad } from "./page-load.ts";
import { change, type Patch, turnSite } from "./settings.ts";
import { readStatus, type Status } from "./status.ts";

const t: Text = (key, substitution) =>
  messages[key].message.replace(/\$[A-Z]+\$/, substitution ?? "");

const siteOff: Status = {
  kind: "siteOff",
  site: "example.com",
  covering: ["example.com"],
  ads: true,
  load: "current",
};

const settings = {
  enabled: true,
  ads: true,
  offSites: [],
  pausedUntil: 0,
};
const on = (ads: number | undefined): Status => ({
  kind: "on",
  site: "example.com",
  ads,
  load: "current",
});

function popup(status: Status | undefined, more: Partial<PopupProps> = {}) {
  const html = renderToStaticMarkup(
    createElement(Popup, {
      t,
      status,
      slow: true,
      saveFailed: false,
      reload: false,
      onChange: () => undefined,
      onReload: () => undefined,
      ...more,
    }),
  );
  return {
    text: html.replace(/<style[\s\S]*?<\/style>|<[^>]*>/g, " "),
    switches: html.match(/role="switch"/g)?.length ?? 0,
    icon: /data-icon="(\w+)"/.exec(html)?.[1],
  };
}

describe("before the browser has answered", () => {
  it("shows the name only", () => {
    const shown = popup(undefined, { slow: false });
    expect(shown.text.trim()).toBe("Shield");
  });

  it("then says it is checking, and never that it is on", () => {
    const shown = popup(undefined);
    expect(shown.text).toContain("Checking this page…");
    expect(shown.text).not.toMatch(/Blocking|Blocked|Ad blocking/);
    expect(shown.switches).toBe(0);
  });
});

it.each([
  [10, "Blocked on this page: 10 ad requests."],
  [1, "Blocked on this page: 1 ad request."],
  [0, "Many pages have no ads, so this is normal."],
  [1284, "Blocked on this page: 1,284 ad requests."],
  [undefined, "the ads on this page could not be counted."],
])("says what was blocked for %s ads", (ads, sentence) => {
  const shown = popup(on(ads));
  expect(shown.text).toContain(sentence);
  expect(shown.text).toContain("Blocking ads only");
  expect(shown.text).toContain("example.com");
  expect(shown.switches).toBe(3);
});

it.each<[string, Status, number, string]>([
  ["on", on(3), 3, "part"],
  [
    "ads off",
    { kind: "adsOff", site: "example.com", load: "current" },
    3,
    "none",
  ],
  ["off", { kind: "off", load: "current" }, 0, "off"],
  [
    "paused",
    { kind: "paused", until: 1, ads: true, load: "current" },
    0,
    "paused",
  ],
  ["off for the site", siteOff, 1, "siteOff"],
  ["cannot run", { kind: "cannotRun", settings }, 1, "cannotRun"],
  ["not blocking", { kind: "problem", fault: "notBlocking" }, 0, "problem"],
  ["still blocking", { kind: "problem", fault: "stillBlocking" }, 0, "problem"],
  ["not applied", { kind: "problem", fault: "notApplied" }, 0, "problem"],
  [
    "no access",
    { kind: "problem", fault: "noAccess", site: "example.com" },
    0,
    "problem",
  ],
  ["unknown", { kind: "problem", fault: "unknown" }, 0, "problem"],
])("shows only the controls that work: %s", (_name, status, switches, icon) => {
  const shown = popup(status);
  expect(shown.switches).toBe(switches);
  expect(shown.icon).toBe(icon);
  // Nothing may claim that pop-ups are blocked.
  expect(shown.text).not.toMatch(/pop-ups (are|were)|and pop-ups/i);
});

it("offers to turn on again from off", () => {
  expect(popup({ kind: "off", load: "current" }).text).toContain(
    "Turn on everywhere",
  );
});

it("says that a change was not saved", () => {
  expect(popup(on(1), { saveFailed: true }).text).toContain(
    "The change was not saved",
  );
  expect(popup(on(1)).text).not.toContain("The change was not saved");
});

const loaded = (load: PageLoad, status = on(0)) =>
  ({ ...status, load }) as Status;

it.each<[PageLoad, string]>([
  ["stale", "Reload to apply the change"],
  ["early", "Reload to block ads on this page"],
])(
  "offers a reload for a page that was %s, without a change here",
  (load, title) => {
    for (const status of [loaded(load), loaded(load, siteOff)]) {
      const { text } = popup(status);
      expect(text).toContain(title);
      expect(text).toContain(
        "Text you have not sent yet on the page may be lost.",
      );
      expect(text).toContain("Reload page");
      expect(text).not.toContain("this is normal");
    }
  },
);

it.each<PageLoad>(["current", "switchedBack"])(
  "offers no reload for a page that is %s, whatever was changed here",
  (load) => {
    expect(popup(loaded(load), { reload: true }).text).not.toContain(
      "Reload page",
    );
  },
);

it.each<PageLoad>(["stale", "early", "switchedBack", "unknown"])(
  "does not call zero normal for a page that is %s",
  (load) => {
    const { text } = popup(loaded(load));
    expect(text).toContain("Nothing blocked on this page so far.");
    expect(text).not.toContain("this is normal");
  },
);

it("keeps the count beside the offer", () => {
  const { text } = popup(loaded("early", on(2)));
  expect(text).toContain("Blocked on this page: 2 ad requests.");
  expect(text).toContain("Reload page");
});

it("goes by the change made here where the load time is not known", () => {
  expect(popup(loaded("unknown")).text).not.toContain("Reload page");
  expect(popup(loaded("unknown"), { reload: true }).text).toContain(
    "Reload to apply the change",
  );
  expect(
    popup({ kind: "problem", fault: "unknown" }, { reload: true }).text,
  ).toContain("Reload page");
  expect(
    popup({ kind: "cannotRun", settings }, { reload: true }).text,
  ).not.toContain("Reload page");
});

const until = new Date(2026, 0, 1, 14, 30).getTime();
const end = new Date(until).toLocaleTimeString([], {
  hour: "2-digit",
  minute: "2-digit",
});

it("names the site and offers the pause while on", () => {
  const { text } = popup(on(1));
  expect(text).toContain("Block on example.com");
  expect(text).toContain("Pause for 30 minutes");
});

it("says when a pause ends and offers to resume", () => {
  const { text } = popup({
    kind: "paused",
    until,
    ads: true,
    load: "current",
  });
  expect(text).toContain(`Paused until ${end}`);
  expect(text).toContain("Resume now");
  expect(text).not.toContain("Pause for");
});

it("offers to turn a site on again, with the switch and pause for all", () => {
  const { text } = popup(siteOff);
  expect(text).toContain("Off on example.com");
  expect(text).toContain("Turn on for this site");
  expect(text).toContain("Shield on everywhere");
  expect(text).toContain("Pause for 30 minutes");
});

it("shows the pause in place of the switch on a page it cannot run on", () => {
  const paused = {
    ...settings,
    pausedUntil: Date.now() + 60_000,
  };
  const shown = popup({ kind: "cannotRun", settings: paused });
  expect(shown.switches).toBe(0);
  expect(shown.text).toContain("Cannot run on this page");
  expect(shown.text).toContain("Paused until");
  expect(shown.text).toContain("Resume now");
});

it("has no pause button on a page it cannot run on", () => {
  expect(popup({ kind: "cannotRun", settings }).text).not.toContain(
    "Pause for",
  );
});

it("writes the steps to restore access, with a button where it works", () => {
  const status = {
    kind: "problem",
    fault: "noAccess",
    site: "example.com",
  } as const;
  const without = popup(status);
  expect(without.text).toContain("Limited on example.com");
  expect(without.text).toContain("On all sites");
  expect(without.text).not.toContain("Open extension details");
  expect(popup(status, { onDetails: () => undefined }).text).toContain(
    "Open extension details",
  );
});

it("says that the browser did not open its page", () => {
  expect(popup(on(1), { detailsFailed: true }).text).toContain(
    "The browser did not open that page",
  );
});

it.each<[Status, string, string]>([
  [
    siteOff,
    "Off for this site only. Other sites are still covered.",
    "Off for this site. Ad blocking is off, so nothing is blocked on other sites either.",
  ],
  [
    { kind: "paused", until: 1, ads: true, load: "current" },
    "This applies everywhere. Shield starts again by itself at that time.",
    "This applies everywhere. The pause ends by itself, but ad blocking is off, so nothing will be blocked then.",
  ],
])("claims no blocking while ads are off: %o", (status, on, off) => {
  expect(popup(status).text).toContain(on);
  const without = popup({ ...status, ads: false } as Status).text;
  expect(without).toContain(off);
  expect(without).not.toContain(on);
});

it("says that only websites are covered on a page it cannot run on", () => {
  expect(popup({ kind: "cannotRun", settings }).text).toContain(
    "Shield works only on websites. The browser also keeps extensions out of its own pages and extension stores.",
  );
});

/** The press handler of the button with a label, found without a document. */
function buttonOf(node: ReactNode, label: string): (() => void) | undefined {
  if (Array.isArray(node)) {
    return node.map((child) => buttonOf(child, label)).find(Boolean);
  }
  if (!isValidElement<Record<string, unknown>>(node)) return undefined;
  if (node.props.label === label && node.props.onClick) {
    return node.props.onClick as () => void;
  }
  return buttonOf(Object.values(node.props) as ReactNode[], label);
}

it("turns blocking on with one press where two sites cover the host", async () => {
  const host = "bucket.s3.amazonaws.com";
  const { api } = fakeApi({ url: `https://${host}/file` });
  await change(api, turnSite(host, false), host);
  await change(api, turnSite("amazonaws.com", false), host);

  let pressed: Patch | undefined;
  const view = Popup({
    t,
    status: await readStatus(api, new Set()),
    slow: true,
    saveFailed: false,
    reload: false,
    onChange: (patch) => {
      pressed = patch;
    },
    onReload: () => undefined,
  });
  buttonOf(view, t("turnSiteOn"))?.();
  if (!pressed) throw new Error("No button turned the site on.");
  await change(api, pressed, host);

  expect((await readStatus(api, new Set())).kind).toBe("on");
});
