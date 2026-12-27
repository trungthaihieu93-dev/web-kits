// The agents read the same rules and skills, and specs and plans have one home.
// This fails when a copy drifts or a second place for either one appears.
// With `--sync` it writes the copy of the skills that Claude Code reads.
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { repositoryFiles } from "./repository.ts";

const sourceSkills = ".agents/skills/";
const copiedSkills = ".claude/skills/";
// Written by `openspec init` next to the skills; no agent reads it.
const looseFiles = new Set([`${sourceSkills}.openspec-target`]);
// Codex stops reading project instructions at 32 KiB.
const instructionLimit = 32 * 1024;

const instructionNames = new Set([
  "agents.md",
  "agents.override.md",
  "claude.md",
  "claude.local.md",
  "gemini.md",
]);
const openCodeConfig = /^opencode\.jsonc?$/;
const agentFolders = new Set([
  ".agent",
  ".agents",
  ".claude",
  ".codex",
  ".gemini",
  ".opencode",
]);
const otherSpecHomes = [
  ["docs", "superpowers"],
  ["docs", "specs"],
  ["docs", "plans"],
  ["docs", "adr"],
  ["plans"],
];

/** Committed or addable files that are still there. */
function presentFiles(root: string): string[] {
  return repositoryFiles(root).filter((file) =>
    lstatSync(join(root, file), { throwIfNoEntry: false }),
  );
}

function isLink(root: string, file: string): boolean {
  return lstatSync(join(root, file)).isSymbolicLink();
}

function rootFileProblems(root: string, files: string[]): string[] {
  const problems: string[] = [];
  const read = (file: string): string | undefined => {
    if (!files.includes(file)) {
      problems.push(`${file}: is missing`);
    } else if (isLink(root, file)) {
      problems.push(`${file}: must be a file, not a link`);
    } else {
      return readFileSync(join(root, file), "utf8");
    }
    return undefined;
  };

  const rules = read("AGENTS.md");
  if (rules !== undefined && rules.trim() === "") {
    problems.push("AGENTS.md: is empty");
  }
  if (rules !== undefined && Buffer.byteLength(rules) > instructionLimit) {
    problems.push("AGENTS.md: is larger than 32 KiB");
  }
  const claude = read("CLAUDE.md");
  if (claude !== undefined && !/^@AGENTS\.md\r?\n?$/.test(claude)) {
    problems.push('CLAUDE.md: must hold only the line "@AGENTS.md"');
  }
  return problems;
}

/** Instructions, rules or agent settings outside the places read on purpose. */
function extraInstructionProblems(files: string[]): string[] {
  return files.flatMap((file) => {
    if (file === "AGENTS.md" || file === "CLAUDE.md") return [];
    const lower = file.toLowerCase();
    const name = lower.slice(lower.lastIndexOf("/") + 1);
    if (instructionNames.has(name) || openCodeConfig.test(name)) {
      return [`${file}: a second instruction file; AGENTS.md is the only one`];
    }
    const inSkills =
      file.startsWith(sourceSkills) || file.startsWith(copiedSkills);
    // Skill files may hold any folder name below their own.
    if (!inSkills && lower.split("/").some((part) => agentFolders.has(part))) {
      return [`${file}: agents read only the skills folders`];
    }
    return [];
  });
}

function isMapping(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function skillProblem(folder: string, text: string): string | undefined {
  const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)?.[1];
  let data: {
    name?: unknown;
    description?: unknown;
    metadata?: unknown;
  } | null = null;
  try {
    data = front === undefined ? null : parse(front);
  } catch {
    data = null;
  }
  if (!data) return "has no readable front matter";
  // An indented block that lost its indentation leaves the key with no value.
  if ("metadata" in data && !isMapping(data.metadata)) {
    return '"metadata" must be a mapping';
  }
  if (data.name !== folder) return `"name" must be "${folder}"`;
  if (typeof data.description !== "string" || !data.description.trim()) {
    return 'needs a "description"';
  }
  return undefined;
}

