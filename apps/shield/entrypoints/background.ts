import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { recordInstall } from "../extension/page-load.ts";
import { pauseAlarm, reconcile } from "../extension/settings.ts";

export default defineBackground(() => {
  const run = () => void reconcile(browser).catch(console.error);
  // The listeners wake the worker after an update and at browser start, when a
  // pause ends and when the user changes what the extension may reach.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    void recordInstall(browser, reason).catch(console.error);
    run();
  });
  browser.runtime.onStartup.addListener(run);
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === pauseAlarm) run();
  });
  browser.permissions.onAdded.addListener(run);
  browser.permissions.onRemoved.addListener(run);
  run();
});
