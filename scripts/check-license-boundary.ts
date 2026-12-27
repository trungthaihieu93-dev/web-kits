// Shared packages are MIT and the extension is GPL-3.0. This fails when
// something could carry GPL terms from one side into the other. It is a safety
// net, not a proof: review still has to look for copied code and list data.
import {
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  type Manifest,
  readManifest,
  repositoryFiles,
  workspaceFolders,
} from "./repository.ts";

const allowedLicenses = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "0BSD",
]);

// Versions whose manifest does not name the license exactly. Each was read from
// the license file in the published package. A new version has to be read again.
const readFromLicenseFile = new Map([
  // Declares "BSD"; the file is the 3-clause text.
  ["css-mediaquery@0.1.2 BSD", "BSD-3-Clause"],
]);

const dependencyFields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

function isInApps(root: string, path: string): boolean {
  const [first] = relative(root, path).split(sep);
  return first === "apps";
}

function findInstalled(name: string, from: string): string | undefined {
  for (let folder = from; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) {
      return realpathSync(candidate);
    }
    if (folder === dirname(folder)) return undefined;
  }
}

/** Licenses of everything a package depends on, directly or not. */
function closureProblems(root: string, folder: string): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const queue: [
    string,
    Manifest,
    readonly (typeof dependencyFields)[number][],
  ][] = [];
  const start = realpathSync(join(root, folder));
  queue.push([start, readManifest(start), dependencyFields]);

  // Only a workspace's own development dependencies are ever installed, so the
  // ones further down the tree are not followed.
  const shipped = dependencyFields.filter(
    (field) => field !== "devDependencies",
  );

  for (const [directory, manifest, fields] of queue) {
    for (const field of fields) {
      for (const name of Object.keys(manifest[field] ?? {})) {
        const found = findInstalled(name, directory);
        if (!found) {
          const optionalPeer =
            field === "peerDependencies" &&
            manifest.peerDependenciesMeta?.[name]?.optional;
          if (!optionalPeer) {
            problems.push(
              `${folder}: ${name} is not installed, so its license is unknown`,
            );
          }
          continue;
        }
        if (isInApps(root, found)) {
          problems.push(`${folder}: depends on an app through ${name}`);
        }
        if (seen.has(found)) continue;
        seen.add(found);
        const dependency = readManifest(found);
        const { license } = dependency;
        const identifier =
          readFromLicenseFile.get(
            `${dependency.name}@${dependency.version} ${license}`,
          ) ?? license;
        if (
          typeof identifier !== "string" ||
          !allowedLicenses.has(identifier)
        ) {
          problems.push(
            `${folder}: ${name} has a license that is not allowed: ${JSON.stringify(license) ?? "none"}`,
          );
        }
        queue.push([found, dependency, shipped]);
      }
    }
  }
  return problems;
}

/** Dependency entries that name an app, whatever is installed. */
function declaredAppProblems(
  root: string,
  file: string,
  appNames: string[],
): string[] {
  const manifest = readManifest(join(root, dirname(file)));
  return dependencyFields.flatMap((field) =>
    Object.entries(manifest[field] ?? {}).flatMap(([name, version]) => {
      const local = /^(?:file|link|workspace|portal):(\..*)$/.exec(version);
      const pointsAtApp =
        appNames.some((app) => name === app || version.includes(app)) ||
        (local && isInApps(root, resolve(root, dirname(file), local[1] ?? "")));
      return pointsAtApp ? [`${file}: depends on an app through ${name}`] : [];
    }),
  );
}

