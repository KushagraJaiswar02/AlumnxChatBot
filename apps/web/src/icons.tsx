import type { ReactNode } from "react";

const shapes = {
  brand: (
    <>
      <path d="m12 2 2 7 7 3-7 2-2 8-2-8-7-2 7-3Z" />
      <path d="M19 3v4m-2-2h4" />
    </>
  ),
  history: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M5.5 8h1m-1 4h1" />
    </>
  ),
  context: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4v16m3-12h.5M18 12h.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  attach: (
    <path d="m9 15 6.5-6.5a2 2 0 1 1 2.8 2.8l-7.7 7.7a4 4 0 1 1-5.7-5.7l8-8a6 6 0 0 1 8.5 8.5l-7 7" />
  ),
  send: <path d="M12 19V5m-6 6 6-6 6 6" />,
  open: <path d="M7 17 17 7M7 7h10v10" />,
  note: (
    <>
      <path d="M8 21h10a2 2 0 0 0 2-2V9l-6-6H6a2 2 0 0 0-2 2v12" />
      <path d="M14 3v6h6M9 13h6m-6 4h6" />
    </>
  ),
  chat: (
    <path d="M20 11a8 8 0 0 1-8 8 8 8 0 0 1-3.5-.8L4 20l1.2-4A8 8 0 1 1 20 11Z" />
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  partial: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M8.5 12h7" />
    </>
  ),
  stretch: <path d="M4 18 10 12l4 4 6-8m-5 0h5v5" />,
  unknown: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.7 9.5a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.1.8-1.1 1.8m0 2.8v.1" />
    </>
  ),
  chart: <path d="M4 4v16h16M8.5 16v-4m4 4V8m4 8v-6" />,
  back: <path d="M19 12H5m6-6-6 6 6 6" />,
  trash: <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  exit: (
    <>
      <path d="M10 17l5-5-5-5m5 5H3m9-8h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof shapes;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </svg>
  );
}

export function Brand({ short = false }: { short?: boolean }) {
  return (
    <span className="brand">
      <span className="brand-mark">
        <Icon name="brand" size={20} />
      </span>
      {!short && (
        <span>
          Alumnx <span className="brand-ai">AI</span>
        </span>
      )}
    </span>
  );
}
