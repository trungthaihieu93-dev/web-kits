// The site loads its pages from outside its folder, and a wrong path there
// builds a site with an empty sidebar. This reads the built home page and fails
// when the sidebar does not link every page of `docs/`.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** The address on the site of a page, given its path inside `docs/`. */
function address(page: string): string {
  const id = page
    .replaceAll("\\", "/")
    .replace(/\.md$/, "")
    .replace(/(^|\/)index$/, "");
  return id === "" ? "/" : `/${id}/`;
}

export function sidebarProblems(docs: string, html: string): string[] {
  const sidebar = /<nav class="sidebar[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
  const linked = new Set(
    [...sidebar.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map((match) => match[1]),
  );
  const pages = readdirSync(docs, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".md"))
    .sort();
  if (pages.length === 0) return ["docs/: holds no page"];
  return pages
    .filter((page) => !linked.has(address(page)))
    .map((page) => `the sidebar has no link to ${address(page)}`);
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? "")).href) {
  // Run by the build of `apps/docs`, from that folder.
  const problems = sidebarProblems(
    join("..", "..", "docs"),
    readFileSync(join("dist", "index.html"), "utf8"),
  );
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log("The sidebar links every page of docs/.");
}
