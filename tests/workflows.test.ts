import { readdirSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const directory = new URL("../.github/workflows/", import.meta.url);

type Step = {
  uses?: string;
  run?: string;
  if?: unknown;
  "continue-on-error"?: unknown;
};
type Job = {
  uses?: string;
  permissions?: unknown;
  steps?: Step[];
  if?: unknown;
  needs?: unknown;
  defaults?: unknown;
  "continue-on-error"?: unknown;
};
type Workflow = {
  on?: unknown;
  defaults?: unknown;
  permissions?: unknown;
  jobs: Record<string, Job>;
};

const workflows: Workflow[] = readdirSync(directory)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => parse(readFileSync(new URL(name, directory), "utf8")));
const jobs = workflows.flatMap((workflow) => Object.values(workflow.jobs));

// What has to run for every pull request and every change to main.
const gate = { pull_request: null, push: { branches: ["main"] } };
const gatedSteps = (all: Workflow[]) =>
  all
    .filter((workflow) => isDeepStrictEqual(workflow.on, gate))
    .flatMap((workflow) => Object.values(workflow.jobs))
    .flatMap((job) => job.steps ?? []);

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
  const byHand = ["format", "docs:dev", "docs:md", "agents:sync", "openspec"];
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
    const runs = gatedSteps(workflows).map((step) => step.run);
    expect(runs).toContain(`bun run ${name}`);
  });

  it("does not count a workflow with other triggers", () => {
    const workflow = (on: unknown, run: string) => ({
      on,
      jobs: { a: { steps: [{ run }] } },
    });
    const all = [
      workflow(gate, "gated"),
      workflow({ workflow_dispatch: null }, "by hand"),
      workflow({ ...gate, workflow_dispatch: null }, "also by hand"),
      workflow({ pull_request: null }, "no push"),
    ];
    expect(gatedSteps(all)).toEqual([{ run: "gated" }]);
  });

  it("runs for every pull request and every change to main", () => {
    expect(workflows.map((workflow) => workflow.on)).toContainEqual(gate);
  });

  it("skips no job or step and forgives none", () => {
    for (const entry of [...jobs, ...steps]) {
      expect(entry.if).toBeUndefined();
      expect(entry["continue-on-error"]).toBeUndefined();
    }
    // A job that waits for a skipped one is skipped too.
    for (const job of jobs) expect(job.needs).toBeUndefined();
  });

  // A shell of one's own can throw a command's exit code away.
  it("runs each command in the default shell and folder", () => {
    for (const entry of [...workflows, ...jobs]) {
      expect(entry.defaults).toBeUndefined();
    }
    for (const step of steps) {
      expect(step).not.toHaveProperty("shell");
      expect(step).not.toHaveProperty("working-directory");
    }
  });

  it.each(checked)("hides no failure of %s", (name) => {
    expect(manifest.scripts[name]).not.toMatch(/\||;|(?<!&)&(?!&)/);
  });

  it.each(["AGENTS.md", "docs/getting-started.md"])(
    "has each command in %s",
    (file) => {
      const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      for (const name of Object.keys(manifest.scripts)) {
        expect(text).toContain(`bun run ${name}`);
      }
    },
  );
});
