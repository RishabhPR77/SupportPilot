// Runs an action on the store and records the outcome. Used both for safe actions
// (run right away by the agent) and for approved ones (run by resolveApproval).

import { ACTORS, logActivity } from "./activity";
import { getDb, now, toAction } from "./db";
import { ACTION_LABELS } from "./format";
import { executeStoreAction, StoreError } from "./store";
import type { Action } from "./types";

export function executeAction(action: Action): Action {
  const db = getDb();
  const ticket = db.prepare("SELECT customer_id, order_id FROM tickets WHERE id = ?").get(action.ticketId) as
    | { customer_id: string; order_id: string | null }
    | undefined;
  if (!ticket) throw new Error(`Ticket ${action.ticketId} not found`);

  let status: "executed" | "failed";
  let result: string;
  try {
    result = executeStoreAction(action, { customerId: ticket.customer_id, orderId: ticket.order_id });
    status = "executed";
  } catch (err) {
    if (!(err instanceof StoreError)) throw err;
    result = err.message;
    status = "failed";
  }

  db.prepare("UPDATE actions SET status = ?, result = ? WHERE id = ?").run(status, result, action.id);
  db.prepare("UPDATE tickets SET updated_at = ? WHERE id = ?").run(now(), action.ticketId);

  logActivity({
    ticketId: action.ticketId,
    actionId: action.id,
    event: `${status === "executed" ? "Done" : "Failed"}: ${ACTION_LABELS[action.type]}`,
    actor: ACTORS.store,
    detail: result,
  });

  return toAction(db.prepare("SELECT * FROM actions WHERE id = ?").get(action.id) as Record<string, unknown>);
}
