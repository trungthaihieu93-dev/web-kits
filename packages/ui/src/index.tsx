import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import type { ReactNode, RefObject } from "react";

/** A whole page under the name of the product, in the theme of the browser. */
export function Screen({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <Theme theme={neutralTheme} mode="system">
      <main className="screen">
        <Heading level={3} accessibilityLevel={1}>
          {title}
        </Heading>
        {children}
      </main>
    </Theme>
  );
}

/** Says the state in words, with an icon and the one button that leads out. */
export function StatusCard({
  tone,
  icon,
  title,
  site,
  lines,
  action,
  titleRef,
}: {
  tone?: "bad";
  icon: ReactNode;
  title: string;
  site?: string;
  lines: readonly string[];
  action?: ReactNode;
  titleRef?: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <section
      className={tone ? "status status-bad" : "status"}
      aria-live="polite"
    >
      <span className="status-icon">{icon}</span>
      <div className="status-body">
        <h2 className="status-title" ref={titleRef} tabIndex={-1}>
          {title}
        </h2>
        {site && <p className="status-site">{site}</p>}
        {lines.map((line) => (
          <p key={line}>
            <Text type="body">{line}</Text>
          </p>
        ))}
        {action && <div className="status-action">{action}</div>}
      </div>
    </section>
  );
}

export function SwitchRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="row">
      <Switch
        label={label}
        value={value}
        onChange={(next) => onChange(next)}
        labelPosition="start"
        labelSpacing="spread"
        width="100%"
      />
    </div>
  );
}

export function ActionButton({
  label,
  isPrimary,
  onClick,
}: {
  label: string;
  isPrimary?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      label={label}
      size="lg"
      variant={isPrimary ? "primary" : "secondary"}
      onClick={onClick}
    />
  );
}

/** A message below the status: a failure, or something to do next. */
export function Note({
  tone,
  title,
  children,
}: {
  tone?: "error";
  title: string;
  children: ReactNode;
}) {
  if (tone === "error") {
    return (
      <div role="alert">
        <Banner status="error" title={title} description={children} />
      </div>
    );
  }
  return (
    <section className="note" role="status">
      <h2 className="note-title">{title}</h2>
      <div className="note-body">{children}</div>
    </section>
  );
}

/** A group of controls under a line and a caption. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="group">
      <h2 className="group-title">{title}</h2>
      {children}
    </section>
  );
}
