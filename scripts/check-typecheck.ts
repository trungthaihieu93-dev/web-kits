// Turbo silently skips a workspace that has no `typecheck` script. This fails
// instead.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  readManifest,
  repositoryFiles,
  workspaceFolders,
  workspacePrefixes,
} from "./repository.ts";

const runsTsc = /^(?:[^;|&]+ && )*tsc -p tsconfig\.json$/;
const typescriptFile = /\.[cm]?tsx?$/;

// The root tsconfig leaves out `apps/` and `packages/`, so a file placed
// directly in one of them belongs to no type check.
function looseFiles(root: string): string[] {
  const prefixes = workspacePrefixes(root);
  return repositoryFiles(root)
    .filter(
      (file) =>
        typescriptFile.test(file) &&
        existsSync(join(root, file)) &&
        prefixes.some(
          (prefix) =>
            file.startsWith(prefix) && !file.slice(prefix.length).includes("/"),
        ),
    )
    .map(
      (file) =>
        `${file}: is outside every workspace, so nothing type checks it`,
    );
}

export function typecheckProblems(root: string): string[] {
  const inFolders = workspaceFolders(root).flatMap((folder) => {
    const directory = join(root, folder);
    if (!existsSync(join(directory, "package.json"))) {
      return [`${folder}: has no package.json, so nothing type checks it`];
    }
    const problems: string[] = [];
    if (!runsTsc.test(readManifest(directory).scripts?.typecheck ?? "")) {
      problems.push(
        `${folder}: the "typecheck" script must end with "tsc -p tsconfig.json"`,
      );
    }
    if (!existsSync(join(directory, "tsconfig.json"))) {
      problems.push(`${folder}: has no tsconfig.json`);
    }
    return problems;
  });
  return [...looseFiles(root), ...inFolders];
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? "")).href) {
  const problems = typecheckProblems(process.cwd());
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
}
