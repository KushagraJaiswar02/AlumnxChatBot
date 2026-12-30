import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export function NativeSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-10 rounded-lg border border-border bg-card px-3 text-sm",
        className,
      )}
      {...props}
    />
  );
}
