import { hidingData } from "virtual:shield-hiding";
import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { hideIn, hideMessage } from "../extension/hide-frame.ts";
import { matcher } from "../extension/hide-match.ts";
import { recordInstall } from "../extension/page-load.ts";
import { pauseAlarm, reconcile } from "../extension/settings.ts";

export default defineBackground(() => {
  const run = () => void reconcile(browser).catch(console.error);
  // Indexed once each time the worker starts.
  const plan = matcher(hidingData);
  browser.runtime.onMessage.addListener((message, sender) => {
    if (message !== hideMessage) return;
    void hideIn(browser, plan, sender).catch(console.error);
  });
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
