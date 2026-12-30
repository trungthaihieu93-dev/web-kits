// Reads the built folders and fails when one is not fit to hand out: other
// permissions than the spec's table, a ruleset that is not the one just built,
// or a missing license text or notice.
//
//   node packaging/check-build.ts [--out <folder>]
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { genericSheet, hideFile } from "../extension/hide-register.ts";
import { noticesFile } from "./notices.ts";
import { hostPermissions, permissions, rulesetPath } from "./permissions.ts";

export const builds = ["chrome-mv3", "edge-mv3"];

const app = resolve(import.meta.dirname, "..");

const same = (a: unknown, b: readonly string[]) =>
  Array.isArray(a) &&
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

const read = (file: string) =>
  existsSync(file)
    ? readFileSync(file, "utf8").replace(/\r\n/g, "\n")
    : undefined;

function manifestProblems(text: string): string[] {
  const manifest = JSON.parse(text) as Record<string, unknown>;
  const problems: string[] = [];
  if (!same(manifest.permissions, permissions)) {
    problems.push(
      `permissions are ${JSON.stringify(manifest.permissions)}, not those of the table`,
    );
  }
  if (!same(manifest.host_permissions, hostPermissions)) {
    problems.push(
      `host permissions are ${JSON.stringify(manifest.host_permissions)}, not http and https`,
    );
  }
  // Each of these would ask for, or open, more than the table allows.
  for (const key of [
    "optional_permissions",
    "optional_host_permissions",
    "content_scripts",
    "externally_connectable",
    "web_accessible_resources",
  ]) {
    if (key in manifest) problems.push(`the manifest has "${key}"`);
  }
  const rulesets = JSON.stringify(
    (manifest.declarative_net_request as { rule_resources?: unknown })
      ?.rule_resources,
  );
  const expected = [{ id: "ads", enabled: true, path: rulesetPath }];
  if (rulesets !== JSON.stringify(expected)) {
    problems.push(`the rulesets are ${rulesets}, not the enabled ads ruleset`);
  }
  return problems;
}

/** The names a build's notices have to hold, whatever the bundler reported. */
export function shippedDependencies(appFolder: string): string[] {
  return [appFolder, join(appFolder, "../../packages/ui")].flatMap((folder) =>
    Object.keys(
      JSON.parse(readFileSync(join(folder, "package.json"), "utf8"))
        .dependencies,
    ).filter((name) => !name.startsWith("@web-kits/")),
  );
}

export function buildProblems(out: string, appFolder: string): string[] {
  const rulesFolder = join(out, "shield-rules");
  const ruleset = read(join(rulesFolder, "ads.json"));
  const rulesNotice = read(join(rulesFolder, "NOTICE.txt"));
  const license = read(join(appFolder, "LICENSE"));
  const sheet = read(join(rulesFolder, "generic.css"));
  if (!ruleset || !rulesNotice || !license || !sheet) {
    return [
      `${rulesFolder}: the ruleset, the hiding sheet, its notice or LICENSE is missing`,
    ];
  }
  const names = [...shippedDependencies(appFolder), "wxt"];

  return builds.flatMap((build) => {
    const folder = join(out, build);
    const problems: string[] = [];
    const manifest = read(join(folder, "manifest.json"));
    if (manifest === undefined) problems.push("manifest.json is missing");
    else problems.push(...manifestProblems(manifest));
    if (read(join(folder, rulesetPath)) !== ruleset) {
      problems.push(`${rulesetPath} is missing or not the ruleset just built`);
    }
    if (read(join(folder, genericSheet)) !== sheet) {
      problems.push(`${genericSheet} is missing or not the sheet just built`);
    }
    if (read(join(folder, hideFile)) === undefined) {
      problems.push(`${hideFile} is missing`);
    }
    if (read(join(folder, "LICENSE")) !== license) {
      problems.push("LICENSE is missing or not the GPL text of the extension");
    }
    const notices = read(join(folder, noticesFile));
    if (notices === undefined) problems.push(`${noticesFile} is missing`);
    else {
      if (!notices.includes(rulesNotice)) {
        problems.push(`${noticesFile} lacks the notice of the filter lists`);
      }
      for (const name of names) {
        if (!notices.includes(`\n== ${name} `)) {
          problems.push(`${noticesFile} has no entry for ${name}`);
        }
      }
    }
    return problems.map((problem) => `${build}: ${problem}`);
  });
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const problems = buildProblems(
    resolve(values.out ?? join(app, ".output")),
    app,
  );
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log(
    `Both builds hold the permissions of the table (${[...permissions, ...hostPermissions].join(", ")}), the ruleset, LICENSE and ${noticesFile}.`,
  );
}
