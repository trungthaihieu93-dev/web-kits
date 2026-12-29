import { notBlockRuleIds } from "virtual:shield-rules";
import { useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { change, type Patch } from "../../extension/settings.ts";
import { pageOf } from "../../extension/site.ts";
import { readStatus, type Status } from "../../extension/status.ts";
import { Popup, type Text } from "./view.tsx";

const notBlock = new Set(notBlockRuleIds);
const t: Text = (key, substitution) =>
  browser.i18n.getMessage(key, substitution);

// Tried in Chrome and Edge on a computer. Edge on Android is not tried.
const canOpenDetails = !/Android/.test(navigator.userAgent);

export function App() {
  const [status, setStatus] = useState<Status>();
  const [slow, setSlow] = useState(false);
  const [outcome, setOutcome] = useState({ saveFailed: false, reload: false });
  const [detailsFailed, setDetailsFailed] = useState(false);
  const busy = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const changed = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 300);
    void readStatus(browser, notBlock).then(setStatus);
    return () => clearTimeout(timer);
  }, []);

  // A pause can end while the popup is open.
  useEffect(() => {
    const until =
      status?.kind === "paused"
        ? status.until
        : status?.kind === "cannotRun"
          ? status.settings.pausedUntil
          : 0;
    if (until <= Date.now()) return;
    const timer = setTimeout(() => {
      changed.current = true;
      void readStatus(browser, notBlock).then(setStatus);
    }, until - Date.now());
    return () => clearTimeout(timer);
  }, [status]);

  // A control that the new state no longer has must not take the focus with it.
  useEffect(() => {
    if (!status || !changed.current) return;
    changed.current = false;
    if (document.activeElement === document.body) title.current?.focus();
  }, [status]);

  async function onChange(patch: Patch) {
    if (busy.current) return;
    busy.current = true;
    // For a page with no known load time: a reload already offered is still owed
    // after a change that switches nothing, and no longer after one that
    // switches back.
    const offered = outcome.reload;
    setOutcome({ saveFailed: false, reload: false });
    const host = await currentTab()
      .then((tab) => pageOf(tab?.url)?.host)
      .catch(() => undefined);
    const made = await change(browser, patch, host);
    const next = await readStatus(browser, notBlock);
    changed.current = true;
    setOutcome({
      saveFailed: made === "failed",
      reload: made === "switched" ? !offered : made === "same" && offered,
    });
    setStatus(next);
    busy.current = false;
  }

  async function currentTab() {
    const [tab] = await browser.tabs.query({
      active: true,
      currentWindow: true,
    });
    return tab;
  }

  async function onReload() {
    const tab = await currentTab();
    if (tab?.id === undefined) return;
    await browser.tabs.reload(tab.id);
    window.close();
  }

  async function onDetails() {
    setDetailsFailed(false);
    try {
      await browser.tabs.create({
        url: `chrome://extensions/?id=${browser.runtime.id}`,
      });
      window.close();
    } catch (error) {
      console.error(error);
      setDetailsFailed(true);
    }
  }

  return (
    <Popup
      t={t}
      status={status}
      slow={slow}
      {...outcome}
      detailsFailed={detailsFailed}
      onChange={(patch) => void onChange(patch)}
      onReload={() => void onReload()}
      onDetails={canOpenDetails ? () => void onDetails() : undefined}
      titleRef={title}
    />
  );
}
