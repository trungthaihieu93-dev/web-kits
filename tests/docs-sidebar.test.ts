import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sidebarProblems } from "../scripts/check-docs-sidebar.ts";
import { repository } from "./fixture-repository.ts";

const docs = () =>
  join(
    repository({
      "docs/index.md": "",
      "docs/layout.md": "",
      "docs/guide/index.md": "",
      "docs/guide/first-steps.md": "",
    }),
    "docs",
  );

const links = (...addresses: string[]) =>
  addresses.map((address) => `<a class="x" href="${address}">x</a>`).join("");
const all = ["/", "/layout/", "/guide/", "/guide/first-steps/"];
const sidebar = (inner: string) =>
  `<nav class="sidebar astro-x">${inner}</nav>`;

describe("the sidebar check", () => {
  it("passes when the sidebar links every page, nested ones too", () => {
    expect(sidebarProblems(docs(), sidebar(links(...all)))).toEqual([]);
  });

  it("fails on an empty sidebar, whatever else links the pages", () => {
    const html = `<header>${links(...all)}</header>${sidebar("")}${links(...all)}`;
    expect(sidebarProblems(docs(), html)).toHaveLength(all.length);
  });

  it("names a page the sidebar leaves out", () => {
    const html = sidebar(links("/", "/layout/", "/guide/"));
    expect(sidebarProblems(docs(), html)).toEqual([
      "the sidebar has no link to /guide/first-steps/",
    ]);
  });

  it("fails on a page without a sidebar", () => {
    expect(sidebarProblems(docs(), links(...all))).toHaveLength(all.length);
  });

  it("is part of the build of the docs site", () => {
    const manifest = JSON.parse(
      readFileSync(
        new URL("../apps/docs/package.json", import.meta.url),
        "utf8",
      ),
    );
    expect(manifest.scripts.build).toMatch(
      /&& node \.\.\/\.\.\/scripts\/check-docs-sidebar\.ts$/,
    );
    const turbo = readFileSync(
      new URL("../apps/docs/turbo.json", import.meta.url),
      "utf8",
    );
    expect(turbo).toContain("$TURBO_ROOT$/scripts/check-docs-sidebar.ts");
  });
});
