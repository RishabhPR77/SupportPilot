// The activity log: every event, who or what decided it, and when.

import { getDb, now } from "./db";

export const ACTORS = {
  agent: "AI agent",
  policy: "Policy",
  store: "Store",
  customer: "Customer",
  m91: "M91",
} as const;

export function logActivity(entry: {
  ticketId?: string | null;
  actionId?: string | null;
  event: string;
  actor: string;
  detail?: string;
}): void {
  getDb()
    .prepare(
      "INSERT INTO activity (ticket_id, action_id, event, actor, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(entry.ticketId ?? null, entry.actionId ?? null, entry.event, entry.actor, entry.detail ?? "", now());
}
