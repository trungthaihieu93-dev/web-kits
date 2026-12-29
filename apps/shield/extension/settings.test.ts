import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Fault, fakeApi } from "./fake-api.ts";
import { change, readSettings, reconcile } from "./settings.ts";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

it("is on, with ads enabled, until told otherwise", async () => {
  const { api } = fakeApi();
  expect(await readSettings(api)).toEqual({ enabled: true, ads: true });
});

describe("after an update the browser has the manifest's ruleset again", () => {
  it.each([
    ["ads off", { ads: false }],
    ["everything off", { enabled: false }],
  ])("keeps %s", async (_name, stored) => {
    const { api, state } = fakeApi({ stored, enabled: true });
    await reconcile(api);
    expect(state).toMatchObject({ enabled: false, badge: false });
  });

  it("leaves blocking on and shows the number", async () => {
    const { api, state } = fakeApi();
    await reconcile(api);
    expect(state).toMatchObject({ enabled: true, badge: true });
  });
});

it("turns the rules on when they are wanted and off in the browser", async () => {
  const { api, state } = fakeApi({ enabled: false });
  await reconcile(api);
  expect(state).toMatchObject({ enabled: true, badge: true });
});

it("shows no number when the rules cannot be turned on", async () => {
  const { api, state } = fakeApi({ enabled: false });
  state.faults.add("updateEnabledRulesets");
  await expect(reconcile(api)).rejects.toThrow("rejects");
  expect(state).toMatchObject({ enabled: false, badge: false });
});

it("keeps the ads choice through off and on again", async () => {
  const { api, state } = fakeApi();
  expect(await change(api, { ads: false })).toBe("switched");
  expect(await change(api, { enabled: false })).toBe("same");
  expect(await change(api, { enabled: true })).toBe("same");
  expect(state.stored).toEqual({ ads: false, enabled: true });
  expect(state.enabled).toBe(false);
});

// A page is worth reloading only when blocking itself was turned on or off.
it.each([
  [{}, { enabled: false }, "switched"],
  [{}, { ads: false }, "switched"],
  [{ enabled: false }, { enabled: true }, "switched"],
  [{ ads: false }, { ads: true }, "switched"],
  [{ ads: false }, { enabled: false }, "same"],
  [{ ads: false, enabled: false }, { enabled: true }, "same"],
])("from %o, the change %o leaves blocking %s", async (stored, patch, told) => {
  const { api } = fakeApi({ stored });
  expect(await change(api, patch)).toBe(told);
});

describe("a change the browser rejects", () => {
  it.each<Fault>([
    "updateEnabledRulesets",
    "setExtensionActionOptions",
    "set",
    "get",
    "getEnabledRulesets",
  ])("keeps the earlier choice when %s fails", async (fault) => {
    const { api, state } = fakeApi();
    state.faults.add(fault);
    expect(await change(api, { ads: false })).toBe("failed");
    expect(state.stored).toEqual({});
    expect(state.enabled).toBe(true);
  });
});

it("does one change at a time", async () => {
  const { api, state } = fakeApi();
  await Promise.all([
    change(api, { ads: false }),
    change(api, { enabled: false }),
    change(api, { ads: true }),
  ]);
  expect(state.stored).toEqual({ ads: true, enabled: false });
  expect(state.enabled).toBe(false);
});