const importedSpecifier =
  /(?:\bfrom|\bimport|\brequire(?:\.resolve)?|@import|\btypes=)\s*\(?\s*(?:url\(\s*)?["'`]([^"'`\n]+)/g;
const relativeString = /(?:["'`]|url\()\s*(\.{1,2}\/[^"'`)\n]*)/g;

function importProblems(
  root: string,
  file: string,
  text: string,
  appNames: string[],
): string[] {
  const named = [...text.matchAll(importedSpecifier)]
    .map((match) => match[1] ?? "")
    .filter((specifier) =>
      appNames.some(
        (app) => specifier === app || specifier.startsWith(`${app}/`),
      ),
    );
  const relativePaths = [...text.matchAll(relativeString)]
    .map((match) => match[1] ?? "")
    .filter((path) => isInApps(root, resolve(root, dirname(file), path)));
  return [...new Set([...named, ...relativePaths])].map(
    (specifier) => `${file}: imports from an app: ${specifier}`,
  );
}

// Each pattern matches one rule of a filter list or of a generated ruleset.
const listHeader = /(?:^|["'`])[ \t]*\[Adblock/gim;
const rulePatterns = [
  // Network rules: ||host^
  /\|\|[\p{L}\p{N}_*-]+(?:\.[\p{L}\p{N}_*-]+)+[\^/$][^\s"'`]*/gu,
  // Element hiding rules: ##.class, example.com##selector
  /(?:^|[\s"'`]|[\p{L}\p{N}.,~*-]+\.[a-z]{2,})#[@?$]?#(?:[.[:^]|\+js|#?[a-z])[^\s"'`]*/gimu,
  // Hosts files
  /^[ \t]*(?:0\.0\.0\.0|127\.0\.0\.1)[ \t]+(?!localhost\b)[\w-]+(?:\.[\w-]+)+/gm,
];
// declarativeNetRequest conditions with literal values: one text, or a list.
const rulesetCondition =
  /\b(?:urlFilter|regexFilter|requestDomains|initiatorDomains)["'`]?\s*:\s*(\[\s*["'`][^\]]*|["'`][^"'`\n]*)/g;
const quotedValue = /["'`]([^"'`]+)/g;
const archive = /\.(?:7z|br|bz2|gz|xz|zip|zst)$/i;
const testFile = /(?:^|\/)(?:__tests__|tests?)\/|\.(?:spec|test)\.[^/]+$/;
const exampleDomain = /(?<![\p{L}\p{N}-])example\.com(?![\p{L}\p{N}.-])/u;
const exampleNetworkRule = /^\|\|(?:[\w*-]+\.)*example\.com[\^/$]/;
const maxRulesInTestFile = 10;

function findRules(text: string): string[] {
  const rules = rulePatterns.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => match[0].trim()),
  );
  const conditions = [...text.matchAll(rulesetCondition)].flatMap((match) =>
    // A separator between two quoted values is matched as a value of its own.
    [...(match[1] ?? "").matchAll(quotedValue)]
      .map((value) => (value[1] ?? "").trim())
      .filter((value) => value !== "" && value !== ",")
      .map((value) => `ruleset value ${value}`),
  );
  return [...rules, ...conditions];
}

function isExampleRule(rule: string): boolean {
  return rule.startsWith("||")
    ? exampleNetworkRule.test(rule)
    : exampleDomain.test(rule);
}

function listDataProblems(file: string, text: string): string[] {
  if (archive.test(basename(file))) {
    return [`${file}: an archive cannot be checked for list data`];
  }
  if (text.match(listHeader)) {
    return [`${file}: looks like a filter list (header)`];
  }
  const rules = findRules(text);
  const allowedInTest =
    testFile.test(file) &&
    rules.length <= maxRulesInTestFile &&
    rules.every(isExampleRule);
  return rules.length === 0 || allowedInTest
    ? []
    : [`${file}: looks like filter list data or generated rules: ${rules[0]}`];
}

export function boundaryProblems(root: string): string[] {
  const folders = workspaceFolders(root);
  const withManifest = folders.filter((folder) =>
    existsSync(join(root, folder, "package.json")),
  );
  const appNames = withManifest
    .filter((folder) => folder.startsWith("apps/"))
    .flatMap((folder) => readManifest(join(root, folder)).name ?? []);
  const problems: string[] = [];

  for (const folder of folders) {
    if (!folder.startsWith("packages/")) continue;
    if (!withManifest.includes(folder)) {
      problems.push(`${folder}: has no package.json that names its license`);
      continue;
    }
    if (readManifest(join(root, folder)).license !== "MIT") {
      problems.push(`${folder}: "license" must be "MIT"`);
    }
    problems.push(...closureProblems(root, folder));
  }

  for (const file of repositoryFiles(root)) {
    if (!file.startsWith("packages/")) continue;
    const path = join(root, file);
    const stats = lstatSync(path, { throwIfNoEntry: false });
    if (!stats) continue;
    if (stats.isSymbolicLink()) {
      const target = existsSync(path) ? realpathSync(path) : undefined;
      if (!target || isInApps(realpathSync(root), target)) {
        problems.push(`${file}: is a link into an app or to nowhere`);
        continue;
      }
    }
    if (statSync(path).isDirectory()) {
      problems.push(`${file}: is a nested repository, which cannot be checked`);
      continue;
    }
    // Dropping NUL and replacement characters makes UTF-16 text readable too.
    const text = readFileSync(path, "utf8").replace(/[\0\uFEFF\uFFFD]/g, "");
    if (basename(file) === "package.json") {
      problems.push(...declaredAppProblems(root, file, appNames));
    }
    problems.push(
      ...importProblems(root, file, text, appNames),
      ...listDataProblems(file, text),
    );
  }
  return [...new Set(problems)];
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? "")).href) {
  const problems = boundaryProblems(realpathSync(process.cwd()));
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log("The license boundary holds.");
}
