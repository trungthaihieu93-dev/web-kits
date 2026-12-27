// Loads the built ruleset in Chrome and in Edge, each with a new profile, and
// asks the browser what it holds and what it blocks. A browser drops an
// invalid static rule with no more than a warning, so "it loaded" is not
// enough. Every host resolves to a server on this computer.
//
//   node rules/load-check.ts [--browser chrome|edge] [--rules <folder>] [--plant]
//
// `--plant` puts one invalid rule in the middle of a copy of the ruleset, to
// show that the check sees it. The check then has to fail.
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { DeclarativeRule } from "@adguard/dnr-converter";
import {
  Browser,
  type BrowserName,
  findBrowser,
  type Page,
} from "./browser.ts";
import type { ListRule } from "./convert.ts";
import { type LoadResult, loadProblems, type Sample } from "./load-verdict.ts";

const app = resolve(import.meta.dirname, "..");

/** The extension that holds the ruleset for the check, and nothing else. */
function writeProbe(folder: string, rules: DeclarativeRule[]): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "rules load check",
      version: "1",
      permissions: ["declarativeNetRequest"],
      host_permissions: ["<all_urls>"],
      declarative_net_request: {
        rule_resources: [{ id: "ads", enabled: true, path: "ads.json" }],
      },
    }),
  );
  writeFileSync(join(folder, "ads.json"), JSON.stringify(rules));
  writeFileSync(
    join(folder, "probe.html"),
    "<!doctype html><title>probe</title>",
  );
}

type Candidate = {
  kind: string;
  rule: DeclarativeRule;
  url: string;
  initiator: string;
  type: "image" | "script";
};

// The browser upgrades these to HTTPS, which the local server does not speak.
const httpsOnly = /\.(?:app|dev|page)$/;

/** A request the conditions of a rule let through to it, where one is clear. */
function request(
  kind: string,
  rule: DeclarativeRule,
  url: string,
): Candidate | undefined {
  const condition = rule.condition as {
    resourceTypes?: string[];
    excludedResourceTypes?: string[];
    initiatorDomains?: string[];
    domainType?: string;
  };
  const type = (["image", "script"] as const).find((candidate) =>
    condition.resourceTypes
      ? condition.resourceTypes.includes(candidate)
      : !condition.excludedResourceTypes?.includes(candidate),
  );
  if (!type) return undefined;
  const host = new URL(url).hostname;
  const initiator =
    condition.initiatorDomains?.[0] ??
    (condition.domainType === "firstParty" ? host : "page.test");
  if (httpsOnly.test(host) || httpsOnly.test(initiator)) return undefined;
  return { kind, rule, url, initiator, type };
}

// An address for each regular expression the check knows how to satisfy. The
// check fails when the ruleset holds none of them.
const regexAddresses = [
  `http://cdn.example.net/${"0123456789abcdef".repeat(2)}/invoke.js`,
  "http://www.abcdefgh.com/ab.js",
  "http://cdn.example.net/a/sw.js",
];

function candidates(
  rules: DeclarativeRule[],
  sources: ListRule[][],
  lists: string[],
): Candidate[] {
  const found: (Candidate | undefined)[] = [];
  const joined = rules
    .map((rule, at) => ({ rule, sources: sources[at] ?? [] }))
    .filter(({ rule }) => rule.condition.requestDomains);

  for (const list of lists) {
    for (const { rule, sources: lines } of joined) {
      if (rule.action.type !== "block") continue;
      // A host the rule has from this list and from no other.
      const hostOf = (line: ListRule) =>
        /^\|\|([a-z0-9_.-]+)\^/.exec(line.text)?.[1];
      const others = new Set(
        lines.filter((line) => line.list !== list).map(hostOf),
      );
      // A few hosts of each rule are enough to find one that is not overruled.
      let taken = 0;
      for (const line of lines) {
        const host = hostOf(line);
        if (line.list !== list || !host || others.has(host)) continue;
        if (!rule.condition.requestDomains?.includes(host)) continue;
        found.push(
          request(
            `block, joined, host from ${list}`,
            rule,
            `http://${host}/sample`,
          ),
        );
        taken += 1;
        if (taken === 20) break;
      }
    }
  }
  for (const { rule } of joined) {
    if (rule.action.type !== "allow") continue;
    for (const host of rule.condition.requestDomains ?? []) {
      found.push(request("exception, joined", rule, `http://${host}/sample`));
    }
  }
  for (const rule of rules) {
    const { regexFilter } = rule.condition;
    if (regexFilter === undefined || rule.action.type !== "block") continue;
    for (const url of regexAddresses) {
      if (new RegExp(regexFilter, "i").test(url)) {
        found.push(request("regular expression", rule, url));
      }
    }
  }
  return found.filter((candidate) => candidate !== undefined);
}

