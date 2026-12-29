import { createElement } from "react";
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
import type { Status } from "./status.ts";

const t: Text = (key, substitution) =>
  messages[key].message.replace("$COUNT$", substitution ?? "");

const settings = { enabled: true, ads: true };
const on = (ads: number | undefined): Status => ({
  kind: "on",
  site: "example.com",
  ads,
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
  [10, "Blocked on this page: 10 ads."],
  [1, "Blocked on this page: 1 ad."],
  [0, "Nothing blocked on this page so far."],
  [1284, "Blocked on this page: 1,284 ads."],
  [undefined, "the ads on this page could not be counted."],
])("says what was blocked for %s ads", (ads, sentence) => {
  const shown = popup(on(ads));
  expect(shown.text).toContain(sentence);
  expect(shown.text).toContain("Blocking ads only");
  expect(shown.text).toContain("example.com");
  expect(shown.switches).toBe(2);
});

it.each<[string, Status, number, string]>([
  ["on", on(3), 2, "part"],
  ["ads off", { kind: "adsOff", site: "example.com" }, 2, "none"],
  ["off", { kind: "off" }, 0, "off"],
  ["cannot run", { kind: "cannotRun", settings }, 1, "cannotRun"],
  ["not blocking", { kind: "problem", fault: "notBlocking" }, 0, "problem"],
  ["still blocking", { kind: "problem", fault: "stillBlocking" }, 0, "problem"],
  ["unknown", { kind: "problem", fault: "unknown" }, 0, "problem"],
])("shows only the controls that work: %s", (_name, status, switches, icon) => {
  const shown = popup(status);
  expect(shown.switches).toBe(switches);
  expect(shown.icon).toBe(icon);
  // Nothing may claim that pop-ups are blocked.
  expect(shown.text).not.toMatch(/pop-ups (are|were)|and pop-ups/i);
});

it("offers to turn on again from off", () => {
  expect(popup({ kind: "off" }).text).toContain("Turn on everywhere");
});

it("says that a change was not saved", () => {
  expect(popup(on(1), { saveFailed: true }).text).toContain(
    "The change was not saved",
  );
  expect(popup(on(1)).text).not.toContain("The change was not saved");
});

it("offers a reload after a change, where there is a page to reload", () => {
  expect(popup(on(1), { reload: true }).text).toContain("Reload page");
  expect(popup({ kind: "off" }, { reload: true }).text).toContain(
    "Reload page",
  );
  expect(
    popup({ kind: "cannotRun", settings }, { reload: true }).text,
  ).not.toContain("Reload page");
});
