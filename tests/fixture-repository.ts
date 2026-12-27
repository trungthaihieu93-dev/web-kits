import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach } from "vitest";

type Files = Record<string, string | Buffer | object>;

const created: string[] = [];

afterEach(() => {
  for (const root of created.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

export function write(root: string, files: Files): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(
      join(root, path),
      typeof content === "string" || Buffer.isBuffer(content)
        ? content
        : JSON.stringify(content),
    );
  }
}

/** A Git repository with one MIT package and one GPL app, plus `files`. */
export function repository(files: Files = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "boundary-")));
  created.push(root);
  execFileSync("git", ["init", "--quiet"], { cwd: root });
  write(root, {
    ".gitignore": "node_modules/\ndist/\n",
    "package.json": { workspaces: ["apps/*", "packages/*"] },
    "packages/ui/package.json": {
      name: "@kit/ui",
      license: "MIT",
      scripts: { typecheck: "tsc -p tsconfig.json" },
    },
    "packages/ui/tsconfig.json": "{}",
    "apps/shield/package.json": {
      name: "@kit/shield",
      license: "GPL-3.0-only",
      scripts: { typecheck: "wxt prepare && tsc -p tsconfig.json" },
    },
    "apps/shield/tsconfig.json": "{}",
  });
  write(root, files);
  return root;
}
