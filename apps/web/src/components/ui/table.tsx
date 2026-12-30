import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export function Table({
  className,
  label,
  ...props
}: ComponentProps<"table"> & { label: string }) {
  return (
    <div
      className="w-full overflow-x-auto"
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      <table
        aria-label={label}
        className={cn("w-full text-left text-sm", className)}
        {...props}
      />
    </div>
  );
}

export function TableRow({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn("border-b border-border last:border-0", className)}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "px-3 py-2 text-xs font-semibold whitespace-nowrap text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("px-3 py-2.5 align-top", className)} {...props} />;
}