const call = (page: Page, body: string) =>
  page.evaluate<unknown>(`(async () => { ${body} })()`);

/** The rule the browser would apply to a request, and what it does. */
async function matched(page: Page, candidate: Candidate) {
  const { url, initiator, type } = candidate;
  return (await call(
    page,
    `const { matchedRules } = await chrome.declarativeNetRequest.testMatchOutcome(
       ${JSON.stringify({ url, initiator: `http://${initiator}`, type, method: "get", tabId: 1 })});
     return matchedRules.map((rule) => rule.ruleId);`,
  )) as number[];
}

const setRuleset = (page: Page, enabled: boolean) =>
  call(
    page,
    `await chrome.declarativeNetRequest.updateEnabledRulesets(
       { ${enabled ? "enableRulesetIds" : "disableRulesetIds"}: ["ads"] });`,
  );

const setRule = (page: Page, id: number, enabled: boolean) =>
  call(
    page,
    `await chrome.declarativeNetRequest.updateStaticRules(
       { rulesetId: "ads", ${enabled ? "enableRuleIds" : "disableRuleIds"}: [${id}] });`,
  );

/**
 * One sample of each kind: a candidate the browser matches to its rule. For an
 * exception, the request also has to be blocked once the exception is off.
 */
async function pick(page: Page, all: Candidate[]): Promise<Candidate[]> {
  const picked = new Map<string, Candidate>();
  for (const candidate of all) {
    if (picked.has(candidate.kind)) continue;
    const ids = await matched(page, candidate);
    if (!ids.includes(candidate.rule.id)) continue;
    if (candidate.rule.action.type === "allow") {
      await setRule(page, candidate.rule.id, false);
      const without = await matched(page, candidate);
      await setRule(page, candidate.rule.id, true);
      if (without.length === 0) continue;
    }
    picked.set(candidate.kind, candidate);
  }
  return [...picked.values()];
}

async function check(
  name: BrowserName,
  folder: string,
  plant: boolean,
): Promise<string[]> {
  const read = (file: string) =>
    JSON.parse(readFileSync(join(folder, file), "utf8"));
  const rules = read("ads.json") as DeclarativeRule[];
  const sources = read("sources.json") as ListRule[][];
  const lists = [...new Set(sources.flat().map((line) => line.list))].sort();

  const probe = mkdtempSync(join(tmpdir(), "rules-probe-"));
  const inFile = plant
    ? rules.toSpliced(rules.length >> 1, 0, {
        id: rules.length + 1,
        priority: 1,
        action: { type: "block" },
        // Valid, but too large for the browser: it is dropped with a warning.
        condition: { regexFilter: "example\\.com/.{1000,}" },
      } as DeclarativeRule)
    : rules;
  writeProbe(probe, inFile);
  for (const file of ["LICENSE", "NOTICE.txt"]) {
    copyFileSync(join(folder, file), join(probe, file));
  }

  const arrived = new Set<string>();
  const server = createServer((incoming, answer) => {
    arrived.add(`http://${incoming.headers.host}${incoming.url}`);
    answer.writeHead(200, { "Cache-Control": "no-store" });
    answer.end("<!doctype html><title>page</title>");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;

  const browser = new Browser(findBrowser(name), [
    `--host-resolver-rules=MAP * 127.0.0.1:${port}`,
    "--no-proxy-server",
    "--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,LocalNetworkAccessChecks",
  ]);
  try {
    const { product } = await browser.send<{ product: string }>(
      "Browser.getVersion",
    );
    console.log(`\n${name}: ${product}, new profile`);

    const manage = await browser.open(`${name}://extensions/`);
    await call(
      manage,
      `await chrome.developerPrivate.updateProfileConfiguration(
         { inDeveloperMode: true });`,
    );
    let id: string;
    try {
      ({ id } = await browser.send<{ id: string }>("Extensions.loadUnpacked", {
        path: probe,
      }));
    } catch (error) {
      // A rule that is malformed, and not merely unsupported, ends the load.
      const problem = `the browser refused the extension: ${(error as Error).message}`;
      console.error(`  problem: ${problem}\n  ${name}: FAIL`);
      return [problem];
    }
    const info = (await call(
      manage,
      `const info = await chrome.developerPrivate.getExtensionInfo("${id}");
       return [
         ...(info.installWarnings ?? []),
         ...(info.manifestErrors ?? []).map((error) => error.message),
         ...(info.runtimeErrors ?? []).map((error) => error.message),
       ];`,
    )) as string[];

    const page = await browser.open(`chrome-extension://${id}/probe.html`);
    const enabledRulesets = (await call(
      page,
      "return chrome.declarativeNetRequest.getEnabledRulesets();",
    )) as string[];
    // What can still be enabled shrinks by the rules the ruleset holds.
    const available = async () =>
      (await call(
        page,
        "return chrome.declarativeNetRequest.getAvailableStaticRuleCount();",
      )) as number;
    const withRules = await available();
    await setRuleset(page, false);
    const loaded = (await available()) - withRules;
    await setRuleset(page, true);

    // The same parser, but here a bad rule is an error and not a warning.
    const refused = (await call(
      page,
      `const rules = await (await fetch("ads.json")).json();
       try {
         await chrome.declarativeNetRequest.updateDynamicRules({ addRules: rules });
       } catch (error) {
         return error.message;
       }
       await chrome.declarativeNetRequest.updateDynamicRules(
         { removeRuleIds: rules.map((rule) => rule.id) });
       return null;`,
    )) as string | null;

    const chosen = await pick(page, candidates(rules, sources, lists));
    const samples: Sample[] = [];
    let serial = 0;
    /** Makes the request from a page of the initiator and watches the server. */
    const send = async (candidate: Candidate) => {
      serial += 1;
      const url = `${candidate.url}${candidate.url.includes("?") ? "&" : "?"}n=${serial}`;
      const from = await browser.open(`http://${candidate.initiator}/`);
      const tag = candidate.type === "image" ? "img" : "script";
      await from.evaluate(
        `new Promise((done) => {
           const element = document.createElement("${tag}");
           element.onload = element.onerror = () => done();
           element.src = ${JSON.stringify(url)};
           document.body.append(element);
         })`,
      );
      return { url, arrived: arrived.has(url) };
    };
    const sample = async (
      candidate: Candidate,
      arrives: boolean,
      note = "",
    ) => {
      const seen = await send(candidate);
      samples.push({ kind: candidate.kind + note, arrives, ...seen });
    };
    for (const candidate of chosen) {
      const allows = candidate.rule.action.type === "allow";
      await sample(candidate, allows);
      // The same request with its rule out of the way shows what the rule did.
      if (allows) {
        await setRule(page, candidate.rule.id, false);
        await sample(candidate, false, ", with the exception off");
        await setRule(page, candidate.rule.id, true);
      } else {
        await setRuleset(page, false);
        await sample(candidate, true, ", with the ruleset off");
        await setRuleset(page, true);
      }
    }

    const result: LoadResult = {
      warnings: info,
      enabledRulesets,
      inFile: inFile.length,
      loaded,
      refused,
      samples,
    };
    console.log(`  warnings: ${info.length === 0 ? "none" : ""}`);
    for (const warning of info) console.log(`    ${warning}`);
    console.log(`  enabled rulesets: ${enabledRulesets.join() || "none"}`);
    console.log(`  rules held by the browser: ${loaded} of ${inFile.length}`);
    console.log(
      `  every rule added again at run time: ${refused ?? "accepted"}`,
    );
    for (const entry of samples) {
      const outcome = entry.arrived ? "reached the server" : "blocked";
      const mark = entry.arrived === entry.arrives ? "ok  " : "FAIL";
      console.log(`  ${mark} ${entry.kind}: ${outcome}\n         ${entry.url}`);
    }
    const problems = loadProblems(result, lists);
    for (const problem of problems) console.error(`  problem: ${problem}`);
    console.log(`  ${name}: ${problems.length === 0 ? "PASS" : "FAIL"}`);
    return problems;
  } finally {
    await browser.close();
    server.closeAllConnections();
    server.close();
    rmSync(probe, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      browser: { type: "string" },
      rules: { type: "string" },
      plant: { type: "boolean" },
    },
  });
  const names: BrowserName[] = ["chrome", "edge"];
  const chosen = names.filter(
    (name) => !values.browser || values.browser === name,
  );
  if (chosen.length === 0) {
    console.error("--browser is chrome or edge");
    process.exit(1);
  }
  const folder = resolve(values.rules ?? join(app, ".output", "shield-rules"));
  let failed = false;
  for (const name of chosen) {
    const problems = await check(name, folder, values.plant ?? false);
    failed ||= problems.length > 0;
  }
  if (failed) process.exit(1);
}