function skillProblems(root: string, files: string[]): string[] {
  const problems: string[] = [];
  const under = (prefix: string) =>
    files.filter((file) => file.startsWith(prefix) || `${file}/` === prefix);
  const sources = under(sourceSkills);
  const copies = under(copiedSkills);

  for (const file of [...sources, ...copies]) {
    if (isLink(root, file)) {
      problems.push(`${file}: must be a file, not a link`);
    }
  }
  if (problems.length > 0) return problems;

  const folders = new Set<string>();
  for (const file of sources) {
    const rest = file.slice(sourceSkills.length);
    if (rest.includes("/")) {
      folders.add(rest.slice(0, rest.indexOf("/")));
    } else if (!looseFiles.has(file)) {
      problems.push(`${file}: is not inside a skill folder`);
      continue;
    }
    if (looseFiles.has(file)) continue;
    const copy = copiedSkills + rest;
    if (!copies.includes(copy)) {
      problems.push(`${copy}: is missing; run \`bun run agents:sync\``);
    } else if (
      !readFileSync(join(root, file)).equals(readFileSync(join(root, copy)))
    ) {
      problems.push(
        `${copy}: differs from ${file}; change the source, then run \`bun run agents:sync\``,
      );
    }
  }
  for (const copy of copies) {
    const source = sourceSkills + copy.slice(copiedSkills.length);
    if (!sources.includes(source) || looseFiles.has(source)) {
      problems.push(`${copy}: has no source in ${sourceSkills}; delete it`);
    }
  }
  for (const folder of folders) {
    const file = `${sourceSkills}${folder}/SKILL.md`;
    const problem = sources.includes(file)
      ? skillProblem(folder, readFileSync(join(root, file), "utf8"))
      : "is missing";
    if (problem) problems.push(`${file}: ${problem}`);
  }
  return problems;
}

function specHomeProblems(files: string[]): string[] {
  return files.flatMap((file) => {
    const parts = file.toLowerCase().split("/");
    const holds = (home: string[]) =>
      parts.some((_, at) =>
        home.every((part, offset) => parts[at + offset] === part),
      );
    // `openspec/` at the root is the home; one further down is a second one.
    // A skill folder of that name holds instructions, not specs.
    const nested =
      !file.startsWith(sourceSkills) &&
      !file.startsWith(copiedSkills) &&
      parts.lastIndexOf("openspec") > 0;
    return otherSpecHomes.some(holds) || nested
      ? [`${file}: specs and plans belong in openspec/`]
      : [];
  });
}

export function agentFileProblems(root: string): string[] {
  const files = presentFiles(root);
  return [
    ...rootFileProblems(root, files),
    ...extraInstructionProblems(files),
    ...skillProblems(root, files),
    ...specHomeProblems(files),
  ];
}

function throwOnLink(root: string, file: string): void {
  for (let path = join(root, file); path !== root; path = dirname(path)) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`${file}: a link is in the way`);
    }
  }
}

/** Copies the skills for Claude Code. It never deletes anything. */
export function syncSkills(root: string): string[] {
  const pairs = presentFiles(root)
    .filter(
      (file) =>
        (file.startsWith(sourceSkills) || `${file}/` === sourceSkills) &&
        !looseFiles.has(file),
    )
    .map((file) => [file, copiedSkills + file.slice(sourceSkills.length)]);
  // Reading through a link would publish a file from somewhere else, and
  // writing through one would change it. Refuse before anything is copied.
  for (const file of pairs.flat()) throwOnLink(root, file);

  const written: string[] = [];
  for (const [file = "", copy = ""] of pairs) {
    const from = join(root, file);
    const to = join(root, copy);
    if (existsSync(to) && readFileSync(to).equals(readFileSync(from))) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    written.push(copy);
  }
  return written;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? "")).href) {
  const root = realpathSync(process.cwd());
  if (process.argv.includes("--sync")) {
    for (const file of syncSkills(root)) console.log(`wrote ${file}`);
  }
  const problems = agentFileProblems(root);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log("The agent files agree and specs have one home.");
}
