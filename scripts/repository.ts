import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Manifest = {
  name?: string;
  version?: string;
  license?: unknown;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
};

export function readManifest(directory: string): Manifest {
  return JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
}

/** Files that are committed or would be by `git add .`, relative to the root. */
export function repositoryFiles(root: string): string[] {
  const output = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return output.split("\0").filter(Boolean);
}

/** The folders, such as `apps/`, that the `workspaces` patterns list. */
export function workspacePrefixes(root: string): string[] {
  const { workspaces } = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  );
  return (workspaces as string[]).map((pattern) => {
    const match = /^([^*?![\]{}]+)\/\*$/.exec(pattern);
    if (!match) {
      throw new Error(`Unsupported workspaces pattern: ${pattern}`);
    }
    return `${match[1]}/`;
  });
}

/**
 * Every folder that a `workspaces` pattern of the root manifest points at and
 * that holds a file, whether or not it has a manifest of its own.
 */
export function workspaceFolders(root: string): string[] {
  const files = repositoryFiles(root).filter((file) =>
    existsSync(join(root, file)),
  );
  const folders = new Set<string>();
  for (const prefix of workspacePrefixes(root)) {
    for (const file of files) {
      const [folder, ...rest] = file.slice(prefix.length).split("/");
      if (file.startsWith(prefix) && rest.length > 0) {
        folders.add(prefix + folder);
      }
    }
  }
  return [...folders].sort();
}
