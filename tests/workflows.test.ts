import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const directory = new URL("../.github/workflows/", import.meta.url);

type Step = { uses?: string };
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
