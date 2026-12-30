// Added to a document where blocking is on: it asks the background to hide the
// boxes. It runs before the page's own content, and changes nothing itself.
import { browser } from "wxt/browser";
import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { hideMessage } from "../extension/hide-frame.ts";

export default defineUnlistedScript(() => {
  // It fails only where the extension has just been removed or updated.
  void browser.runtime.sendMessage(hideMessage).catch(() => undefined);
});
