// Hides the boxes in one document that asked, if blocking is on for the page it
// is in. A site that is off covers its pages and everything in them.
import type { Plan } from "./hide-match.ts";
import { genericSheet } from "./hide-register.ts";
import { type Api, blocksOn, readSettled } from "./settings.ts";
import { pageOf } from "./site.ts";

export const hideMessage = "hide";

/** What the browser says of the document that sent a message. */
export type Sender = {
  tab?: { id?: number | undefined; url?: string | undefined } | undefined;
  documentId?: string | undefined;
  url?: string | undefined;
  origin?: string | undefined;
  /** `prerender` while the document is loaded ahead and not yet in the tab. */
  documentLifecycle?: string | undefined;
};

export async function hideIn(
  api: Api,
  plan: (host: string, addresses: string[]) => Plan,
  { tab, documentId, url, origin, documentLifecycle }: Sender,
): Promise<void> {
  if (tab?.id === undefined || !documentId) return;
  // A frame such as `about:blank` has no address of its own, only an origin.
  const own = [url, origin].find((one) => one && pageOf(one));
  // A prerendered document is not in the tab yet, so `tab.url` is still the
  // page on screen. Only frames of its own origin load before it is shown, so
  // what it says of itself names its page.
  const shown = documentLifecycle === "prerender" ? own : tab.url;
  const page = pageOf(shown);
  if (!page) return;
  if (!blocksOn(await readSettled(api), page.host)) return;
  const address = own ?? (shown as string);
  const { host } = pageOf(address) ?? page;
  const { generic, css } = plan(host, [address, shown as string]);
  const target = { tabId: tab.id, documentIds: [documentId] };
  // As a style of the user, which no style of the page overrules. Both at once:
  // one after the other, the page can work out its styles twice.
  await Promise.all([
    generic
      ? api.scripting.insertCSS({
          target,
          files: [genericSheet],
          origin: "USER",
        })
      : undefined,
    css ? api.scripting.insertCSS({ target, css, origin: "USER" }) : undefined,
  ]);
}
