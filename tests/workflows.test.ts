import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const directory = new URL("../.github/workflows/", import.meta.url);

type Step = {
  uses?: string;
  run?: string;
  if?: unknown;
  "continue-on-error"?: unknown;
};
type Job = { uses?: string; permissions?: unknown; steps?: Step[] };
type Workflow = { permissions?: unknown; jobs: Record<string, Job> };

const workflows: Workflow[] = readdirSync(directory)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => parse(readFileSync(new URL(name, directory), "utf8")));
const jobs = workflows.flatMap((workflow) => Object.values(workflow.jobs));

describe("GitHub workflows", () => {
  it("can only read the repository", () => {
    expect(workflows.length).toBeGreaterThan(0);
    for (const workflow of workflows) {
      expect(workflow.permissions).toEqual({ contents: "read" });
    }
    for (const job of jobs) {
      expect(job.permissions).toBeUndefined();
    }
  });

  it("pin every action to a commit", () => {
    const actions = jobs
      .flatMap((job) => [job, ...(job.steps ?? [])])
      .flatMap((entry) => entry.uses ?? []);

    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(action).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});

describe("the CI job", () => {
  // Everything else in `scripts` checks or builds, so CI has to run it.
  const byHand = ["format", "agents:sync", "openspec"];
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  const checked = Object.keys(manifest.scripts).filter(
    (name) => !byHand.includes(name),
  );
  const steps = workflows
    .flatMap((workflow) => Object.values(workflow.jobs))
    .flatMap((job) => job.steps ?? []);

  it.each(checked)("runs %s", (name) => {
    expect(steps.map((step) => step.run)).toContain(`bun run ${name}`);
  });

  it("skips no step and forgives none", () => {
    for (const step of steps) {
      expect(step.if).toBeUndefined();
      expect(step["continue-on-error"]).toBeUndefined();
    }
  });

  it.each(checked)("hides no failure of %s", (name) => {
    expect(manifest.scripts[name]).not.toMatch(/\|\||;/);
  });

  it.each(["AGENTS.md", "README.md"])("has each command in %s", (file) => {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    for (const name of Object.keys(manifest.scripts)) {
      expect(text).toContain(`bun run ${name}`);
    }
  });
});
