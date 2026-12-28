import * as React from "react";
import { cn } from "@/lib/utils";

type BadgeTone = "neutral" | "positive" | "negative" | "warning";

const TONE_MAP: Record<BadgeTone, string> = {
  neutral: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
  positive: "bg-[var(--accent-positive-soft)] text-[var(--accent-positive)] border-transparent",
  negative: "bg-[var(--accent-negative-soft)] text-[var(--accent-negative)] border-transparent",
  warning: "bg-[var(--accent-warning-soft)] text-[var(--accent-warning)] border-transparent",
};

export function Badge({
  tone = "neutral",
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        TONE_MAP[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-[var(--bg-muted)]",
        className
      )}
      {...props}
    />
  );
}
