import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { reconcile } from "../extension/settings.ts";

export default defineBackground(() => {
  const run = () => void reconcile(browser).catch(console.error);
  // The listeners wake the worker after an update and at browser start.
  browser.runtime.onInstalled.addListener(run);
  browser.runtime.onStartup.addListener(run);
  run();
});
