// The status icons of the design. Each state has its own shape.
import type { ReactNode } from "react";

const shield =
  "M12 2.8 4.5 5.6v5.6c0 4.6 3.1 8.2 7.5 10 4.4-1.8 7.5-5.4 7.5-10V5.6z";

const paths = {
  part: (
    <>
      <path d={shield} />
      <path d="M12 2.8 4.5 5.6v5.6c0 4.6 3.1 8.2 7.5 10z" fill="currentColor" />
    </>
  ),
  none: (
    <>
      <path d={shield} />
      <path d="M8.5 12h7" />
    </>
  ),
  off: (
    <>
      <path d="M12 3v8.5" />
      <path d="M6.8 6.3a8 8 0 1 0 10.4 0" />
    </>
  ),
  paused: <path d="M9 5.5v13M15 5.5v13" strokeWidth="2.6" />,
  siteOff: (
    <>
      <path d="M6 3h8l4 4v14H6zM14 3v4h4" />
      <path d="m3.5 3.5 17 17" />
    </>
  ),
  problem: (
    <>
      <path d="M12 3.2 1.9 20.6h20.2z" />
      <path d="M12 9.6v5M12 17.2v.6" strokeWidth="2.2" />
    </>
  ),
  cannotRun: (
    <>
      <circle cx="12" cy="12" r="9.2" />
      <path d="m5.6 18.4 12.8-12.8" />
    </>
  ),
  wait: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth="3.4" />,
} satisfies Record<string, ReactNode>;

export function StatusIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width={32}
      height={32}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
    >
      {paths[name]}
    </svg>
  );
}
