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
import type { Settings } from "../../extension/settings.ts";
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
  onChange: (patch: Partial<Settings>) => void;
  onReload: () => void;
  titleRef?: RefObject<HTMLHeadingElement | null>;
};

function onDetail(t: Text, ads: number | undefined): string {
  if (ads === undefined) return t("onNoCount");
  if (ads === 0) return t("onZero");
  return ads === 1 ? t("onOne") : t("onMany", ads.toLocaleString("en-US"));
}

function card({ t, status, onChange }: PopupProps) {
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
      const [title, detail] = {
        notBlocking: ["notBlockingTitle", "notBlockingDetail"],
        stillBlocking: ["stillBlockingTitle", "stillBlockingDetail"],
        unknown: ["unknownTitle", "unknownDetail"],
      }[status.fault] as [keyof typeof messages, keyof typeof messages];
      return {
        icon: "problem",
        tone: "bad",
        title: t(title),
        lines: [t(detail)],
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
        lines: [onDetail(t, status.ads), t("noPopups")],
      } as const;
  }
}

export function Popup(props: PopupProps) {
  const { t, status, slow, saveFailed, reload, onChange } = props;
  if (!status && !slow) return <Screen title={t("extName")} />;
  const { icon, lines, ...shown } = card(props);
  const master =
    status?.kind === "cannotRun"
      ? status.settings.enabled
      : status?.kind === "on" || status?.kind === "adsOff"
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
      {reload && status && status.kind !== "cannotRun" && (
        <Note title={t("reloadTitle")}>
          {t("reloadDetail")}
          <ActionButton label={t("reloadButton")} onClick={props.onReload} />
        </Note>
      )}
      {(status?.kind === "on" || status?.kind === "adsOff") && (
        <SwitchRow
          label={t("adsSwitch")}
          value={status.kind === "on"}
          onChange={(ads) => onChange({ ads })}
        />
      )}
      {master !== undefined && (
        <Section title={t("allSites")}>
          <SwitchRow
            label={t("masterSwitch")}
            value={master}
            onChange={(enabled) => onChange({ enabled })}
          />
        </Section>
      )}
    </Screen>
  );
}
