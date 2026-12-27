// The docs are written once, in `docs/`. This writes the plain copies in `llms/`
// and their index. With `--check` it writes nothing and fails when a copy is
// changed, missing or extra. It never deletes anything.
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { repositoryFiles } from "./repository.ts";

const source = "docs/";
const output = "llms/";
const index = `${output}llms.txt`;
const home = `${source}index.md`;
// Other names would get another address on the site than in `llms/`.
const pageName =
  /^docs\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

type Page = {
  path: string;
  title: string;
  description: string;
  body: string;
};

/** The same text on every system, whatever the checkout did to line ends. */
function readText(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
}

function isLine(value: unknown): value is string {
  return typeof value === "string" && /^[^\n]*\S[^\n]*$/.test(value.trim());
}

function readPage(root: string, path: string): Page | string {
  const found = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(
    readText(join(root, path)),
  );
  let data: unknown;
  try {
    data = found && parse(found[1] ?? "");
  } catch {
    data = null;
  }
  if (!found || typeof data !== "object" || data === null) {
    return `${path}: has no readable front matter`;
  }
  const { title, description, ...rest } = data as Record<string, unknown>;
  if (!isLine(title) || !isLine(description) || Object.keys(rest).length > 0) {
    return `${path}: front matter must hold "title" and "description", one line each, and nothing else`;
  }
  return {
    path,
    title: title.trim(),
    description: description.trim(),
    // Spaces at the start of the first line can make it a code block.
    body: (found[2] ?? "").replace(/^\n+/, "").trimEnd(),
  };
}

function present(root: string, folder: string): string[] {
  return repositoryFiles(root)
    .filter(
      (file) =>
        file.startsWith(folder) &&
        lstatSync(join(root, file), { throwIfNoEntry: false }),
    )
    .sort();
}

function isLink(root: string, file: string): boolean {
  // Without this a root that ends in a separator is never reached.
  const top = resolve(root);
  for (let path = join(top, file); path !== top; path = dirname(path)) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
      return true;
    }
  }
  return false;
}

/** What `llms/` has to hold, or what keeps it from being written. */
function expectedFiles(root: string): {
  files: Map<string, string>;
  problems: string[];
} {
  const problems: string[] = [];
  const pages: Page[] = [];
  const paths = present(root, source);
  for (const path of paths) {
    if (isLink(root, path)) {
      problems.push(`${path}: must be a file, not a link`);
    } else if (!pageName.test(path)) {
      problems.push(
        `${path}: a page is a .md file, named with lowercase letters, digits and hyphens`,
      );
    } else if (
      path.endsWith("/index.md") &&
      paths.includes(`${path.slice(0, -"/index.md".length)}.md`)
    ) {
      problems.push(
        `${path}: has the same address as a page next to its folder`,
      );
    } else {
      const page = readPage(root, path);
      if (typeof page === "string") problems.push(page);
      else pages.push(page);
    }
  }
  const first = pages.find((page) => page.path === home);
  if (!paths.includes(home)) problems.push(`${home}: is missing`);

  const files = new Map<string, string>();
  if (first) {
    const others = pages.filter((page) => page !== first);
    const entries = [first, ...others].map((page) => {
      const relative = page.path.slice(source.length);
      files.set(
        output + relative,
        `# ${page.title}\n\n> ${page.description}\n\n${page.body}\n`,
      );
      const title = page.title.replace(/[[\]\\]/g, "\\$&");
      return `- [${title}](${relative}): ${page.description}`;
    });
    files.set(
      index,
      `# ${first.title}\n\n> ${first.description}\n\n## Pages\n\n${entries.join("\n")}\n`,
    );
  }
  return { files, problems };
}

export function docsProblems(root: string): string[] {
  const { files, problems } = expectedFiles(root);
  if (problems.length > 0) return problems;

  const actual = present(root, output);
  for (const [file, content] of files) {
    if (!actual.includes(file)) {
      problems.push(`${file}: is missing; run \`bun run docs:md\``);
    } else if (isLink(root, file)) {
      problems.push(`${file}: must be a file, not a link`);
    } else if (readText(join(root, file)) !== content) {
      problems.push(
        `${file}: does not match ${source}; run \`bun run docs:md\``,
      );
    }
  }
  for (const file of actual) {
    if (!files.has(file)) {
      problems.push(`${file}: has no page in ${source}; delete it`);
    }
  }
  return problems;
}

/** Writes the copies that differ. Returns their paths. */
export function writeDocs(root: string): string[] {
  const { files, problems } = expectedFiles(root);
  if (problems.length > 0) return [];
  // Writing through a link would change a file somewhere else.
  for (const file of files.keys()) {
    if (isLink(root, file)) throw new Error(`${file}: a link is in the way`);
  }
  const written: string[] = [];
  for (const [file, content] of files) {
    const path = join(root, file);
    if (
      lstatSync(path, { throwIfNoEntry: false }) &&
      readFileSync(path, "utf8") === content
    ) {
      continue;
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    written.push(file);
  }
  return written;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? "")).href) {
  const root = realpathSync(process.cwd());
  const args = process.argv.slice(2);
  // A misspelled `--check` must not turn into a write.
  if (args.some((arg) => arg !== "--check")) {
    console.error("Usage: docs-md.ts [--check]");
    process.exit(1);
  }
  if (!args.includes("--check")) {
    for (const file of writeDocs(root)) console.log(`wrote ${file}`);
  }
  const problems = docsProblems(root);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log("The copies in llms/ match docs/.");
}
