// The registration of the script that asks for hiding. It is kept by the
// browser across restarts and dropped on an extension update, so it is brought
// to the choice like the ruleset. It runs on the pages where blocking is on;
// the background decides again for each document, so a registration that is
// behind hides nothing.

import type { Api } from "./settings.ts";
import { covering, exactOnly } from "./site.ts";

export const hideScript = "hide";
/** The files of the build, from its root. */
export const hideFile = "hide.js";
export const genericSheet = "hiding/generic.css";

const webPages = ["http://*/*", "https://*/*"];

/** Match patterns of the pages of the sites that are off. */
export function offPatterns(sites: readonly string[]): string[] {
  return sites.map((site) => {
    // A name other sites are under, and an IP address, are one host only.
    const one = exactOnly(site) || /^[\d.]+$/.test(site);
    return `*://${one ? "" : "*."}${site}/*`;
  });
}

const same = (a: readonly string[], b: readonly string[]) =>
  [...a].sort().join(" ") === [...b].sort().join(" ");

/** Whether the script that asks for hiding is added to the pages of a host. */
export async function isHidingOn(api: Api, host: string): Promise<boolean> {
  const [found] = await api.scripting.getRegisteredContentScripts({
    ids: [hideScript],
  });
  if (!found) return false;
  // The names of `offPatterns`, as it wrote them.
  const leftOut = (found.excludeMatches ?? []).map((pattern) =>
    pattern.slice("*://".length, -"/*".length).replace(/^\*\./, ""),
  );
  return covering(leftOut, host).length === 0;
}

/** Whether the script is added to every page but those of the sites that are off. */
export async function isHidingAdded(
  api: Api,
  offSites: readonly string[],
): Promise<boolean> {
  const [found] = await api.scripting.getRegisteredContentScripts({
    ids: [hideScript],
  });
  if (!found) return false;
  const off = offPatterns(offSites);
  return (found.excludeMatches ?? []).every((pattern) => off.includes(pattern));
}

export async function applyHiding(
  api: Api,
  wanted: boolean,
  offSites: readonly string[],
): Promise<void> {
  const [found] = await api.scripting.getRegisteredContentScripts({
    ids: [hideScript],
  });
  if (!wanted) {
    if (found) {
      await api.scripting.unregisterContentScripts({ ids: [hideScript] });
    }
    return;
  }
  const excludeMatches = offPatterns(offSites);
  if (found && same(found.excludeMatches ?? [], excludeMatches)) return;
  const script = {
    id: hideScript,
    js: [hideFile],
    matches: webPages,
    excludeMatches,
    allFrames: true,
    // Frames such as `about:blank`, which have the address of their parent.
    matchOriginAsFallback: true,
    runAt: "document_start" as const,
    persistAcrossSessions: true,
  };
  if (found) await api.scripting.updateContentScripts([script]);
  else await api.scripting.registerContentScripts([script]);
}
