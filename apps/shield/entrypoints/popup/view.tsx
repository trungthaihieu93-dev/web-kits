// The popup for one state. It holds no text of its own: every text comes from
// `_locales`, and it shows only the controls that work in that state.
import {
  ActionButton,
  Note,
  Screen,
  Section,
  StatusCard,
  SwitchRow,
} from "@web-kits/ui";
import type { RefObject } from "react";
import {
  isPaused,
  type Patch,
  pauseMinutes,
  pauseNow,
  resumeNow,
  turnSite,
} from "../../extension/settings.ts";
import type { Status } from "../../extension/status.ts";
import type messages from "../../public/_locales/en/messages.json";
import { StatusIcon } from "./icons.tsx";

export type Text = (
  key: keyof typeof messages,
  substitution?: string,
) => string;

export type PopupProps = {
  t: Text;
  /** Undefined until the browser has answered. */
  status: Status | undefined;
  /** The answer has taken long enough to say that it is being looked up. */
  slow: boolean;
  saveFailed: boolean;
  reload: boolean;
  /** The browser refused to open the page of the extension. */
  detailsFailed?: boolean;
  onChange: (patch: Patch) => void;
  onReload: () => void;
  /** Absent where the browser's page of the extension cannot be opened. */
  onDetails?: (() => void) | undefined;
  titleRef?: RefObject<HTMLHeadingElement | null>;
};

// Zero is called normal only for a page known to have been blocked all along.
function onDetail(
  t: Text,
  { ads, load }: Extract<Status, { kind: "on" }>,
): string {
  if (ads === undefined) return t("onNoCount");
  if (ads === 0) return t(load === "current" ? "onZero" : "onZeroSoFar");
  return ads === 1 ? t("onOne") : t("onMany", ads.toLocaleString("en-US"));
}

const clock = (time: number) =>
  new Date(time).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

function card({ t, status, onChange, onDetails }: PopupProps) {
  switch (status?.kind) {
    case undefined:
      return { icon: "wait", title: t("checking") } as const;
    case "cannotRun":
      return {
        icon: "cannotRun",
        title: t("cannotRunTitle"),
        lines: [t("cannotRunDetail")],
      } as const;
    case "problem": {
      if (status.fault === "noAccess") {
        return {
          icon: "problem",
          tone: "bad",
          title: t("noAccessTitle", status.site),
          lines: [t("noAccessDetail")],
          ...(onDetails && {
            action: (
              <ActionButton label={t("openDetails")} onClick={onDetails} />
            ),
          }),
        } as const;
      }
      const [title, ...lines] = {
        notBlocking: ["notBlockingTitle", "notBlockingDetail"],
        stillBlocking: ["stillBlockingTitle", "stillBlockingDetail"],
        notApplied: ["notBlockingTitle", "stillBlockingDetail"],
        notHiding: ["notHidingTitle", "adsStillBlocked", "notHidingDetail"],
        unknown: ["unknownTitle", "unknownDetail"],
      }[status.fault] as [keyof typeof messages, ...(keyof typeof messages)[]];
      return {
        icon: "problem",
        tone: "bad",
        title: t(title),
        lines: lines.map((line) => t(line)),
      } as const;
    }
    case "off":
      return {
        icon: "off",
        title: t("offTitle"),
        lines: [t("offDetail")],
        action: (
          <ActionButton
            label={t("turnOn")}
            isPrimary
            onClick={() => onChange({ enabled: true })}
          />
        ),
      } as const;
    case "paused":
      return {
        icon: "paused",
        title: t("pausedTitle", clock(status.until)),
        lines: [t(status.ads ? "pausedDetail" : "pausedAdsOffDetail")],
        action: (
          <ActionButton
            label={t("resume")}
            isPrimary
            onClick={() => onChange(resumeNow)}
          />
        ),
      } as const;
    case "siteOff":
      return {
        icon: "siteOff",
        title: t("siteOffTitle", status.site),
        lines: [t(status.ads ? "siteOffDetail" : "siteOffAdsOffDetail")],
        action: (
          <ActionButton
            label={t("turnSiteOn")}
            isPrimary
            onClick={() => onChange(turnSite(status.covering, true))}
          />
        ),
      } as const;
    case "adsOff":
      return {
        icon: "none",
        title: t("adsOffTitle"),
        site: status.site,
        lines: [t("adsOffDetail"), t("noPopups")],
      } as const;
    case "on":
      return {
        icon: "part",
        title: t("onTitle"),
        site: status.site,
        lines: [onDetail(t, status), t("noPopups")],
      } as const;
  }
}

