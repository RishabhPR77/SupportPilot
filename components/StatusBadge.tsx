// Colored status pills for tickets and actions.

import type { ActionStatus, TicketStatus } from "@/lib/types";
import { cn } from "./ui";

const pill = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset";

const TICKET: Record<TicketStatus, { label: string; className: string; dot: string }> = {
  new: {
    label: "New",
    className: "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-950 dark:text-sky-300 dark:ring-sky-400/30",
    dot: "bg-sky-500",
  },
  ai_working: {
    label: "AI working",
    className:
      "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-950 dark:text-violet-300 dark:ring-violet-400/30",
    dot: "bg-violet-500 sp-pulse",
  },
  waiting_approval: {
    label: "Waiting for approval",
    className:
      "bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-400/30",
    dot: "bg-amber-500",
  },
  resolved: {
    label: "Resolved",
    className:
      "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-400/30",
    dot: "bg-emerald-500",
  },
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: TICKET.new.label,
  ai_working: TICKET.ai_working.label,
  waiting_approval: TICKET.waiting_approval.label,
  resolved: TICKET.resolved.label,
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const s = TICKET[status];
  return (
    <span className={cn(pill, s.className)}>
      <span className={cn("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

const ACTION: Record<ActionStatus, { label: string; className: string }> = {
  proposed: { label: "Proposed", className: "bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300" },
  pending_approval: {
    label: "Needs approval",
    className: "bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-400/30",
  },
  approved: {
    label: "Approved",
    className: "bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-950 dark:text-indigo-300",
  },
  rejected: {
    label: "Rejected",
    className: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-400/30",
  },
  executed: {
    label: "Done",
    className:
      "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-400/30",
  },
  failed: {
    label: "Failed",
    className: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-400/30",
  },
};

export function ActionStatusBadge({ status }: { status: ActionStatus }) {
  const s = ACTION[status];
  return <span className={cn(pill, s.className)}>{s.label}</span>;
}

export function SafetyBadge({ needsApproval }: { needsApproval: boolean }) {
  return needsApproval ? (
    <span className={cn(pill, "bg-orange-50 text-orange-700 ring-orange-600/20 dark:bg-orange-950 dark:text-orange-300")}>
      Risky
    </span>
  ) : (
    <span className={cn(pill, "bg-zinc-100 text-zinc-600 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300")}>Safe</span>
  );
}

/** Actor chips for the activity log. */
export function ActorBadge({ actor }: { actor: string }) {
  const known: Record<string, string> = {
    "AI agent": "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-950 dark:text-violet-300",
    Policy: "bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-300",
    Store: "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-950 dark:text-sky-300",
    Customer: "bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300",
    M91: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-600/20 dark:bg-fuchsia-950 dark:text-fuchsia-300",
  };
  const human = "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300";
  return (
    <span className={cn(pill, known[actor] ?? human)}>
      {!known[actor] && <span aria-hidden>👤</span>}
      {actor}
    </span>
  );
}
