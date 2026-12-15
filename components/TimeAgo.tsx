"use client";

// Live-updating relative times and waiting durations.

import { useEffect, useState } from "react";
import { formatDateTime, formatDuration, formatTimeAgo } from "@/lib/format";
import { cn } from "./ui";

/** Re-renders every `intervalMs` so times stay fresh without a page reload. */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
  const now = useNow(15_000);
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className={className} suppressHydrationWarning>
      {formatTimeAgo(iso, now)}
    </time>
  );
}

/** "Waiting 12m 4s": ticks every second and turns amber, then red, as the wait grows. */
export function WaitingTime({ since, compact }: { since: string; compact?: boolean }) {
  const now = useNow(1000);
  const ms = now - new Date(since).getTime();
  const tone =
    ms > 60 * 60_000
      ? "text-rose-600 dark:text-rose-400"
      : ms > 15 * 60_000
        ? "text-amber-600 dark:text-amber-400"
        : "text-zinc-600 dark:text-zinc-300";
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium tabular-nums", tone)} suppressHydrationWarning>
      <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden>
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .2.08.39.22.53l3 3a.75.75 0 1 0 1.06-1.06l-2.78-2.78V5Z"
          clipRule="evenodd"
        />
      </svg>
      {compact ? "" : "Waiting "}
      {formatDuration(ms)}
    </span>
  );
}
