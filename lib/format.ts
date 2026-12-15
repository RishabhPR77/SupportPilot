// Small display helpers shared by server and client components.

import type { Action, ActionType } from "./types";

export const formatINR = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/** "3m", "2h 5m", "4d 1h": compact durations for waiting times. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

export function formatTimeAgo(iso: string, nowMs = Date.now()): string {
  const ms = nowMs - new Date(iso).getTime();
  if (ms < 45_000) return "just now";
  return `${formatDuration(ms)} ago`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ACTION_LABELS: Record<ActionType, string> = {
  send_reply: "Send reply",
  issue_discount: "Issue discount code",
  issue_refund: "Issue refund",
  send_replacement: "Send replacement",
  change_address: "Change delivery address",
  cancel_order: "Cancel order",
};

/** One-line summary of what an action will do, e.g. "Refund ₹1,749". */
export function describeAction(action: Pick<Action, "type" | "params">): string {
  const p = action.params;
  switch (action.type) {
    case "send_reply":
      return "Email the reply to the customer";
    case "issue_discount":
      return `Discount code worth ${formatINR(p.amount ?? 0)}`;
    case "issue_refund":
      return `Refund ${formatINR(p.amount ?? 0)} to the original payment method`;
    case "send_replacement":
      return `Ship a replacement${p.item ? ` ${p.item}` : ""}${p.size ? ` in size ${p.size}` : ""}`;
    case "change_address":
      return `Deliver to: ${p.newAddress ?? "(missing)"}`;
    case "cancel_order":
      return "Cancel the order and refund the full amount";
  }
}
