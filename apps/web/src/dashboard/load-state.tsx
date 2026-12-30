import type { ReactNode } from "react";

export function LoadState<T>({
  state,
  label,
  children,
}: {
  state: { data?: T; error: string; loading: boolean; reload: () => void };
  label: string;
  children: (data: T) => ReactNode;
}) {
  if (state.error)
    return (
      <div className="notice" role="alert">
        <p>
          Could not load {label}. {state.error}
        </p>
        <button className="text-button" onClick={state.reload}>
          Retry
        </button>
      </div>
    );
  if (state.data === undefined)
    return (
      <p className="muted" role="status">
        Loading {label}…
      </p>
    );
  return (
    <div className="loaded" aria-busy={state.loading}>
      {children(state.data)}
    </div>
  );
}
