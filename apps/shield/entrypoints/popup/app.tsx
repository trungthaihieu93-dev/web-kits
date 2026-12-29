import { notBlockRuleIds } from "virtual:shield-rules";
import { useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { change, type Settings } from "../../extension/settings.ts";
import { readStatus, type Status } from "../../extension/status.ts";
import { Popup, type Text } from "./view.tsx";

const notBlock = new Set(notBlockRuleIds);
const t: Text = (key, substitution) =>
  browser.i18n.getMessage(key, substitution);

export function App() {
  const [status, setStatus] = useState<Status>();
  const [slow, setSlow] = useState(false);
  const [outcome, setOutcome] = useState({ saveFailed: false, reload: false });
  const busy = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const changed = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 300);
    void readStatus(browser, notBlock).then(setStatus);
    return () => clearTimeout(timer);
  }, []);

  // A control that the new state no longer has must not take the focus with it.
  useEffect(() => {
    if (!status || !changed.current) return;
    changed.current = false;
    if (document.activeElement === document.body) title.current?.focus();
  }, [status]);

  async function onChange(patch: Partial<Settings>) {
    if (busy.current) return;
    busy.current = true;
    // A reload already offered is still owed after a change that switches nothing.
    const offered = outcome.reload;
    setOutcome({ saveFailed: false, reload: false });
    const made = await change(browser, patch);
    const next = await readStatus(browser, notBlock);
    changed.current = true;
    setOutcome({
      saveFailed: made === "failed",
      reload: made === "switched" || (made === "same" && offered),
    });
    setStatus(next);
    busy.current = false;
  }

  async function onReload() {
    const [tab] = await browser.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (tab?.id === undefined) return;
    await browser.tabs.reload(tab.id);
    window.close();
  }

  return (
    <Popup
      t={t}
      status={status}
      slow={slow}
      {...outcome}
      onChange={(patch) => void onChange(patch)}
      onReload={() => void onReload()}
      titleRef={title}
    />
  );
}
