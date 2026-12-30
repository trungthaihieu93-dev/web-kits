import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { genericSheet, hideFile } from "../extension/hide-register.ts";
import { buildProblems, builds, shippedDependencies } from "./check-build.ts";
import { noticesFile } from "./notices.ts";
import { hostPermissions, permissions, rulesetPath } from "./permissions.ts";

const app = resolve(import.meta.dirname, "..");
const license = readFileSync(join(app, "LICENSE"), "utf8");
const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

const goodManifest = {
  permissions,
  host_permissions: hostPermissions,
  declarative_net_request: {
    rule_resources: [{ id: "ads", enabled: true, path: rulesetPath }],
  },
};

/** An output folder as a good build leaves it. */
function output(): string {
  const out = mkdtempSync(join(tmpdir(), "shield-check-"));
  made.push(out);
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), text);
  };
  const names = [...shippedDependencies(app), "wxt"];
  write("shield-rules/ads.json", "[1]\n");
  write("shield-rules/NOTICE.txt", "EasyList and ABPVN\n");
  write("shield-rules/generic.css", ".ad{}\n");
  for (const build of builds) {
    write(`${build}/manifest.json`, JSON.stringify(goodManifest));
    write(`${build}/${rulesetPath}`, "[1]\n");
    write(`${build}/LICENSE`, license);
    write(`${build}/${genericSheet}`, ".ad{}\n");
    write(`${build}/${hideFile}`, "hide()");
    write(
      `${build}/${noticesFile}`,
      `EasyList and ABPVN\n${names.map((name) => `\n== ${name} 1.0.0 (MIT) ==\n`).join("")}`,
    );
  }
  return out;
}

it("passes a complete build", () => {
  expect(buildProblems(output(), app)).toEqual([]);
});

it("names the packages the extension depends on", () => {
  expect(shippedDependencies(app)).toEqual(
    expect.arrayContaining(["react", "react-dom", "@astryxdesign/core"]),
  );
});

// The second build is the one a loop that stops early would miss.
describe.each(builds)("%s", (build) => {
  it.each([
    "manifest.json",
    rulesetPath,
    genericSheet,
    hideFile,
    "LICENSE",
    noticesFile,
  ])("fails without %s", (file) => {
    const out = output();
    rmSync(join(out, build, file));
    expect(existsSync(join(out, build, file))).toBe(false);
    const problems = buildProblems(out, app);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((p) => p.startsWith(`${build}: `))).toBe(true);
  });

  it.each([
    [rulesetPath, "[]\n", "not the ruleset just built"],
    [genericSheet, "", "not the sheet just built"],
    ["LICENSE", "MIT\n", "not the GPL text"],
    [noticesFile, "EasyList and ABPVN\n", "no entry for react"],
    [noticesFile, "\n== react 1 ==\n", "lacks the notice of the filter lists"],
  ])("fails when %s is something else", (file, text, problem) => {
    const out = output();
    writeFileSync(join(out, build, file), text);
    expect(buildProblems(out, app).join("\n")).toContain(problem);
  });

  it.each([
    ["a permission more", { permissions: [...permissions, "tabs"] }],
    ["a permission less", { permissions: permissions.slice(1) }],
    [
      "a repeated one in place",
      { permissions: ["storage", ...permissions.slice(1)] },
    ],
    ["no permissions", { permissions: undefined }],
    ["more hosts", { host_permissions: ["<all_urls>"] }],
    ["optional permissions", { optional_permissions: ["tabs"] }],
    ["a content script", { content_scripts: [{ matches: ["<all_urls>"] }] }],
    ["no ruleset", { declarative_net_request: undefined }],
    [
      "a disabled ruleset",
      {
        declarative_net_request: {
          rule_resources: [{ id: "ads", enabled: false, path: rulesetPath }],
        },
      },
    ],
  ])("fails with %s", (_name, patch) => {
    const out = output();
    writeFileSync(
      join(out, build, "manifest.json"),
      JSON.stringify({ ...goodManifest, ...patch }),
    );
    expect(buildProblems(out, app)).toHaveLength(1);
  });
});

it("fails when nothing was built", () => {
  const out = mkdtempSync(join(tmpdir(), "shield-check-"));
  made.push(out);
  expect(buildProblems(out, app)).toHaveLength(1);
});