export function Popup(props: PopupProps) {
  const { t, status, slow, saveFailed, reload, onChange } = props;
  if (!status && !slow) return <Screen title={t("extName")} />;
  const { icon, lines, ...shown } = card(props);
  // The controls of "on" stay where only hiding fails: ads are blocked, and a
  // page can still break.
  const onPage =
    status?.kind === "on" ||
    status?.kind === "adsOff" ||
    (status?.kind === "problem" && status.fault === "notHiding")
      ? status
      : undefined;
  const load = status && "load" in status ? status.load : undefined;
  // Where the time of the page's load is not known, a change made in this popup
  // is all there is to go by.
  const offered =
    load === "stale" ||
    load === "early" ||
    (reload && (load === undefined || load === "unknown"));
  // Where a page cannot be run on, the pause stands in place of the switch.
  const pausedElsewhere =
    status?.kind === "cannotRun" &&
    status.settings.enabled &&
    isPaused(status.settings)
      ? status.settings.pausedUntil
      : undefined;
  const master =
    status?.kind === "cannotRun"
      ? pausedElsewhere === undefined
        ? status.settings.enabled
        : undefined
      : onPage || status?.kind === "siteOff"
        ? true
        : undefined;
  return (
    <Screen title={t("extName")}>
      <StatusCard
        {...shown}
        icon={<StatusIcon name={icon} />}
        lines={lines ?? []}
        {...(props.titleRef && { titleRef: props.titleRef })}
      />
      {saveFailed && (
        <Note tone="error" title={t("saveFailed")}>
          {t("saveFailedDetail")}
        </Note>
      )}
      {props.detailsFailed && (
        <Note tone="error" title={t("openDetailsFailed")}>
          {t("openDetailsFailedDetail")}
        </Note>
      )}
      {offered && status && status.kind !== "cannotRun" && (
        <Note title={t(load === "early" ? "reloadToBlock" : "reloadTitle")}>
          {t("reloadDetail")}
          <ActionButton label={t("reloadButton")} onClick={props.onReload} />
        </Note>
      )}
      {onPage && (
        <>
          <SwitchRow
            label={t("siteSwitch", onPage.site)}
            value
            onChange={(on) => onChange(turnSite(onPage.site, on))}
          />
          <SwitchRow
            label={t("adsSwitch")}
            value={onPage.kind !== "adsOff"}
            onChange={(ads) => onChange({ ads })}
          />
        </>
      )}
      {pausedElsewhere !== undefined && (
        <Section title={t("allSites")}>
          <p>{t("pausedTitle", clock(pausedElsewhere))}</p>
          <ActionButton
            label={t("resume")}
            onClick={() => onChange(resumeNow)}
          />
        </Section>
      )}
      {master !== undefined && (
        <Section title={t("allSites")}>
          <SwitchRow
            label={t("masterSwitch")}
            value={master}
            onChange={(enabled) => onChange({ enabled })}
          />
          {status?.kind !== "cannotRun" && (
            <ActionButton
              label={t("pauseButton", String(pauseMinutes))}
              onClick={() => onChange(pauseNow())}
            />
          )}
        </Section>
      )}
    </Screen>
  );
}
