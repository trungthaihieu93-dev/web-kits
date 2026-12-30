// The notices of everything in a build that others wrote. The list comes from
// the modules the bundler put in, so a new dependency cannot be left out, and a
// module of unknown origin or a package without a license file fails the build.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";

type Manifest = { name?: string; version?: string; license?: string };

const manifestOf = (folder: string) =>
  JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as Manifest;

/** The folder of the installed package that holds a file. */
export function packageFolder(file: string): string | undefined {
  const parts = file.replaceAll("\\", "/").split("/");
  const at = parts.lastIndexOf("node_modules");
  if (at < 0) return undefined;
  const length = parts[at + 1]?.startsWith("@") ? 3 : 2;
  return parts.slice(0, at + length).join("/");
}

/** A package found through the packages that lead to it. */
function installed(chain: string[], from: string): string {
  let folder = from;
  for (const name of chain) {
    let found = dirname(
      createRequire(join(folder, "package.json")).resolve(name),
    );
    while (
      !existsSync(join(found, "package.json")) ||
      !manifestOf(found).name
    ) {
      found = dirname(found);
    }
    folder = realpathSync(found);
  }
  return folder;
}

// Code the build tools add under a module name of their own.
const generated: [RegExp, string[]][] = [
  [/^\0rolldown\//, ["vite", "rolldown"]],
  [/^\0?vite\//, ["vite"]],
  [/^\0?virtual:wxt-/, ["wxt"]],
];

/** The folders of the other people's packages behind the modules of a build. */
export function thirdPartyFolders(
  modules: Iterable<string>,
  app: string,
  root: string,
): { folders: Set<string>; problems: string[] } {
  const folders = new Set<string>();
  const problems: string[] = [];
  for (const id of modules) {
    if (/^\0virtual:shield-(rules|hiding)$/.test(id)) continue;
    const made = generated.find(([pattern]) => pattern.test(id));
    if (made) {
      folders.add(installed(made[1], app));
      continue;
    }
    const file = id.replace(/^\0/, "").replace(/[?#].*$/, "");
    const folder = packageFolder(file);
    if (folder) {
      folders.add(folder);
      continue;
    }
    // What is left has to be a file of this repository.
    const inside = relative(root, file);
    const own =
      !id.startsWith("\0") &&
      existsSync(file) &&
      !inside.startsWith("..") &&
      inside !== file &&
      inside.split(sep)[0] !== "";
    if (!own) {
      problems.push(`${JSON.stringify(id)}: a module of unknown origin`);
    }
  }
  return { folders, problems };
}

const licenseFile = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

// Texts for the versions that ship no license file, by package and version.
const kept = join(import.meta.dirname, "licenses");

// Data of another license inside a package, whose own license file says
// nothing of it.
const carried: Record<string, string> = {
  tldts: "public-suffix-list.txt",
};

export function packageNotices(folders: Iterable<string>): {
  text: string;
  problems: string[];
} {
  const entries = new Map<string, string>();
  const problems: string[] = [];
  for (const folder of folders) {
    const { name, version, license } = manifestOf(folder);
    let files = readdirSync(folder)
      .filter((file) => licenseFile.test(file))
      .sort()
      .map((file) => join(folder, file));
    const own = join(kept, `${name?.replace("/", "+")}@${version}.txt`);
    if (files.length === 0 && existsSync(own)) files = [own];
    if (files.length === 0) {
      problems.push(`${name} ${version}: ships no license file`);
      continue;
    }
    entries.set(
      `${name} ${version}`,
      [
        `== ${name} ${version} (${license}) ==`,
        "",
        ...[
          ...files,
          ...(name && carried[name] ? [join(kept, carried[name])] : []),
        ].map((file) =>
          readFileSync(file, "utf8").replace(/\r\n/g, "\n").trimEnd(),
        ),
        "",
      ].join("\n"),
    );
  }
  return {
    text: [...entries]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, entry]) => entry)
      .join("\n"),
    problems,
  };
}

export const noticesFile = "THIRD_PARTY_NOTICES.txt";

export function notices(rulesNotice: string, packages: string): string {
  return [
    "Third-party notices",
    "",
    "Shield is under the GNU General Public License version 3; its text is in",
    "LICENSE. This build holds material written by others, listed below.",
    "",
    "== Filter lists and the rules made from them ==",
    "",
    rulesNotice,
    packages,
  ].join("\n");
}
